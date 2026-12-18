<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Repositories\AuditRepository;
use Shopio\Repositories\RoleRepository;
use Shopio\Repositories\SystemEventRepository;
use Shopio\Repositories\UserRepository;
use Shopio\Support\Redactor;
use Shopio\Support\Str;

final class SuperAdminService
{
    public function __construct(
        private readonly Database $db,
        private readonly UserRepository $users,
        private readonly RoleRepository $roles,
        private readonly AuditRepository $audits,
        private readonly SystemEventRepository $events,
        private readonly AuditService $audit,
    ) {
    }

    public function overview(): array
    {
        $activeSessions = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM sessions WHERE revoked_at IS NULL AND expires_at > UTC_TIMESTAMP()",
        );
        $securityAlerts = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM login_attempts WHERE successful = 0
             AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)",
        );

        $recentEvents = $this->db->select(
            'SELECT event_id, category, severity, description, created_at
             FROM system_events ORDER BY created_at DESC, id DESC LIMIT 20',
        );
        if (count($recentEvents) === 0) {
            $recentEvents = array_map(static fn (array $row): array => [
                'event_id' => 'AUD-' . str_pad((string) $row['id'], 8, '0', STR_PAD_LEFT),
                'category' => 'audit',
                'severity' => 'INFO',
                'description' => (string) $row['action'],
                'created_at' => $row['created_at'],
            ], $this->audits->recent(20));
        }

        return [
            'totalUsers' => (int) $this->db->scalar('SELECT COUNT(*) FROM users WHERE deleted_at IS NULL'),
            'totalSellers' => (int) $this->db->scalar(
                "SELECT COUNT(*) FROM seller_profiles s
                 JOIN users u ON u.id = s.user_id
                 WHERE u.deleted_at IS NULL",
            ),
            'totalProducts' => (int) $this->db->scalar('SELECT COUNT(*) FROM products WHERE deleted_at IS NULL'),
            'totalOrders' => (int) $this->db->scalar('SELECT COUNT(*) FROM orders'),
            'totalRevenue' => (float) $this->db->scalar(
                "SELECT COALESCE(SUM(t.grand_total), 0)
                 FROM orders o JOIN v_order_totals t ON t.order_id = o.id
                 WHERE o.status NOT IN ('cancelled','refunded')",
            ),
            'activeSessions' => $activeSessions,
            'securityAlerts24h' => $securityAlerts,
            'recentEvents' => $recentEvents,
            'recentAudit' => $this->audits->recent(20),
        ];
    }

    public function logs(array $filters, int $page, int $perPage): array
    {
        $result = $this->events->paginate($filters, $page, $perPage);
        if ($result['total'] === 0) {
            $auditResult = $this->audits->paginate([], $page, $perPage);
            $rows = array_map(static function (array $row): array {
                return [
                    'id' => (int) $row['id'],
                    'event_id' => 'AUD-' . str_pad((string) $row['id'], 8, '0', STR_PAD_LEFT),
                    'category' => 'audit',
                    'severity' => 'INFO',
                    'description' => (string) $row['action'],
                    'actor_user_id' => $row['actor_user_id'] === null ? null : (int) $row['actor_user_id'],
                    'actor_name' => $row['actor_name'] ?? null,
                    'actor_email' => $row['actor_email'] ?? null,
                    'ip_address' => $row['ip_address'] ?? null,
                    'user_agent' => $row['user_agent'] ?? null,
                    'request_id' => null,
                    'metadata' => $row['details'] ?? null,
                    'created_at' => $row['created_at'],
                ];
            }, $auditResult['rows']);
            return [
                'items' => array_map(static function (array $row): array {
                    $metadata = is_string($row['metadata'] ?? null) ? json_decode((string) $row['metadata'], true) : null;
                    return [
                        'id' => (int) $row['id'],
                        'eventId' => (string) $row['event_id'],
                        'category' => (string) $row['category'],
                        'severity' => (string) $row['severity'],
                        'description' => (string) $row['description'],
                        'actorUserId' => $row['actor_user_id'] === null ? null : (int) $row['actor_user_id'],
                        'actorName' => $row['actor_name'] ?? null,
                        'actorEmail' => $row['actor_email'] ?? null,
                        'ipAddress' => $row['ip_address'] ?? null,
                        'userAgent' => $row['user_agent'] ?? null,
                        'requestId' => null,
                        'metadata' => is_array($metadata) ? Redactor::clean($metadata) : [],
                        'timestamp' => $row['created_at'],
                    ];
                }, $rows),
                'total' => $auditResult['total'],
            ];
        }
        $rows = array_map(static function (array $row): array {
            $metadata = is_string($row['metadata'] ?? null) ? json_decode((string) $row['metadata'], true) : null;
            return [
                'id' => (int) $row['id'],
                'eventId' => (string) $row['event_id'],
                'category' => (string) $row['category'],
                'severity' => (string) $row['severity'],
                'description' => (string) $row['description'],
                'actorUserId' => $row['actor_user_id'] === null ? null : (int) $row['actor_user_id'],
                'actorName' => $row['actor_name'] ?? null,
                'actorEmail' => $row['actor_email'] ?? null,
                'ipAddress' => $row['ip_address'] ?? null,
                'userAgent' => $row['user_agent'] ?? null,
                'requestId' => $row['request_id'] ?? null,
                'metadata' => is_array($metadata) ? Redactor::clean($metadata) : [],
                'timestamp' => $row['created_at'],
            ];
        }, $result['rows']);

        return ['items' => $rows, 'total' => $result['total']];
    }

    public function security(array $filters, int $page, int $perPage): array
    {
        $where = ['1=1'];
        $params = [];
        if (!empty($filters['q'])) {
            $where[] = 'INET6_NTOA(l.ip_address) LIKE :q';
            $params['q'] = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], (string) $filters['q']) . '%';
        }
        if (!empty($filters['date_from'])) {
            $where[] = 'l.created_at >= :date_from';
            $params['date_from'] = (string) $filters['date_from'];
        }

        $limit = max(1, min(100, $perPage));
        $offset = max(0, ($page - 1) * $limit);
        $sqlWhere = implode(' AND ', $where);
        $attempts = $this->db->select(
            "SELECT l.id, l.email_hash, l.successful,
                    INET6_NTOA(l.ip_address) AS ip_address, l.created_at
             FROM login_attempts l
             WHERE {$sqlWhere}
             ORDER BY l.created_at DESC, l.id DESC
             LIMIT {$limit} OFFSET {$offset}",
            $params,
        );

        $total = (int) $this->db->scalar("SELECT COUNT(*) FROM login_attempts l WHERE {$sqlWhere}", $params);
        $items = array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'successful' => (bool) $row['successful'],
            'severity' => (bool) $row['successful'] ? 'INFO' : 'WARNING',
            'ipAddress' => $row['ip_address'],
            'timestamp' => $row['created_at'],
        ], $attempts);

        return ['items' => $items, 'total' => $total];
    }

    public function audit(array $filters, int $page, int $perPage): array
    {
        $result = $this->audits->paginate($filters, $page, $perPage);
        $items = array_map(static function (array $row): array {
            $details = $row['details'] ?? null;
            if (is_string($details)) {
                $details = json_decode($details, true);
            }
            return [
                'id' => (int) $row['id'],
                'actorUserId' => $row['actor_user_id'] === null ? null : (int) $row['actor_user_id'],
                'actorName' => $row['actor_name'] ?? null,
                'actorEmail' => $row['actor_email'] ?? null,
                'action' => (string) $row['action'],
                'entityType' => (string) $row['entity_type'],
                'entityId' => $row['entity_id'] === null ? null : (int) $row['entity_id'],
                'ipAddress' => $row['ip_address'] ?? null,
                'details' => is_array($details) ? Redactor::clean($details) : [],
                'timestamp' => $row['created_at'],
            ];
        }, $result['rows']);

        return ['items' => $items, 'total' => $result['total']];
    }

    public function database(): array
    {
        $pdo = $this->db->pdo();
        $query = $pdo->query('SELECT 1');
        $connectionHealthy = $query !== false && (string) $query->fetchColumn() === '1';

        $databaseName = (string) Config::get('DB_DATABASE', '');
        $databaseSize = 0;
        $tables = [];
        if ($connectionHealthy && $databaseName !== '') {
            $sizeRow = $this->db->selectOne(
                'SELECT COALESCE(SUM(data_length + index_length),0) AS bytes
                 FROM information_schema.tables WHERE table_schema = :db',
                ['db' => $databaseName],
            );
            $databaseSize = (int) ($sizeRow['bytes'] ?? 0);
            $tables = $this->db->select(
                'SELECT table_name, table_rows,
                        COALESCE(data_length + index_length,0) AS bytes
                 FROM information_schema.tables
                 WHERE table_schema = :db
                 ORDER BY (data_length + index_length) DESC
                 LIMIT 100',
                ['db' => $databaseName],
            );
        }

        $migrationStatus = $this->db->scalar(
            "SELECT COUNT(*) FROM information_schema.tables
             WHERE table_schema = DATABASE() AND table_name = 'schema_migrations'",
        ) !== null
            ? 'tracking-table-present'
            : 'unknown';

        return [
            'connectionHealthy' => $connectionHealthy,
            'databaseName' => $databaseName,
            'databaseSizeBytes' => $databaseSize,
            'tableCount' => count($tables),
            'tables' => array_map(static fn (array $row): array => [
                'name' => (string) $row['table_name'],
                'estimatedRows' => (int) ($row['table_rows'] ?? 0),
                'sizeBytes' => (int) ($row['bytes'] ?? 0),
            ], $tables),
            'migrationStatus' => $migrationStatus,
            'backupStatus' => 'not_configured',
            'lastSuccessfulBackup' => null,
        ];
    }

    public function administrators(array $filters, int $page, int $perPage): array
    {
        $admin = $this->users->paginate($filters, $page, $perPage);
        $items = array_map(static function (array $row): array {
            $roles = $row['roles'] === null ? [] : explode(',', (string) $row['roles']);
            return [
                'id' => (int) $row['id'],
                'fullName' => (string) $row['full_name'],
                'email' => (string) $row['email'],
                'status' => (string) $row['status'],
                'lastLoginAt' => $row['last_login_at'] ?? null,
                'createdAt' => $row['created_at'] ?? null,
                'roles' => $roles,
            ];
        }, $admin['rows']);

        return ['items' => $items, 'total' => $admin['total']];
    }

    public function updateAdministratorRoles(
        AuthenticatedUser $auth,
        int $userId,
        array $roles,
        Request $request,
    ): array {
        $user = $this->users->findById($userId);
        if ($user === null) {
            throw new ConflictException('Administrator account not found.');
        }

        $requested = array_values(array_unique(array_map('strval', $roles)));
        $allowed = ['customer', 'seller', 'admin', 'super_admin'];
        foreach ($requested as $role) {
            if (!in_array($role, $allowed, true)) {
                throw new ValidationException(['roles' => ['Unknown role: ' . $role . '.']]);
            }
        }

        if ($userId === $auth->id && !in_array('super_admin', $requested, true)) {
            throw new ConflictException('You cannot remove your own Super Admin role.');
        }

        $otherSuperAdmins = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id
             JOIN users u ON u.id = ur.user_id
             WHERE r.code = 'super_admin' AND u.status = 'active'
               AND ur.user_id <> :id",
            ['id' => $userId],
        );
        if (
            in_array('super_admin', $this->users->roleCodes($userId), true)
            && !in_array('super_admin', $requested, true)
            && $otherSuperAdmins === 0
        ) {
            throw new ConflictException('The last active Super Admin cannot be removed.');
        }

        $this->db->transaction(function () use ($userId, $requested, $auth): void {
            foreach ($this->roles->all() as $role) {
                $code = (string) $role['code'];
                $roleId = (int) $role['id'];
                if (in_array($code, $requested, true)) {
                    $this->users->assignRole($userId, $roleId, $auth->id);
                } else {
                    $this->users->removeRole($userId, $roleId);
                }
            }
        });

        $this->audit->record(
            $auth,
            'super_admin.administrator_roles_changed',
            'user',
            $userId,
            $request,
            ['roles' => $requested],
        );

        return ['id' => $userId, 'roles' => $requested];
    }

    public function recordEvent(
        ?AuthenticatedUser $actor,
        string $category,
        string $severity,
        string $description,
        ?Request $request,
        array $metadata = [],
    ): int {
        $eventId = Str::uuidV4();
        return $this->events->record(
            $eventId,
            $category,
            $severity,
            $description,
            $actor?->id,
            $request?->clientIp(),
            $request?->userAgent(),
            $request?->attribute('request_id') ? (string) $request->attribute('request_id') : null,
            Redactor::clean($metadata),
        );
    }
}
