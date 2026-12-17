<?php

declare(strict_types=1);

namespace Shopio\Repositories;

/**
 * In-app notifications.
 */
final class NotificationRepository extends Repository
{
    /**
     * @param array<string,mixed>|null $data
     */
    public function create(
        int $userId,
        string $type,
        string $title,
        string $message,
        ?string $targetUrl = null,
        ?array $data = null,
        string $category = 'general',
        ?string $eventKey = null,
    ): int {
        $category = preg_match('/^[a-z_]{1,40}$/D', $category) === 1 ? $category : 'general';
        if (!$this->categoryEnabled($userId, $category)) {
            $this->log($eventKey, $type, $userId, $category, 'skipped', 'Disabled by recipient preference');
            return 0;
        }

        $sql = $eventKey === null
            ? 'INSERT INTO notifications (user_id, type, category, title, message, target_url, data)
               VALUES (:user_id, :type, :category, :title, :message, :target_url, :data)'
            : 'INSERT INTO notifications (user_id, type, category, title, message, target_url, data, event_key)
               VALUES (:user_id, :type, :category, :title, :message, :target_url, :data, :event_key)
               ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)';
        $this->db->execute(
            $sql,
            [
                'user_id' => $userId,
                'type' => mb_substr($type, 0, 80),
                'category' => $category,
                'title' => mb_substr($title, 0, 180),
                'message' => mb_substr($message, 0, 5000),
                'target_url' => $targetUrl,
                'data' => $data === null
                    ? null
                    : json_encode($data, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE),
                ...($eventKey === null ? [] : ['event_key' => mb_substr($eventKey, 0, 191)]),
            ],
        );

