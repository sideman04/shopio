<?php

declare(strict_types=1);

namespace Shopio\Repositories;

final class NotificationCampaignRepository extends Repository
{
    /**
     * @param list<int> $userIds
     * @return array<string,mixed>
     */
    public function create(
        int $createdBy,
        string $title,
        string $message,
        ?string $targetUrl,
        string $targetType,
        ?string $scheduledAt,
        array $userIds,
        string $requestKey,
    ): array {
        return $this->transaction(function () use (
            $createdBy,
            $title,
            $message,
            $targetUrl,
            $targetType,
            $scheduledAt,
            $userIds,
            $requestKey,
        ): array {
            $existing = $this->db->selectOne(
                'SELECT id FROM notification_campaigns WHERE created_by = :created_by AND request_key = :request_key LIMIT 1',
                ['created_by' => $createdBy, 'request_key' => $requestKey],
            );
            if ($existing !== null) {
                return $this->detail((int) $existing['id']);
            }

            $status = $scheduledAt === null ? 'publishing' : 'scheduled';
            $statement = $this->db->execute(
                'INSERT INTO notification_campaigns
                    (title,message,target_url,target_type,status,scheduled_at,created_by,request_key)
                 VALUES
                    (:title,:message,:target_url,:target_type,:status,:scheduled_at,:created_by,:request_key)
                 ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)',
                [
                    'title' => $title,
                    'message' => $message,
                    'target_url' => $targetUrl,
                    'target_type' => $targetType,
                    'status' => $status,
                    'scheduled_at' => $scheduledAt,
                    'created_by' => $createdBy,
                    'request_key' => $requestKey,
                ],
            );
            $campaignId = $this->db->lastInsertId();
            if ($this->db->affectedRows($statement) > 0) {
                $this->insertRecipients($campaignId, $targetType, $userIds);
            }
            return $this->detail($campaignId);
        });
    }

    /**
     * @param list<int> $userIds
     */
    public function estimate(string $targetType, array $userIds): int
    {
        [$where, $params] = $this->audienceWhere($targetType, $userIds);
        return (int) $this->db->scalar(
            "SELECT COUNT(DISTINCT u.id) FROM users u WHERE u.status = 'active' AND u.deleted_at IS NULL AND {$where}",
            $params,
        );
    }

    /** @return list<array<string,mixed>> */
    public function list(int $page, int $perPage): array
    {
        [$limit, $offset] = $this->window($page, $perPage);
        return $this->db->select(
            "SELECT c.id,c.title,c.message,c.target_url,c.target_type,c.status,c.scheduled_at,
                    c.published_at,c.created_at,c.request_key,
                    COUNT(DISTINCT cr.user_id) AS recipient_count,
                    SUM(cr.status IN ('sent','skipped')) AS processed_count,
                    SUM(cr.status = 'failed') AS failed_count,
                    SUM(cr.status = 'sent' AND n.read_at IS NOT NULL) AS read_count,
                    SUM(cr.status = 'sent' AND n.read_at IS NULL) AS unread_count
             FROM notification_campaigns c
             LEFT JOIN notification_campaign_recipients cr ON cr.campaign_id = c.id
             LEFT JOIN notifications n ON n.id = cr.notification_id
             GROUP BY c.id
             ORDER BY c.created_at DESC,c.id DESC
             LIMIT {$limit} OFFSET {$offset}",
        );
    }

    public function count(): int
    {
        return (int) $this->db->scalar('SELECT COUNT(*) FROM notification_campaigns');
    }

    /** @return array<string,mixed> */
    public function detail(int $id): array
    {
        $row = $this->db->selectOne(
            "SELECT c.id,c.title,c.message,c.target_url,c.target_type,c.status,c.scheduled_at,
                    c.published_at,c.created_at,c.updated_at,c.request_key,
                    COUNT(DISTINCT cr.user_id) AS recipient_count,
                    SUM(cr.status = 'sent') AS sent_count,
                    SUM(cr.status = 'skipped') AS skipped_count,
                    SUM(cr.status = 'failed') AS failed_count,
                    SUM(cr.status = 'sent' AND n.read_at IS NOT NULL) AS read_count,
                    SUM(cr.status = 'sent' AND n.read_at IS NULL) AS unread_count
             FROM notification_campaigns c
             LEFT JOIN notification_campaign_recipients cr ON cr.campaign_id = c.id
             LEFT JOIN notifications n ON n.id = cr.notification_id
             WHERE c.id = :id
             GROUP BY c.id LIMIT 1",
            ['id' => $id],
        );
        if ($row === null) {
            throw new \Shopio\Exceptions\NotFoundException('The requested notification campaign does not exist.');
        }
        foreach (['id','recipient_count','sent_count','skipped_count','failed_count','read_count','unread_count'] as $key) {
            $row[$key] = (int) ($row[$key] ?? 0);
        }
        return $row;
    }

    public function cancel(int $id): bool
    {
        $statement = $this->db->execute(
            "UPDATE notification_campaigns SET status = 'cancelled'
             WHERE id = :id AND status IN ('draft','scheduled')",
            ['id' => $id],
        );
        return $this->db->affectedRows($statement) > 0;
    }

    /** @return list<int> */
    public function dueCampaignIds(int $limit): array
    {
        $rows = $this->db->select(
            "SELECT id FROM notification_campaigns
             WHERE status = 'publishing'
                OR (status = 'scheduled' AND scheduled_at <= UTC_TIMESTAMP())
             ORDER BY COALESCE(scheduled_at,created_at),id
             LIMIT :limit",
            ['limit' => max(1, min(100, $limit))],
        );
        return array_map(static fn (array $row): int => (int) $row['id'], $rows);
    }

    /** @return array{campaign:array<string,mixed>,recipients:list<array<string,mixed>>} */
    public function claimBatch(int $campaignId, int $limit): array
    {
        return $this->transaction(function () use ($campaignId, $limit): array {
            $campaign = $this->db->selectOne(
                "SELECT id,title,message,target_url,status FROM notification_campaigns
                 WHERE id = :id AND status IN ('scheduled','publishing') FOR UPDATE",
                ['id' => $campaignId],
            );
            if ($campaign === null) {
                return ['campaign' => [], 'recipients' => []];
            }
            if ($campaign['status'] === 'scheduled') {
                $this->db->execute(
                    "UPDATE notification_campaigns SET status = 'publishing' WHERE id = :id",
                    ['id' => $campaignId],
                );
            }
            $this->db->execute(
                "UPDATE notification_campaign_recipients SET status = 'pending'
                 WHERE campaign_id = :campaign_id AND status = 'processing'
                   AND updated_at < UTC_TIMESTAMP() - INTERVAL 10 MINUTE",
                ['campaign_id' => $campaignId],
            );
            $recipients = $this->db->select(
                "SELECT id,user_id,attempts FROM notification_campaign_recipients
                 WHERE campaign_id = :campaign_id
                   AND (status = 'pending' OR (status = 'failed' AND attempts < 5))
                 ORDER BY id ASC LIMIT :limit FOR UPDATE",
                ['campaign_id' => $campaignId, 'limit' => max(1, min(500, $limit))],
            );
            if ($recipients !== []) {
                $ids = array_map(static fn (array $row): int => (int) $row['id'], $recipients);
                $placeholders = [];
                $params = ['campaign_id' => $campaignId];
                foreach ($ids as $index => $id) {
                    $key = 'recipient_' . $index;
                    $placeholders[] = ':' . $key;
                    $params[$key] = $id;
                }
                $this->db->execute(
                    'UPDATE notification_campaign_recipients
                     SET status = \'processing\',attempts = attempts + 1,last_error = NULL
                     WHERE campaign_id = :campaign_id AND id IN (' . implode(',', $placeholders) . ')',
                    $params,
                );
            }
            return ['campaign' => $campaign, 'recipients' => $recipients];
        });
    }

    public function updateRecipient(int $recipientId, string $status, ?int $notificationId = null, ?string $error = null): void
    {
        $this->db->execute(
            'UPDATE notification_campaign_recipients
             SET status = :status,notification_id = :notification_id,last_error = :error
             WHERE id = :id',
            [
                'status' => $status,
                'notification_id' => $notificationId,
                'error' => $error === null ? null : mb_substr($error, 0, 500),
                'id' => $recipientId,
            ],
        );
    }

    public function logBatch(int $campaignId, int $size, int $sent, int $skipped, int $failed, string $status, ?string $details = null): void
    {
        $this->db->execute(
            'INSERT INTO notification_delivery_logs
                (campaign_id,batch_size,delivered,skipped,failed,status,details)
             VALUES (:campaign_id,:batch_size,:delivered,:skipped,:failed,:status,:details)',
            [
                'campaign_id' => $campaignId,
                'batch_size' => $size,
                'delivered' => $sent,
                'skipped' => $skipped,
                'failed' => $failed,
                'status' => $status,
                'details' => $details === null ? null : mb_substr($details, 0, 500),
            ],
        );
    }

    public function finalize(int $campaignId): void
    {
        $remaining = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM notification_campaign_recipients
             WHERE campaign_id = :campaign_id
               AND (status IN ('pending','processing') OR (status = 'failed' AND attempts < 5))",
            ['campaign_id' => $campaignId],
        );
        if ($remaining > 0) {
            return;
        }

        $failed = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM notification_campaign_recipients WHERE campaign_id = :campaign_id AND status = 'failed'",
            ['campaign_id' => $campaignId],
        );
        $sent = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM notification_campaign_recipients WHERE campaign_id = :campaign_id AND status = 'sent'",
            ['campaign_id' => $campaignId],
        );
        $status = $failed > 0 && $sent === 0 ? 'failed' : 'published';
        $this->db->execute(
            'UPDATE notification_campaigns SET status = :status,published_at = UTC_TIMESTAMP()
             WHERE id = :id AND status = \'publishing\'',
            ['status' => $status, 'id' => $campaignId],
        );
    }

    /** @return array<string,int> */
    public function statistics(): array
    {
        $row = $this->db->selectOne(
            "SELECT COUNT(DISTINCT c.id) AS campaigns,
                    COALESCE(SUM(cr.status = 'sent'),0) AS sent,
                    COALESCE(SUM(cr.status = 'sent' AND n.read_at IS NOT NULL),0) AS read_count,
                    COALESCE(SUM(cr.status = 'sent' AND n.read_at IS NULL),0) AS unread_count,
                    COALESCE(SUM(cr.status = 'failed'),0) AS failed
             FROM notification_campaigns c
             LEFT JOIN notification_campaign_recipients cr ON cr.campaign_id = c.id
             LEFT JOIN notifications n ON n.id = cr.notification_id",
        ) ?? [];
        return [
            'campaigns' => (int) ($row['campaigns'] ?? 0),
            'sent' => (int) ($row['sent'] ?? 0),
            'read' => (int) ($row['read_count'] ?? 0),
            'unread' => (int) ($row['unread_count'] ?? 0),
            'failed' => (int) ($row['failed'] ?? 0),
        ];
    }

    /** @return list<array<string,mixed>> */
    public function deliveryLogs(?int $campaignId, int $page, int $perPage): array
    {
        [$limit, $offset] = $this->window($page, $perPage);
        $where = $campaignId === null ? '' : 'WHERE campaign_id = :campaign_id';
        return $this->db->select(
            "SELECT id,campaign_id,batch_size,delivered,skipped,failed,status,details,created_at
             FROM notification_delivery_logs {$where}
             ORDER BY created_at DESC,id DESC LIMIT {$limit} OFFSET {$offset}",
            $campaignId === null ? [] : ['campaign_id' => $campaignId],
        );
    }

    /** @return list<array<string,mixed>> */
    public function processingLogs(int $page, int $perPage): array
    {
        [$limit, $offset] = $this->window($page, $perPage);
        return $this->db->select(
            'SELECT id,event_key,event_type,category,status,attempts,details,created_at
             FROM notification_logs
             ORDER BY created_at DESC,id DESC LIMIT ' . $limit . ' OFFSET ' . $offset,
        );
    }

    public function processingLogCount(): int
    {
        return (int) $this->db->scalar('SELECT COUNT(*) FROM notification_logs');
    }

    /** @return list<array<string,mixed>> */
    public function categories(): array
    {
        return $this->db->select(
            'SELECT category_key,label,enabled,essential,retention_days,updated_at
             FROM notification_categories ORDER BY essential DESC,label ASC',
        );
    }

    public function updateCategory(string $key, bool $enabled, int $retentionDays): void
    {
        $this->db->execute(
            'UPDATE notification_categories SET enabled = :enabled,retention_days = :retention_days
             WHERE category_key = :category_key',
            [
                'enabled' => $enabled,
                'retention_days' => max(1, min(3650, $retentionDays)),
                'category_key' => $key,
            ],
        );
    }

    public function purgeExpiredNotifications(): int
    {
        return $this->db->affectedRows($this->db->execute(
            'DELETE n FROM notifications n
             INNER JOIN notification_categories c ON c.category_key = n.category
             WHERE n.created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL c.retention_days DAY)',
        ));
    }

    /** @param list<int> $userIds
     *  @return array{0:string,1:array<string,mixed>}
     */
    private function audienceWhere(string $targetType, array $userIds): array
    {
        if ($targetType === 'selected') {
            if ($userIds === []) {
                return ['1 = 0', []];
            }
            $slots = [];
            $params = [];
            foreach (array_values(array_unique($userIds)) as $index => $userId) {
                $key = 'selected_' . $index;
                $slots[] = ':' . $key;
                $params[$key] = $userId;
            }
            return ['u.id IN (' . implode(',', $slots) . ')', $params];
        }

        if ($targetType === 'all') {
            return [
                "EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                         WHERE ur.user_id = u.id AND r.code IN ('customer','seller'))",
                [],
            ];
        }
        $role = match ($targetType) {
            'customers' => 'customer',
            'sellers' => 'seller',
            'admins' => 'admin',
            default => '',
        };
        if ($role === '') {
            throw new \InvalidArgumentException('Unsupported notification campaign audience.');
        }
        return [
            'EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                     WHERE ur.user_id = u.id AND r.code = :audience_role)',
            ['audience_role' => $role],
        ];
    }

    /** @param list<int> $userIds */
    private function insertRecipients(int $campaignId, string $targetType, array $userIds): void
    {
        [$where, $params] = $this->audienceWhere($targetType, $userIds);
        $this->db->execute(
            "INSERT IGNORE INTO notification_campaign_recipients (campaign_id,user_id)
             SELECT :campaign_id,u.id FROM users u
             WHERE u.status = 'active' AND u.deleted_at IS NULL AND {$where}",
            ['campaign_id' => $campaignId, ...$params],
        );
    }
}
