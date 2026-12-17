<?php

declare(strict_types=1);

namespace Shopio\Repositories;

final class SystemEventRepository extends Repository
{
    public function record(
        string $eventId,
        string $category,
        string $severity,
        string $description,
        ?int $actorUserId,
        ?string $ipAddress,
        ?string $userAgent,
        ?string $requestId,
        ?array $metadata,
    ): int {
        $this->db->execute(
            'INSERT INTO system_events
             (event_id, category, severity, description, actor_user_id, ip_address, user_agent, request_id, metadata)
             VALUES
             (:event_id, :category, :severity, :description, :actor, INET6_ATON(:ip), :user_agent, :request_id, :metadata)',
            [
                'event_id' => $eventId,
                'category' => mb_substr($category, 0, 80),
                'severity' => strtoupper($severity),
                'description' => mb_substr($description, 0, 1000),
                'actor' => $actorUserId,
                'ip' => $ipAddress,
                'user_agent' => $userAgent === null ? null : mb_substr($userAgent, 0, 500),
                'request_id' => $requestId === null ? null : mb_substr($requestId, 0, 128),
                'metadata' => $metadata === null ? null : json_encode(
                    $metadata,
                    JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE,
                ),
            ],
        );

        return $this->db->lastInsertId();
    }

    public function paginate(array $filters, int $page, int $perPage): array
    {
        $where = ['1=1'];
        $params = [];

        if (!empty($filters['category'])) {
            $where[] = 's.category = :category';
            $params['category'] = (string) $filters['category'];
        }
        if (!empty($filters['severity'])) {
            $where[] = 's.severity = :severity';
            $params['severity'] = strtoupper((string) $filters['severity']);
        }
        if (!empty($filters['actor_user_id'])) {
            $where[] = 's.actor_user_id = :actor';
            $params['actor'] = (int) $filters['actor_user_id'];
        }
        if (!empty($filters['date_from'])) {
            $where[] = 's.created_at >= :date_from';
            $params['date_from'] = (string) $filters['date_from'];
        }
        if (!empty($filters['date_to'])) {
            $where[] = 's.created_at <= :date_to';
            $params['date_to'] = (string) $filters['date_to'];
        }
        if (!empty($filters['q'])) {
            $needle = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], (string) $filters['q']) . '%';
            $where[] = '(s.description LIKE :q ESCAPE \'\\\' OR s.request_id LIKE :q_request)';
            $params['q'] = $needle;
            $params['q_request'] = $needle;
        }

        [$limit, $offset] = $this->window($page, $perPage);
        $sqlWhere = implode(' AND ', $where);
        $total = (int) $this->db->scalar("SELECT COUNT(*) FROM system_events s WHERE {$sqlWhere}", $params);
        $rows = $this->db->select(
            "SELECT s.id, s.event_id, s.category, s.severity, s.description,
                    s.actor_user_id, INET6_NTOA(s.ip_address) AS ip_address,
                    s.user_agent, s.request_id, s.metadata, s.created_at,
                    u.full_name AS actor_name, u.email AS actor_email
             FROM system_events s
             LEFT JOIN users u ON u.id = s.actor_user_id
             WHERE {$sqlWhere}
             ORDER BY s.created_at DESC, s.id DESC
             LIMIT {$limit} OFFSET {$offset}",
            $params,
        );

        return ['rows' => $rows, 'total' => $total];
    }
}