        $id = $this->db->lastInsertId();
        $this->log($eventKey, $type, $userId, $category, 'delivered');
        return $id;
    }

    /**
     * @return array{rows:list<array<string,mixed>>,total:int,unread:int}
     */
    public function paginateForUser(
        int $userId,
        bool $onlyUnread,
        int $page,
        int $perPage,
        ?string $category = null,
        ?string $search = null,
        ?string $readStatus = null,
    ): array
    {
        $where = ['user_id = :user_id'];
        if ($onlyUnread) {
            $where[] = 'read_at IS NULL';
        }
        if ($category !== null && preg_match('/^[a-z_]{1,40}$/D', $category) === 1) {
            $where[] = 'category = :category';
        }
        if ($readStatus === 'read') {
            $where[] = 'read_at IS NOT NULL';
        }
        if ($readStatus === 'unread') {
            $where[] = 'read_at IS NULL';
        }
        if ($search !== null && trim($search) !== '') {
            $where[] = '(title LIKE :search OR message LIKE :search)';
        }

        $whereSql = implode(' AND ', $where);
        [$limit, $offset] = $this->window($page, $perPage);

        $params = ['user_id' => $userId];
        if (isset($category) && preg_match('/^[a-z_]{1,40}$/D', $category) === 1) {
            $params['category'] = $category;
        }
        if ($search !== null && trim($search) !== '') {
            $params['search'] = '%' . str_replace(['%', '_'], ['\\%', '\\_'], trim(mb_substr($search, 0, 100))) . '%';
        }
        $total = (int) $this->db->scalar("SELECT COUNT(*) FROM notifications WHERE {$whereSql}", $params);

        $rows = $this->db->select(
            "SELECT id, user_id, type, category, title, message, target_url, data, read_at, created_at
             FROM notifications
             WHERE {$whereSql}
             ORDER BY created_at DESC, id DESC
             LIMIT {$limit} OFFSET {$offset}",
            $params,
        );

        return ['rows' => $rows, 'total' => $total, 'unread' => $this->unreadCount($userId)];
    }

    public function unreadCount(int $userId): int
    {
        return (int) $this->db->scalar(
            'SELECT COUNT(*) FROM notifications WHERE user_id = :user_id AND read_at IS NULL',
            ['user_id' => $userId],
        );
    }

    public function markRead(int $id, int $userId): bool
    {
        $statement = $this->db->execute(
            'UPDATE notifications SET read_at = UTC_TIMESTAMP()
             WHERE id = :id AND user_id = :user_id AND read_at IS NULL',
            ['id' => $id, 'user_id' => $userId],
        );

        if ($this->db->affectedRows($statement) > 0) {
            return true;
        }

        // Already read is still a success for the caller; verify ownership.
        return $this->db->scalar(
            'SELECT 1 FROM notifications WHERE id = :id AND user_id = :user_id LIMIT 1',
            ['id' => $id, 'user_id' => $userId],
        ) !== null;
    }

    public function markAllRead(int $userId): int
    {
        return $this->db->affectedRows($this->db->execute(
            'UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = :user_id AND read_at IS NULL',
            ['user_id' => $userId],
        ));
    }

    public function deleteForUser(int $id, int $userId): bool
    {
        return $this->db->affectedRows($this->db->execute(
            'DELETE FROM notifications WHERE id = :id AND user_id = :user_id',
            ['id' => $id, 'user_id' => $userId],
        )) > 0;
    }

    public function clearReadForUser(int $userId): int
    {
        return $this->db->affectedRows($this->db->execute(
            'DELETE FROM notifications WHERE user_id = :user_id AND read_at IS NOT NULL',
            ['user_id' => $userId],
        ));
    }

    /** @return array<string,bool> */
    public function preferencesForUser(int $userId): array
    {
        $defaults = $this->defaultPreferences();
        $row = $this->db->selectOne(
            'SELECT orders, payments, messages, rewards, referrals, seller_activities, inventory_alerts, announcements
             FROM notification_preferences WHERE user_id = :user_id',
            ['user_id' => $userId],
        );
        if ($row === null) {
            return $defaults;
        }

        foreach (array_keys($defaults) as $key) {
            $defaults[$key] = (bool) $row[$key];
        }
        return $defaults;
    }

    /** @param array<string,bool> $preferences */
    public function updatePreferences(int $userId, array $preferences): array
    {
        $allowed = array_keys($this->defaultPreferences());
        $columns = [];
        $params = ['user_id' => $userId];
        foreach ($allowed as $key) {
            if (array_key_exists($key, $preferences)) {
                $columns[] = "{$key} = VALUES({$key})";
                $params[$key] = $preferences[$key];
            }
        }
        if ($params === ['user_id' => $userId]) {
            return $this->preferencesForUser($userId);
        }

        $insertColumns = ['user_id', ...array_keys(array_intersect_key($preferences, array_flip($allowed)))];
        $placeholders = array_map(static fn (string $column): string => ':' . $column, $insertColumns);
        $this->db->execute(
            'INSERT INTO notification_preferences (' . implode(',', $insertColumns) . ')
             VALUES (' . implode(',', $placeholders) . ')
             ON DUPLICATE KEY UPDATE ' . implode(',', $columns),
            $params,
        );
        return $this->preferencesForUser($userId);
    }

    /**
     * @return list<array{id:int,user_id:int,full_name:string}>
     */
    public function nextProductFollowerBatch(int $sellerId, int $afterUserId, int $limit): array
    {
        return $this->db->select(
            "SELECT u.id, u.full_name
             FROM seller_followers sf
             INNER JOIN users u ON u.id = sf.buyer_id
             INNER JOIN user_roles ur ON ur.user_id = u.id
             INNER JOIN roles r ON r.id = ur.role_id AND r.code = 'customer'
             INNER JOIN seller_profiles s ON s.id = sf.seller_id
             INNER JOIN users seller_owner ON seller_owner.id = s.user_id
             WHERE sf.seller_id = :seller_id AND u.id > :after_id
               AND u.status = 'active' AND u.deleted_at IS NULL
               AND s.status = 'active' AND s.verification_status = 'approved'
               AND seller_owner.status = 'active' AND seller_owner.deleted_at IS NULL
             GROUP BY u.id, u.full_name
             ORDER BY u.id ASC
             LIMIT :limit",
            ['seller_id' => $sellerId, 'after_id' => $afterUserId, 'limit' => $limit],
        );
    }

    /** @return array<string,mixed>|null */
    public function publicProductForFollowers(int $productId): ?array
    {
        return $this->db->selectOne(
            "SELECT p.id, p.seller_id, p.name, p.slug, s.store_name,
                    (SELECT pi.image_url FROM product_images pi
                     WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS image_url
             FROM products p
             INNER JOIN seller_profiles s ON s.id = p.seller_id
             INNER JOIN users owner ON owner.id = s.user_id
             WHERE p.id = :product_id AND p.status = 'active' AND p.deleted_at IS NULL
               AND s.status = 'active' AND s.verification_status = 'approved'
               AND owner.status = 'active' AND owner.deleted_at IS NULL
             LIMIT 1",
            ['product_id' => $productId],
        );
    }

    /** @return list<int> */
    public function activeUsersWithRole(string $role, int $limit = 1000): array
    {
        $rows = $this->db->select(
            "SELECT DISTINCT u.id FROM users u
             INNER JOIN user_roles ur ON ur.user_id = u.id
             INNER JOIN roles r ON r.id = ur.role_id
             WHERE r.code = :role AND u.status = 'active' AND u.deleted_at IS NULL
             ORDER BY u.id ASC LIMIT :limit",
            ['role' => $role, 'limit' => max(1, min(5000, $limit))],
        );
        return array_map(static fn (array $row): int => (int) $row['id'], $rows);
    }

    public function log(
        ?string $eventKey,
        string $eventType,
        ?int $recipientId,
        string $category,
        string $status,
        ?string $details = null,
    ): void {
        $this->db->execute(
            'INSERT INTO notification_logs (event_key,event_type,recipient_id,category,status,details)
             VALUES (:event_key,:event_type,:recipient_id,:category,:status,:details)',
            [
                'event_key' => $eventKey,
                'event_type' => mb_substr($eventType, 0, 100),
                'recipient_id' => $recipientId,
                'category' => $category,
                'status' => $status,
                'details' => $details === null ? null : mb_substr($details, 0, 500),
            ],
        );
    }

    private function categoryEnabled(int $userId, string $category): bool
    {
        $preferences = $this->defaultPreferences();
        $preferenceColumn = array_key_exists($category, $preferences)
            ? "COALESCE(p.{$category}, 1)"
            : '1';
        $row = $this->db->selectOne(
            "SELECT c.enabled, c.essential, {$preferenceColumn} AS preference_enabled
             FROM notification_categories c
             LEFT JOIN notification_preferences p ON p.user_id = :user_id
             WHERE c.category_key = :category
             LIMIT 1",
            ['user_id' => $userId, 'category' => $category],
        );
        if ($row === null) {
            return true;
        }
        return (bool) $row['essential']
            || ((bool) $row['enabled'] && (bool) $row['preference_enabled']);
    }

    /** @return array<string,bool> */
    private function defaultPreferences(): array
    {
        return [
            'orders' => true,
            'payments' => true,
            'messages' => true,
            'rewards' => true,
            'referrals' => true,
            'seller_activities' => true,
            'inventory_alerts' => true,
            'announcements' => true,
        ];
    }
}
