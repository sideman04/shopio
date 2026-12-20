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
        $query = $this->db->query('SELECT 1');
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
        $latestBackup = $this->db->selectOne(
            "SELECT action, created_at
             FROM audit_logs
             WHERE entity_type = 'database'
               AND action IN ('super_admin.database_backup_created', 'super_admin.database_backup_failed')
             ORDER BY id DESC
             LIMIT 1",
        );
        $lastSuccessfulBackup = $this->db->scalar(
            "SELECT created_at
             FROM audit_logs
             WHERE entity_type = 'database' AND action = 'super_admin.database_backup_created'
             ORDER BY id DESC
             LIMIT 1",
        );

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
            'backupStatus' => match ($latestBackup['action'] ?? null) {
                'super_admin.database_backup_created' => 'healthy',
                'super_admin.database_backup_failed' => 'failed',
                default => 'not_configured',
            },
            'lastSuccessfulBackup' => $lastSuccessfulBackup,
        ];
    }

    /**
     * Creates a portable SQL snapshot of the configured database's tables and
     * views. The returned payload is sent directly as a private download and
     * is never written to the application filesystem.
     *
     * @return array{content:string,filename:string}
     */
    public function createDatabaseBackup(AuthenticatedUser $auth, Request $request): array
    {
        try {
            [$content, $tableCount] = $this->buildDatabaseBackup();
        } catch (\Throwable $exception) {
            $this->audit->record(
                $auth,
                'super_admin.database_backup_failed',
                'database',
                null,
                $request,
                ['reason' => 'backup_generation_failed'],
            );
            throw $exception;
        }

        $this->audit->record(
            $auth,
            'super_admin.database_backup_created',
            'database',
            null,
            $request,
            ['table_count' => $tableCount, 'size_bytes' => strlen($content)],
        );

        return [
            'content' => $content,
            'filename' => 'shopio-database-' . gmdate('Ymd-His') . '.sql',
        ];
    }

    /**
     * @return array{0:string,1:int}
     */
    private function buildDatabaseBackup(): array
    {
        $pdo = $this->db->pdo();
        $databaseStatement = $this->db->query('SELECT DATABASE()');
        if ($databaseStatement === false) {
            throw new \RuntimeException('The selected database could not be determined.');
        }
        $databaseName = $databaseStatement->fetchColumn();
        if (!is_string($databaseName) || $databaseName === '') {
            throw new \RuntimeException('A database must be selected before creating a backup.');
        }

        $this->db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $pdo->beginTransaction();
        try {
            $backup = $this->buildDatabaseSnapshot($pdo, $databaseName);
            $pdo->commit();

            return $backup;
        } catch (\Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    /**
     * @return array{0:string,1:int}
     */
    private function buildDatabaseSnapshot(\PDO $pdo, string $databaseName): array
    {
        $tablesStatement = $this->db->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
        $viewsStatement = $this->db->query("SHOW FULL TABLES WHERE Table_type = 'VIEW'");
        if ($tablesStatement === false || $viewsStatement === false) {
            throw new \RuntimeException('Database objects could not be enumerated for backup.');
        }
        $tables = $tablesStatement->fetchAll(\PDO::FETCH_NUM);
        $views = $viewsStatement->fetchAll(\PDO::FETCH_NUM);

        $sql = [
            '-- Shopio database backup generated at ' . gmdate('Y-m-d H:i:s') . ' UTC',
            'SET NAMES utf8mb4;',
            'SET FOREIGN_KEY_CHECKS=0;',
            'CREATE DATABASE IF NOT EXISTS ' . $this->quoteIdentifier($databaseName) . ';',
            'USE ' . $this->quoteIdentifier($databaseName) . ';',
            '',
        ];

        foreach ($tables as $tableRow) {
            $tableName = (string) ($tableRow[0] ?? '');
            if ($tableName === '') {
                continue;
            }
            $quotedTable = $this->quoteIdentifier($tableName);
            $createTableStatement = $this->db->query('SHOW CREATE TABLE ' . $quotedTable);
            if ($createTableStatement === false) {
                throw new \RuntimeException('A database table definition could not be read.');
            }
            $createTable = $createTableStatement->fetch(\PDO::FETCH_NUM);
            if (!isset($createTable[1])) {
                throw new \RuntimeException('A database table definition could not be read.');
            }
            $sql[] = 'DROP TABLE IF EXISTS ' . $quotedTable . ';';
            $sql[] = (string) $createTable[1] . ';';

            $columnsStatement = $this->db->query('SHOW COLUMNS FROM ' . $quotedTable);
            if ($columnsStatement === false) {
                throw new \RuntimeException('Database table columns could not be read.');
            }
            $columnRows = $columnsStatement->fetchAll(\PDO::FETCH_ASSOC);
            $columns = array_map(static fn (array $column): string => (string) $column['Field'], $columnRows);
            $binaryColumns = [];
            foreach ($columnRows as $column) {
                if (preg_match('/\\b(binary|varbinary|tinyblob|blob|mediumblob|longblob|bit)\\b/i', (string) $column['Type'])) {
                    $binaryColumns[(string) $column['Field']] = true;
                }
            }

            $rows = $this->db->query('SELECT * FROM ' . $quotedTable);
            if ($rows === false) {
                throw new \RuntimeException('Database table data could not be read.');
            }
            $batch = [];
            while (($row = $rows->fetch(\PDO::FETCH_ASSOC)) !== false) {
                $values = [];
                foreach ($columns as $column) {
                    $value = $row[$column] ?? null;
                    if ($value === null) {
                        $values[] = 'NULL';
                    } elseif (isset($binaryColumns[$column])) {
                        $values[] = '0x' . bin2hex((string) $value);
                    } elseif (is_int($value) || is_float($value)) {
                        $values[] = (string) $value;
                    } else {
                        $quotedValue = $pdo->quote((string) $value);
                        if ($quotedValue === false) {
                            throw new \RuntimeException('A database value could not be serialized.');
                        }
                        $values[] = $quotedValue;
                    }
                }
                $batch[] = '(' . implode(', ', $values) . ')';
                if (count($batch) === 100) {
                    $sql[] = 'INSERT INTO ' . $quotedTable . ' ('
                        . implode(', ', array_map($this->quoteIdentifier(...), $columns))
                        . ') VALUES ' . implode(",\n", $batch) . ';';
                    $batch = [];
                }
            }
            if ($batch !== []) {
                $sql[] = 'INSERT INTO ' . $quotedTable . ' ('
                    . implode(', ', array_map($this->quoteIdentifier(...), $columns))
                    . ') VALUES ' . implode(",\n", $batch) . ';';
            }
            $sql[] = '';
        }

        foreach ($views as $viewRow) {
            $viewName = (string) ($viewRow[0] ?? '');
            if ($viewName === '') {
                continue;
            }
            $createViewStatement = $this->db->query('SHOW CREATE VIEW ' . $this->quoteIdentifier($viewName));
            if ($createViewStatement === false) {
                throw new \RuntimeException('A database view definition could not be read.');
            }
            $createView = $createViewStatement->fetch(\PDO::FETCH_ASSOC);
            $definition = (string) ($createView['Create View'] ?? '');
            if ($definition === '') {
                throw new \RuntimeException('A database view definition could not be serialized.');
            }
            $definition = $this->withoutDefiner($definition);
            $sql[] = 'DROP VIEW IF EXISTS ' . $this->quoteIdentifier($viewName) . ';';
            $sql[] = $definition . ';';
            $sql[] = '';
        }

        foreach ([
            ['kind' => 'FUNCTION', 'status' => 'SHOW FUNCTION STATUS', 'name_key' => 'Name', 'create_key' => 'Create Function'],
            ['kind' => 'PROCEDURE', 'status' => 'SHOW PROCEDURE STATUS', 'name_key' => 'Name', 'create_key' => 'Create Procedure'],
        ] as $routineType) {
            $routinesStatement = $this->db->query(
                $routineType['status'] . ' WHERE Db = ' . $pdo->quote($databaseName),
            );
            if ($routinesStatement === false) {
                throw new \RuntimeException('Database routines could not be enumerated for backup.');
            }
            $routines = $routinesStatement->fetchAll(\PDO::FETCH_ASSOC);
            foreach ($routines as $routine) {
                $routineName = (string) ($routine[$routineType['name_key']] ?? '');
                if ($routineName === '') {
                    continue;
                }
                $createRoutine = $this->db->query(
                    'SHOW CREATE ' . $routineType['kind'] . ' ' . $this->quoteIdentifier($routineName),
                );
                if ($createRoutine === false) {
                    throw new \RuntimeException('A database routine definition could not be read.');
                }
                $createRoutineRow = $createRoutine->fetch(\PDO::FETCH_ASSOC);
                $definition = is_array($createRoutineRow)
                    ? ($createRoutineRow[$routineType['create_key']] ?? null)
                    : null;
                if (!is_string($definition) || $definition === '') {
                    throw new \RuntimeException('A database routine definition could not be serialized.');
                }
                $sql[] = 'DELIMITER $$';
                $sql[] = 'DROP ' . $routineType['kind'] . ' IF EXISTS '
                    . $this->quoteIdentifier($routineName) . '$$';
                $sql[] = $this->withoutDefiner($definition) . '$$';
                $sql[] = 'DELIMITER ;';
                $sql[] = '';
            }
        }

        $triggers = $this->db->query('SHOW TRIGGERS FROM ' . $this->quoteIdentifier($databaseName));
        if ($triggers === false) {
            throw new \RuntimeException('Database triggers could not be enumerated for backup.');
        }
        foreach ($triggers->fetchAll(\PDO::FETCH_ASSOC) as $trigger) {
            $triggerName = (string) ($trigger['Trigger'] ?? '');
            if ($triggerName === '') {
                continue;
            }
            $createTrigger = $this->db->query('SHOW CREATE TRIGGER ' . $this->quoteIdentifier($triggerName));
            if ($createTrigger === false) {
                throw new \RuntimeException('A database trigger definition could not be read.');
            }
            $createTriggerRow = $createTrigger->fetch(\PDO::FETCH_ASSOC);
            $definition = is_array($createTriggerRow)
                ? ($createTriggerRow['SQL Original Statement'] ?? null)
                : null;
            if (!is_string($definition) || $definition === '') {
                throw new \RuntimeException('A database trigger definition could not be serialized.');
            }
            $sql[] = 'DELIMITER $$';
            $sql[] = 'DROP TRIGGER IF EXISTS ' . $this->quoteIdentifier($triggerName) . '$$';
            $sql[] = $this->withoutDefiner($definition) . '$$';
            $sql[] = 'DELIMITER ;';
            $sql[] = '';
        }

        $sql[] = 'SET FOREIGN_KEY_CHECKS=1;';

        return [implode("\n", $sql) . "\n", count($tables)];
    }

    private function withoutDefiner(string $definition): string
    {
        return preg_replace(
            '/\\s+DEFINER\\s*=\\s*(?:`(?:``|[^`])*`|[^@\\s]+)@(?:`(?:``|[^`])*`|[^\\s]+)/i',
            '',
            $definition,
        ) ?? $definition;
    }

    private function quoteIdentifier(string $identifier): string
    {
        return '`' . str_replace('`', '``', $identifier) . '`';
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
