<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\NotFoundException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Http\Response;

final class SecurityMonitoringService
{
    private const LATENCY_HISTOGRAM_COLUMNS = [
        'latency_le_5ms',
        'latency_le_10ms',
        'latency_le_25ms',
        'latency_le_50ms',
        'latency_le_100ms',
        'latency_le_250ms',
        'latency_le_500ms',
        'latency_le_1000ms',
        'latency_le_2500ms',
        'latency_le_5000ms',
        'latency_le_10000ms',
        'latency_le_30000ms',
        'latency_le_60000ms',
        'latency_gt_60000ms',
    ];

    private const LATENCY_HISTOGRAM_UPPER_BOUNDS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000, 60000, null];

    private ?array $settingsCache = null;

    public function __construct(
        private readonly Database $db,
        private readonly AuditService $audit,
    ) {
    }

    /** @return array<string,mixed>|null */
    public function activeIpRule(?string $ip): ?array
    {
        if ($ip === null || filter_var($ip, FILTER_VALIDATE_IP) === false) {
            return null;
        }

        return $this->db->selectOne(
            "SELECT id, rule_type, reason, expires_at
             FROM security_ip_rules
             WHERE ip_address = INET6_ATON(:ip)
               AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP())
             LIMIT 1",
            ['ip' => $ip],
        );
    }

    public function monitoringEnabled(): bool
    {
        return (bool) $this->settings()['monitoring_enabled'];
    }

    /**
     * Record endpoint-level performance aggregates and optional security events.
     * Request values and bodies are never persisted.
     *
     * @param list<array{code:string,category:string,severity:string,confidence:int,description:string}> $signals
     * @param array<string,mixed>|null $ipRule
     */
    public function recordRequest(
        Request $request,
        Response $response,
        array $signals,
        ?array $ipRule,
        float $responseTimeMs,
        float $databaseTimeMs,
    ): void
    {
        $settings = $this->settings();
        if (!$settings['monitoring_enabled']) {
            return;
        }

        $routeTemplate = $request->attribute('route_template');
        $endpoint = is_string($routeTemplate) ? $routeTemplate : $this->safeEndpoint();
        $isBlocked = $ipRule !== null && $ipRule['rule_type'] === 'BLOCK';
        $this->recordEndpointMetric(
            $request->method(),
            $endpoint,
            $response->status(),
            $isBlocked,
            $responseTimeMs,
            $databaseTimeMs,
        );
        $isResponseSignal = false;
        if ($isBlocked) {
            $signals = [[
                'code' => 'blocked_ip_request',
                'category' => 'ip_protection',
                'severity' => 'HIGH',
                'confidence' => 100,
                'description' => 'Request was denied by an active IP block rule.',
            ]];
        } elseif ($signals === []) {
            $statusSignal = $this->responseSignal($response->status());
            if ($statusSignal === null) {
                return;
            }
            $signals = [$statusSignal];
            $isResponseSignal = true;
        }

        usort($signals, static fn (array $a, array $b): int => $b['confidence'] <=> $a['confidence']);
        $primary = $signals[0];
        $auth = $request->attribute('auth');
        $actorId = $auth instanceof AuthenticatedUser ? $auth->id : null;
        $ip = $request->clientIp();
        if (filter_var($ip, FILTER_VALIDATE_IP) === false) {
            $ip = null;
        }
        if (($isResponseSignal || ($ipRule !== null && $ipRule['rule_type'] === 'BLOCK'))
            && $this->responseEventAlreadyRecorded($ip, $primary['code'])) {
            return;
        }
        $queryKeys = array_values(array_filter(array_map(
            static fn (mixed $key): string => mb_substr((string) $key, 0, 80),
            array_keys($request->queryAll()),
        ), static fn (string $key): bool => $key !== ''));
        $userAgent = $request->userAgent();
        $userAgent = $userAgent === null ? null : mb_substr(
            preg_replace('/[\x00-\x1F\x7F]/u', '', preg_replace('/\bBearer\s+\S+/i', 'Bearer [REDACTED]', $userAgent) ?? '') ?? '',
            0,
            500,
        );
        $codes = array_values(array_unique(array_map(static fn (array $signal): string => $signal['code'], $signals)));
        $action = $ipRule !== null && $ipRule['rule_type'] === 'BLOCK'
            ? 'BLOCKED'
            : ($response->status() === 429 ? 'RATE_LIMITED' : 'ALLOWED');

        $eventId = $this->insertEvent(
            $request,
            $primary,
            $action,
            $actorId,
            $ip,
            $userAgent,
            $endpoint,
            $queryKeys,
            $codes,
            $response->status(),
        );

        if (
            $settings['automatic_blocking_enabled']
            && $ip !== null
            && $ipRule === null
            && !($auth instanceof AuthenticatedUser && $auth->hasRole('super_admin'))
            && $primary['confidence'] >= $settings['automatic_block_confidence_threshold']
            && $primary['severity'] !== 'LOW'
        ) {
            $this->applyAutomaticBlockIfThresholdReached(
                $ip,
                $primary,
                $request,
                $settings,
                $eventId,
            );
        }
    }

    /**
     * @return array{items:list<array<string,mixed>>,total:int}
     */
    public function events(array $filters, int $page, int $perPage): array
    {
        $where = ['1=1'];
        $params = [];
        foreach (['category', 'severity', 'action', 'rule_code'] as $field) {
            if (!empty($filters[$field])) {
                $where[] = "e.{$field} = :{$field}";
                $params[$field] = in_array($field, ['severity', 'action'], true)
                    ? strtoupper((string) $filters[$field])
                    : (string) $filters[$field];
            }
        }
        if (!empty($filters['ip'])) {
            $where[] = 'e.source_ip = INET6_ATON(:ip)';
            $params['ip'] = trim((string) $filters['ip']);
        }
        if (!empty($filters['date_from'])) {
            $where[] = 'e.created_at >= :date_from';
            $params['date_from'] = (string) $filters['date_from'];
        }
        if (!empty($filters['date_to'])) {
            $where[] = 'e.created_at <= :date_to';
            $params['date_to'] = (string) $filters['date_to'];
        }
        if (!empty($filters['q'])) {
            $needle = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], (string) $filters['q']) . '%';
            $where[] = '(e.rule_code LIKE :q_code ESCAPE \'\\\\\' OR e.endpoint LIKE :q_endpoint ESCAPE \'\\\\\'
                         OR e.request_id LIKE :q_request ESCAPE \'\\\\\' OR INET6_NTOA(e.source_ip) LIKE :q_ip ESCAPE \'\\\\\')';
            $params['q_code'] = $needle;
            $params['q_endpoint'] = $needle;
            $params['q_request'] = $needle;
            $params['q_ip'] = $needle;
        }

        $perPage = max(1, min(100, $perPage));
        $offset = (max(1, $page) - 1) * $perPage;
        $sqlWhere = implode(' AND ', $where);
        $total = (int) $this->db->scalar("SELECT COUNT(*) FROM security_events e WHERE {$sqlWhere}", $params);
        $rows = $this->db->select(
            "SELECT e.id, e.request_id, e.rule_code, e.category, e.severity, e.confidence,
                    e.action, e.http_method, e.endpoint, e.query_keys, e.actor_user_id,
                    INET6_NTOA(e.source_ip) AS ip_address, e.user_agent, e.response_status,
                    e.details, e.created_at, u.full_name AS actor_name
             FROM security_events e
             LEFT JOIN users u ON u.id = e.actor_user_id
             WHERE {$sqlWhere}
             ORDER BY e.created_at DESC, e.id DESC
             LIMIT {$perPage} OFFSET {$offset}",
            $params,
        );

        return ['items' => array_map([$this, 'presentEvent'], $rows), 'total' => $total];
    }

    /**
     * @return array<string,mixed>
     */
    public function investigateEvent(int $id): array
    {
        $row = $this->db->selectOne(
            'SELECT e.id, e.request_id, e.rule_code, e.category, e.severity, e.confidence,
                    e.action, e.http_method, e.endpoint, e.query_keys, e.actor_user_id,
                    INET6_NTOA(e.source_ip) AS ip_address, e.user_agent, e.response_status,
                    e.details, e.created_at, u.full_name AS actor_name
             FROM security_events e
             LEFT JOIN users u ON u.id = e.actor_user_id
             WHERE e.id = :id LIMIT 1',
            ['id' => $id],
        );
        if ($row === null) {
            throw new NotFoundException('Security event not found.');
        }

        $event = $this->presentEvent($row);
        $event['relatedEvents'] = [];
        if ($event['ipAddress'] !== null) {
            $related = $this->db->select(
                'SELECT id, rule_code, category, severity, action, http_method, endpoint,
                        response_status, created_at
                 FROM security_events
                 WHERE source_ip = INET6_ATON(:ip) AND id <> :id
                   AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)
                 ORDER BY created_at DESC, id DESC LIMIT 20',
                ['ip' => $event['ipAddress'], 'id' => $id],
            );
            $event['relatedEvents'] = $related;
        }
        if ($event['actorUserId'] !== null) {
            $event['recentAccountEvents'] = $this->db->select(
                'SELECT id, rule_code, category, severity, action, http_method, endpoint,
                        response_status, created_at
                 FROM security_events
                 WHERE actor_user_id = :actor AND id <> :id
                   AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)
                 ORDER BY created_at DESC, id DESC LIMIT 20',
                ['actor' => $event['actorUserId'], 'id' => $id],
            );
            $event['recentSessions'] = $this->db->select(
                'SELECT id, INET6_NTOA(ip_address) AS ip_address, user_agent, created_at,
                        last_used_at, expires_at, revoked_at, revoked_reason
                 FROM sessions WHERE user_id = :actor
                 ORDER BY created_at DESC, id DESC LIMIT 20',
                ['actor' => $event['actorUserId']],
            );
        } else {
            $event['recentAccountEvents'] = [];
            $event['recentSessions'] = [];
        }

        return $event;
    }

    /**
     * @return array<string,mixed>
     */
    public function overview(): array
    {
        $byDay = $this->db->select(
            "SELECT DATE(created_at) AS date, COUNT(*) AS events,
                    SUM(severity IN ('HIGH','CRITICAL')) AS high_severity
             FROM security_events
             WHERE created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)
             GROUP BY DATE(created_at) ORDER BY date",
        );
        $topCategories = $this->db->select(
            'SELECT category, COUNT(*) AS count
             FROM security_events
             WHERE created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)
             GROUP BY category ORDER BY count DESC LIMIT 8',
        );
        $topSources = $this->db->select(
            'SELECT INET6_NTOA(source_ip) AS ip_address, COUNT(*) AS count,
                    MAX(created_at) AS last_seen
             FROM security_events
             WHERE source_ip IS NOT NULL AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)
             GROUP BY source_ip ORDER BY count DESC LIMIT 8',
        );

        return [
            'events24h' => (int) $this->db->scalar(
                'SELECT COUNT(*) FROM security_events WHERE created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)',
            ),
            'highSeverity24h' => (int) $this->db->scalar(
                "SELECT COUNT(*) FROM security_events
                 WHERE severity IN ('HIGH','CRITICAL') AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)",
            ),
            'blockedRequests24h' => (int) $this->db->scalar(
                'SELECT COALESCE(SUM(blocked_count), 0) FROM security_endpoint_metrics
                 WHERE bucket_started_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)',
            ),
            'requests24h' => (int) $this->db->scalar(
                'SELECT COALESCE(SUM(request_count), 0) FROM security_endpoint_metrics
                 WHERE bucket_started_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)',
            ),
            'activeBlockedIps' => (int) $this->db->scalar(
                "SELECT COUNT(*) FROM security_ip_rules
                 WHERE rule_type = 'BLOCK' AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP())",
            ),
            'eventsByDay' => $byDay,
            'topCategories' => $topCategories,
            'topSources' => $topSources,
            'settings' => $this->settings(),
        ];
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function ipRules(): array
    {
        return $this->db->select(
            "SELECT id, INET6_NTOA(ip_address) AS ip_address, rule_type, reason, expires_at,
                    created_at, updated_at, (expires_at IS NULL OR expires_at > UTC_TIMESTAMP()) AS active
             FROM security_ip_rules
             ORDER BY (rule_type = 'BLOCK') DESC, active DESC, created_at DESC LIMIT 500",
        );
    }

    /**
     * @return array<string,mixed>
     */
    public function createIpRule(
        AuthenticatedUser $actor,
        Request $request,
        string $ip,
        string $type,
        string $reason,
        ?int $durationMinutes,
    ): array {
        $ip = trim($ip);
        $type = strtoupper(trim($type));
        $reason = trim($reason);
        if (filter_var($ip, FILTER_VALIDATE_IP) === false) {
            throw new ValidationException(['ip' => ['Enter a valid IPv4 or IPv6 address.']]);
        }
        if (!in_array($type, ['BLOCK', 'ALLOWLIST'], true)) {
            throw new ValidationException(['type' => ['Choose BLOCK or ALLOWLIST.']]);
        }
        if (mb_strlen($reason) < 3 || mb_strlen($reason) > 500) {
            throw new ValidationException(['reason' => ['Reason must be between 3 and 500 characters.']]);
        }
        if ($type === 'BLOCK' && ($durationMinutes === null || $durationMinutes < 1 || $durationMinutes > 525_600)) {
            throw new ValidationException(['duration_minutes' => ['Block duration must be between 1 minute and 365 days.']]);
        }
        if ($type === 'ALLOWLIST' && $durationMinutes !== null && ($durationMinutes < 1 || $durationMinutes > 525_600)) {
            throw new ValidationException(['duration_minutes' => ['Allowlist duration must be between 1 minute and 365 days.']]);
        }

        $expiresAt = $durationMinutes === null ? null : gmdate('Y-m-d H:i:s', time() + ($durationMinutes * 60));
        $this->db->transaction(function () use ($ip, $type, $reason, $expiresAt, $actor, $request): void {
            $opposite = $type === 'BLOCK' ? 'ALLOWLIST' : 'BLOCK';
            $conflict = $this->db->selectOne(
                "SELECT id FROM security_ip_rules
                 WHERE ip_address = INET6_ATON(:ip) AND rule_type = :type
                   AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP()) LIMIT 1 FOR UPDATE",
                ['ip' => $ip, 'type' => $opposite],
            );
            if ($conflict !== null) {
                throw new ConflictException('Remove the active ' . strtolower($opposite) . ' rule before adding this rule.');
            }

            $this->db->execute(
                'INSERT INTO security_ip_rules (ip_address, rule_type, reason, expires_at, created_by)
                 VALUES (INET6_ATON(:ip), :type, :reason, :expires, :actor)
                 ON DUPLICATE KEY UPDATE
                   rule_type = IF(rule_type = VALUES(rule_type)
                     OR (expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP()), VALUES(rule_type), rule_type),
                   reason = IF(rule_type = VALUES(rule_type)
                     OR (expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP()), VALUES(reason), reason),
                   expires_at = IF(rule_type = VALUES(rule_type)
                     OR (expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP()), VALUES(expires_at), expires_at),
                   created_by = IF(rule_type = VALUES(rule_type)
                     OR (expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP()), VALUES(created_by), created_by),
                   updated_at = UTC_TIMESTAMP()',
                ['ip' => $ip, 'type' => $type, 'reason' => $reason, 'expires' => $expiresAt, 'actor' => $actor->id],
            );
            $savedRule = $this->db->selectOne(
                'SELECT rule_type FROM security_ip_rules WHERE ip_address = INET6_ATON(:ip) LIMIT 1',
                ['ip' => $ip],
            );
            if ($savedRule === null || $savedRule['rule_type'] !== $type) {
                throw new ConflictException('An active opposing IP rule already exists.');
            }

            $this->audit->record(
                $actor,
                'super_admin.security_ip_rule_created',
                'security_ip_rule',
                null,
                $request,
                ['ip' => $ip, 'type' => $type, 'expires_at' => $expiresAt, 'reason' => $reason],
            );
        });

        $rule = $this->db->selectOne(
            "SELECT id, INET6_NTOA(ip_address) AS ip_address, rule_type, reason, expires_at,
                    created_at, updated_at, 1 AS active
             FROM security_ip_rules WHERE ip_address = INET6_ATON(:ip) AND rule_type = :type LIMIT 1",
            ['ip' => $ip, 'type' => $type],
        );

        return $rule ?? [];
    }

    public function deleteIpRule(AuthenticatedUser $actor, Request $request, int $id): void
    {
        $this->db->transaction(function () use ($actor, $request, $id): void {
            $rule = $this->db->selectOne(
                'SELECT id, INET6_NTOA(ip_address) AS ip_address, rule_type
                 FROM security_ip_rules WHERE id = :id LIMIT 1 FOR UPDATE',
                ['id' => $id],
            );
            if ($rule === null) {
                throw new NotFoundException('IP protection rule not found.');
            }

            $this->db->execute('DELETE FROM security_ip_rules WHERE id = :id', ['id' => $id]);
            $this->audit->record(
                $actor,
                'super_admin.security_ip_rule_removed',
                'security_ip_rule',
                $id,
                $request,
                ['ip' => $rule['ip_address'], 'type' => $rule['rule_type']],
            );
        });
    }

    /**
     * @param list<array{method:string,path:string,authenticated:bool,middleware:list<string>}> $routes
     * @return array{items:list<array<string,mixed>>,total:int}
     */
    public function coverage(array $routes, string $prefix): array
    {
        $observed = $this->db->select(
            'SELECT http_method, endpoint, SUM(request_count) AS requests_7d,
                    SUM(error_count) AS errors_7d, MAX(last_request_at) AS last_request
             FROM security_endpoint_metrics
             WHERE bucket_started_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)
             GROUP BY http_method, endpoint',
        );
        $traffic = [];
        foreach ($observed as $row) {
            $traffic[(string) $row['http_method'] . ' ' . (string) $row['endpoint']] = $row;
        }
        $securityRows = $this->db->select(
            'SELECT http_method, endpoint, COUNT(*) AS security_events_7d,
                    MAX(created_at) AS last_security_event
             FROM security_events
             WHERE created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)
             GROUP BY http_method, endpoint',
        );
        $securityCounts = [];
        foreach ($securityRows as $row) {
            $securityCounts[(string) $row['http_method'] . ' ' . (string) $row['endpoint']] = $row;
        }

        $items = array_map(static function (array $route) use ($traffic, $securityCounts, $prefix): array {
            $path = rtrim($prefix, '/') . $route['path'];
            $key = $route['method'] . ' ' . $route['path'];
            $trafficStats = $traffic[$key] ?? [];
            $securityStats = $securityCounts[$key] ?? [];

            return [
                'method' => $route['method'],
                'path' => $path,
                'authRequired' => $route['authenticated'],
                'middleware' => $route['middleware'],
                'requests7d' => (int) ($trafficStats['requests_7d'] ?? 0),
                'errors7d' => (int) ($trafficStats['errors_7d'] ?? 0),
                'lastRequest' => $trafficStats['last_request'] ?? null,
                'securityEvents7d' => (int) ($securityStats['security_events_7d'] ?? 0),
                'lastSecurityEvent' => $securityStats['last_security_event'] ?? null,
                'telemetryCoverage' => true,
            ];
        }, $routes);
        usort($items, static fn (array $a, array $b): int => [$a['path'], $a['method']] <=> [$b['path'], $b['method']]);

        return ['items' => $items, 'total' => count($items)];
    }

    /**
     * @return array<string,mixed>
     */
    public function updateSettings(AuthenticatedUser $actor, Request $request, array $input): array
    {
        $booleanSettings = ['monitoring_enabled', 'automatic_blocking_enabled'];
        $numericLimits = [
            'automatic_block_threshold' => [3, 100],
            'automatic_block_window_minutes' => [1, 1440],
            'automatic_block_duration_minutes' => [1, 43200],
            'automatic_block_confidence_threshold' => [50, 100],
            'event_retention_days' => [7, 3650],
        ];
        $changes = [];

        foreach ($booleanSettings as $key) {
            if (array_key_exists($key, $input)) {
                $value = filter_var($input[$key], FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE);
                if ($value === null) {
                    throw new ValidationException([$key => ['Provide a boolean value.']]);
                }
                $changes[$key] = $value ? '1' : '0';
            }
        }
        foreach ($numericLimits as $key => [$minimum, $maximum]) {
            if (array_key_exists($key, $input)) {
                $value = filter_var($input[$key], FILTER_VALIDATE_INT);
                if ($value === false || $value < $minimum || $value > $maximum) {
                    throw new ValidationException([$key => ["Value must be between {$minimum} and {$maximum}."]]);
                }
                $changes[$key] = (string) $value;
            }
        }

        if ($changes === []) {
            throw new ValidationException(['settings' => ['Provide at least one supported setting.']]);
        }
        $this->db->transaction(function () use ($changes, $actor, $request): void {
            foreach ($changes as $key => $value) {
                $this->db->execute(
                    'INSERT INTO security_settings (setting_key, setting_value, updated_by)
                     VALUES (:key, :value, :actor)
                     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value),
                                             updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP()',
                    ['key' => $key, 'value' => $value, 'actor' => $actor->id],
                );
            }
            $this->audit->record(
                $actor,
                'super_admin.security_settings_updated',
                'security_settings',
                null,
                $request,
                ['changes' => $changes],
            );
        });
        $this->settingsCache = null;
        $updated = $this->settings();

        return $updated;
    }

    /**
     * @return array<string,mixed>
     */
    public function settings(): array
    {
        if ($this->settingsCache !== null) {
            return $this->settingsCache;
        }

        $defaults = [
            'monitoring_enabled' => true,
            'automatic_blocking_enabled' => false,
            'automatic_block_threshold' => 10,
            'automatic_block_window_minutes' => 10,
            'automatic_block_duration_minutes' => 60,
            'automatic_block_confidence_threshold' => 85,
            'event_retention_days' => 90,
        ];
        $rows = $this->db->select('SELECT setting_key, setting_value FROM security_settings');
        foreach ($rows as $row) {
            $key = (string) $row['setting_key'];
            if (!array_key_exists($key, $defaults)) {
                continue;
            }
            $defaults[$key] = is_bool($defaults[$key])
                ? (string) $row['setting_value'] === '1'
                : (int) $row['setting_value'];
        }

        return $this->settingsCache = $defaults;
    }

    /**
     * @return array{events:int,metrics:int}
     */
    public function purgeExpiredEvents(): array
    {
        $days = max(7, (int) $this->settings()['event_retention_days']);
        $events = $this->db->execute(
            'DELETE FROM security_events WHERE created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL :days DAY)',
            ['days' => $days],
        );
        $metrics = $this->db->execute(
            'DELETE FROM security_endpoint_metrics
             WHERE bucket_started_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL :days DAY)',
            ['days' => $days],
        );

        return [
            'events' => $this->db->affectedRows($events),
            'metrics' => $this->db->affectedRows($metrics),
        ];
    }

    private function recordEndpointMetric(
        string $method,
        string $endpoint,
        int $status,
        bool $blocked,
        float $responseTimeMs,
        float $databaseTimeMs,
    ): void
    {
        $method = mb_substr($method, 0, 12);
        $endpoint = mb_substr($endpoint, 0, 500);
        $hash = hash('sha256', $method . ' ' . $endpoint);
        $failedInsert = $status >= 400 ? 1 : 0;
        $failedUpdate = $failedInsert;
        $blockedCount = $blocked ? 1 : 0;
        $latencyColumn = 'latency_gt_60000ms';
        foreach ([
            5 => 'latency_le_5ms',
            10 => 'latency_le_10ms',
            25 => 'latency_le_25ms',
            50 => 'latency_le_50ms',
            100 => 'latency_le_100ms',
            250 => 'latency_le_250ms',
            500 => 'latency_le_500ms',
            1000 => 'latency_le_1000ms',
            2500 => 'latency_le_2500ms',
            5000 => 'latency_le_5000ms',
            10000 => 'latency_le_10000ms',
            30000 => 'latency_le_30000ms',
            60000 => 'latency_le_60000ms',
        ] as $upperBound => $column) {
            if ($responseTimeMs <= $upperBound) {
                $latencyColumn = $column;
                break;
            }
        }
        $responseTimeMs = max(0, $responseTimeMs);
        $databaseTimeMs = max(0, $databaseTimeMs);
        $histogramColumns = implode(', ', self::LATENCY_HISTOGRAM_COLUMNS);
        $histogramValues = implode(', ', array_map(
            static fn (string $column): string => $column === $latencyColumn ? '1' : '0',
            self::LATENCY_HISTOGRAM_COLUMNS,
        ));
        $histogramUpdates = implode(",\n                                     ", array_map(
            static fn (string $column): string => "{$column} = {$column} + VALUES({$column})",
            self::LATENCY_HISTOGRAM_COLUMNS,
        ));
        $this->db->execute(
            "INSERT INTO security_endpoint_metrics
                (bucket_started_at, http_method, endpoint_hash, endpoint, request_count, error_count, blocked_count,
                 last_request_at, latency_sample_count, response_time_sum_ms, response_time_max_ms,
                 database_time_sum_ms, database_time_max_ms, slow_request_count, {$histogramColumns})
             VALUES
                (DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:00:00'), :method, :hash, :endpoint, 1,
                 :failed_insert, :blocked_insert, UTC_TIMESTAMP(), 1, :response_time, :response_time,
                 :database_time, :database_time, :slow_request, {$histogramValues})
             ON DUPLICATE KEY UPDATE request_count = request_count + 1,
                                     error_count = error_count + :failed_update,
                                     blocked_count = blocked_count + :blocked_update,
                                     last_request_at = UTC_TIMESTAMP(),
                                     latency_sample_count = latency_sample_count + 1,
                                     response_time_sum_ms = response_time_sum_ms + VALUES(response_time_sum_ms),
                                     response_time_max_ms = GREATEST(response_time_max_ms, VALUES(response_time_max_ms)),
                                     database_time_sum_ms = database_time_sum_ms + VALUES(database_time_sum_ms),
                                     database_time_max_ms = GREATEST(database_time_max_ms, VALUES(database_time_max_ms)),
                                     slow_request_count = slow_request_count + VALUES(slow_request_count),
                                     {$histogramUpdates}",
            [
                'method' => $method,
                'hash' => $hash,
                'endpoint' => $endpoint,
                'failed_insert' => $failedInsert,
                'failed_update' => $failedUpdate,
                'blocked_insert' => $blockedCount,
                'blocked_update' => $blockedCount,
                'response_time' => $responseTimeMs,
                'database_time' => $databaseTimeMs,
                'slow_request' => $responseTimeMs >= 1000 ? 1 : 0,
            ],
        );
    }

    /**
     * @return array{windowHours:int,generatedAt:string,totals:array<string,mixed>,hourly:list<array<string,mixed>>,endpoints:list<array<string,mixed>>}
     */
    public function performanceSnapshot(int $hours = 24): array
    {
        $hours = max(1, min(168, $hours));
        $since = (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))
            ->modify("-{$hours} hours")
            ->format('Y-m-d H:i:s');
        $histogramColumns = implode(', ', self::LATENCY_HISTOGRAM_COLUMNS);
        $rows = $this->db->select(
            "SELECT bucket_started_at, http_method, endpoint, request_count, error_count,
                    slow_request_count, latency_sample_count, response_time_sum_ms,
                    response_time_max_ms, database_time_sum_ms, database_time_max_ms,
                    {$histogramColumns}
             FROM security_endpoint_metrics
             WHERE bucket_started_at >= :since
             ORDER BY bucket_started_at ASC",
            ['since' => $since],
        );

        $totals = $this->emptyPerformanceAggregate();
        $hourlyAggregates = [];
        $endpointAggregates = [];
        foreach ($rows as $row) {
            $bucket = (string) $row['bucket_started_at'];
            $isProbe = in_array((string) $row['endpoint'], [
                '/health',
                '/admin/monitoring',
                '/super-admin/monitoring',
            ], true);
            if (!$isProbe) {
                $this->addPerformanceRow($totals, $row);
                $hourlyAggregates[$bucket] ??= $this->emptyPerformanceAggregate();
                $this->addPerformanceRow($hourlyAggregates[$bucket], $row);
            }
            $endpointKey = (string) $row['http_method'] . ' ' . (string) $row['endpoint'];
            $endpointAggregates[$endpointKey] ??= [
                'method' => (string) $row['http_method'],
                'endpoint' => (string) $row['endpoint'],
                'aggregate' => $this->emptyPerformanceAggregate(),
            ];
            $this->addPerformanceRow($endpointAggregates[$endpointKey]['aggregate'], $row);
        }

        $hourly = [];
        foreach ($hourlyAggregates as $bucket => $aggregate) {
            $hourly[] = ['bucketStartedAt' => $bucket] + $this->presentPerformanceAggregate($aggregate);
        }
        $endpoints = [];
        foreach ($endpointAggregates as $endpoint) {
            $endpoints[] = [
                'method' => $endpoint['method'],
                'endpoint' => $endpoint['endpoint'],
            ] + $this->presentPerformanceAggregate($endpoint['aggregate']);
        }
        usort($endpoints, static fn (array $left, array $right): int =>
            ($right['slowRequests'] <=> $left['slowRequests'])
            ?: (($right['p95ServerProcessingTimeMs'] ?? 0) <=> ($left['p95ServerProcessingTimeMs'] ?? 0))
            ?: ($right['requests'] <=> $left['requests'])
        );

        return [
            'windowHours' => $hours,
            'generatedAt' => gmdate('c'),
            'totals' => $this->presentPerformanceAggregate($totals),
            'hourly' => $hourly,
            'endpoints' => array_slice($endpoints, 0, 10),
        ];
    }

    /** @return array<string,int|float> */
    private function emptyPerformanceAggregate(): array
    {
        return [
            'requests' => 0,
            'errors' => 0,
            'slowRequests' => 0,
            'latencySamples' => 0,
            'responseTimeSumMs' => 0.0,
            'responseTimeMaxMs' => 0.0,
            'databaseTimeSumMs' => 0.0,
            'databaseTimeMaxMs' => 0.0,
            'latency_le_5ms' => 0,
            'latency_le_10ms' => 0,
            'latency_le_25ms' => 0,
            'latency_le_50ms' => 0,
            'latency_le_100ms' => 0,
            'latency_le_250ms' => 0,
            'latency_le_500ms' => 0,
            'latency_le_1000ms' => 0,
            'latency_le_2500ms' => 0,
            'latency_le_5000ms' => 0,
            'latency_le_10000ms' => 0,
            'latency_le_30000ms' => 0,
            'latency_le_60000ms' => 0,
            'latency_gt_60000ms' => 0,
        ];
    }

    /** @param array<string,int|float> $aggregate
     *  @param array<string,mixed> $row
     */
    private function addPerformanceRow(array &$aggregate, array $row): void
    {
        $aggregate['requests'] += (int) $row['request_count'];
        $aggregate['errors'] += (int) $row['error_count'];
        $aggregate['slowRequests'] += (int) $row['slow_request_count'];
        $aggregate['latencySamples'] += (int) $row['latency_sample_count'];
        $aggregate['responseTimeSumMs'] += (float) $row['response_time_sum_ms'];
        $aggregate['responseTimeMaxMs'] = max($aggregate['responseTimeMaxMs'], (float) $row['response_time_max_ms']);
        $aggregate['databaseTimeSumMs'] += (float) $row['database_time_sum_ms'];
        $aggregate['databaseTimeMaxMs'] = max($aggregate['databaseTimeMaxMs'], (float) $row['database_time_max_ms']);
        foreach (self::LATENCY_HISTOGRAM_COLUMNS as $column) {
            $aggregate[$column] += (int) $row[$column];
        }
    }

    /** @param array<string,int|float> $aggregate
     *  @return array<string,int|float|null>
     */
    private function presentPerformanceAggregate(array $aggregate): array
    {
        $samples = (int) $aggregate['latencySamples'];
        $requests = (int) $aggregate['requests'];
        return [
            'requests' => $requests,
            'errors' => (int) $aggregate['errors'],
            'errorRatePercent' => $requests === 0 ? 0 : round(((int) $aggregate['errors'] / $requests) * 100, 1),
            'slowRequests' => (int) $aggregate['slowRequests'],
            'latencySamples' => $samples,
            'latencyCoveragePercent' => $requests === 0 ? 0 : round(($samples / $requests) * 100, 1),
            'averageServerProcessingTimeMs' => $samples === 0 ? null : round((float) $aggregate['responseTimeSumMs'] / $samples, 1),
            'p50ServerProcessingTimeMs' => $this->performancePercentile($aggregate, 50),
            'p95ServerProcessingTimeMs' => $this->performancePercentile($aggregate, 95),
            'p99ServerProcessingTimeMs' => $this->performancePercentile($aggregate, 99),
            'maxServerProcessingTimeMs' => $samples === 0 ? null : round((float) $aggregate['responseTimeMaxMs'], 1),
            'averageDatabaseQueryTimeMs' => $samples === 0 ? null : round((float) $aggregate['databaseTimeSumMs'] / $samples, 1),
            'maxDatabaseQueryTimeMs' => $samples === 0 ? null : round((float) $aggregate['databaseTimeMaxMs'], 1),
        ];
    }

    /** @param array<string,int|float> $aggregate */
    private function performancePercentile(array $aggregate, int $percentile): ?float
    {
        $samples = (int) $aggregate['latencySamples'];
        if ($samples === 0) {
            return null;
        }

        $rank = (int) ceil($samples * $percentile / 100);
        $observed = 0;
        foreach (self::LATENCY_HISTOGRAM_COLUMNS as $index => $column) {
            $observed += (int) $aggregate[$column];
            if ($observed >= $rank) {
                $upperBound = self::LATENCY_HISTOGRAM_UPPER_BOUNDS[$index];
                return $upperBound === null
                    ? round((float) $aggregate['responseTimeMaxMs'], 1)
                    : (float) $upperBound;
            }
        }

        return round((float) $aggregate['responseTimeMaxMs'], 1);
    }

    private function responseEventAlreadyRecorded(?string $ip, string $ruleCode): bool
    {
        if ($ip === null) {
            return false;
        }

        return $this->db->selectOne(
            'SELECT id FROM security_events
             WHERE source_ip = INET6_ATON(:ip) AND rule_code = :rule
               AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
             LIMIT 1',
            ['ip' => $ip, 'rule' => $ruleCode],
        ) !== null;
    }

    /**
     * @param array{code:string,category:string,severity:string,confidence:int,description:string} $signal
     * @param list<string> $queryKeys
     * @param list<string> $matchedRules
     */
    private function insertEvent(
        Request $request,
        array $signal,
        string $action,
        ?int $actorId,
        ?string $ip,
        ?string $userAgent,
        string $endpoint,
        array $queryKeys,
        array $matchedRules,
        int $status,
    ): int {
        $details = [
            'description' => $signal['description'],
            'matched_rules' => $matchedRules,
            'content_type' => mb_substr((string) $request->header('content-type', ''), 0, 120),
        ];
        $this->db->execute(
            'INSERT INTO security_events
                (request_id, rule_code, category, severity, confidence, action, http_method,
                 endpoint, query_keys, actor_user_id, source_ip, user_agent, response_status, details)
             VALUES
                (:request_id, :rule_code, :category, :severity, :confidence, :action, :method,
                 :endpoint, :query_keys, :actor, INET6_ATON(:ip), :user_agent, :status, :details)',
            [
                'request_id' => is_string($request->attribute('request_id')) ? $request->attribute('request_id') : null,
                'rule_code' => $signal['code'],
                'category' => $signal['category'],
                'severity' => $signal['severity'],
                'confidence' => $signal['confidence'],
                'action' => $action,
                'method' => mb_substr($request->method(), 0, 12),
                'endpoint' => mb_substr($endpoint, 0, 500),
                'query_keys' => json_encode($queryKeys, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE),
                'actor' => $actorId,
                'ip' => $ip,
                'user_agent' => $userAgent,
                'status' => $status,
                'details' => json_encode($details, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE),
            ],
        );

        return $this->db->lastInsertId();
    }

    /**
     * @param array<string,mixed> $settings
     * @param array{code:string,category:string,severity:string,confidence:int,description:string} $signal
     */
    private function applyAutomaticBlockIfThresholdReached(
        string $ip,
        array $signal,
        Request $request,
        array $settings,
        int $eventId,
    ): void {
        $count = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM security_events
             WHERE source_ip = INET6_ATON(:ip) AND confidence >= :confidence
               AND severity IN ('HIGH','CRITICAL')
               AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL :window MINUTE)",
            [
                'ip' => $ip,
                'confidence' => $settings['automatic_block_confidence_threshold'],
                'window' => $settings['automatic_block_window_minutes'],
            ],
        );
        if ($count < $settings['automatic_block_threshold']) {
            return;
        }

        $allowlisted = $this->db->selectOne(
            "SELECT id FROM security_ip_rules
             WHERE ip_address = INET6_ATON(:ip) AND rule_type = 'ALLOWLIST'
               AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP()) LIMIT 1",
            ['ip' => $ip],
        );
        if ($allowlisted !== null) {
            return;
        }

        $expiresAt = gmdate('Y-m-d H:i:s', time() + ($settings['automatic_block_duration_minutes'] * 60));
        $auth = $request->attribute('auth');
        $this->db->transaction(function () use ($ip, $signal, $request, $eventId, $expiresAt, $auth): void {
            $this->db->execute(
                "INSERT INTO security_ip_rules (ip_address, rule_type, reason, expires_at)
                 VALUES (INET6_ATON(:ip), 'BLOCK', :reason, :expires)
                 ON DUPLICATE KEY UPDATE
                   rule_type = IF(rule_type = 'ALLOWLIST'
                     AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP()), 'ALLOWLIST', 'BLOCK'),
                   reason = IF(rule_type = 'ALLOWLIST'
                     AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP()), reason, VALUES(reason)),
                   expires_at = IF(rule_type = 'ALLOWLIST'
                     AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP()), expires_at, VALUES(expires)),
                   updated_at = UTC_TIMESTAMP()",
                [
                    'ip' => $ip,
                    'reason' => 'Automatic block after repeated high-confidence security indicators.',
                    'expires' => $expiresAt,
                ],
            );
            $activeRule = $this->db->selectOne(
                "SELECT rule_type FROM security_ip_rules
                 WHERE ip_address = INET6_ATON(:ip) AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP())
                 LIMIT 1",
                ['ip' => $ip],
            );
            if ($activeRule === null || $activeRule['rule_type'] !== 'BLOCK') {
                return;
            }
            $this->db->execute(
                "UPDATE security_events SET action = 'AUTO_BLOCKED' WHERE id = :id",
                ['id' => $eventId],
            );
            $this->audit->record(
                $auth instanceof AuthenticatedUser ? $auth : null,
                'security.automatic_ip_block',
                'security_ip_rule',
                null,
                $request,
                [
                    'event_id' => $eventId,
                    'rule_code' => $signal['code'],
                    'confidence' => $signal['confidence'],
                    'expires_at' => $expiresAt,
                ],
            );
        });
    }

    /**
     * @return array{code:string,category:string,severity:string,confidence:int,description:string}|null
     */
    private function responseSignal(int $status): ?array
    {
        $signals = [
            401 => ['unauthorized_response', 'authentication', 'LOW', 30, 'Request received an authentication failure response.'],
            403 => ['forbidden_response', 'authorization', 'LOW', 30, 'Request received an authorization failure response.'],
            404 => ['not_found_response', 'route_enumeration', 'LOW', 20, 'Request targeted a route that does not exist.'],
            405 => ['method_not_allowed_response', 'route_enumeration', 'LOW', 20, 'Request used an unsupported HTTP method for its route.'],
            413 => ['request_too_large', 'request_validation', 'MEDIUM', 50, 'Request exceeded the configured body-size limit.'],
            422 => ['invalid_request_payload', 'request_validation', 'LOW', 20, 'Request payload did not pass validation.'],
            429 => ['rate_limit_exceeded', 'rate_limit', 'MEDIUM', 60, 'Request was rejected by an existing rate limit.'],
        ];
        if (!isset($signals[$status])) {
            return null;
        }
        [$code, $category, $severity, $confidence, $description] = $signals[$status];

        return compact('code', 'category', 'severity', 'confidence', 'description');
    }

    /**
     * @param array<string,mixed> $row
     * @return array<string,mixed>
     */
    private function presentEvent(array $row): array
    {
        $queryKeys = is_string($row['query_keys'] ?? null) ? json_decode($row['query_keys'], true) : [];
        $details = is_string($row['details'] ?? null) ? json_decode($row['details'], true) : [];

        return [
            'id' => (int) $row['id'],
            'requestId' => $row['request_id'] ?? null,
            'ruleCode' => (string) $row['rule_code'],
            'category' => (string) $row['category'],
            'severity' => (string) $row['severity'],
            'confidence' => (int) $row['confidence'],
            'action' => (string) $row['action'],
            'method' => (string) $row['http_method'],
            'endpoint' => (string) $row['endpoint'],
            'queryKeys' => is_array($queryKeys) ? $queryKeys : [],
            'actorUserId' => $row['actor_user_id'] === null ? null : (int) $row['actor_user_id'],
            'actorName' => $row['actor_name'] ?? null,
            'ipAddress' => $row['ip_address'] ?? null,
            'userAgent' => $row['user_agent'] ?? null,
            'responseStatus' => (int) $row['response_status'],
            'details' => is_array($details) ? $details : [],
            'timestamp' => $row['created_at'],
        ];
    }

    private function safeEndpoint(): string
    {
        return '/_unmatched';
    }
}
