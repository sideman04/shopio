<?php

declare(strict_types=1);

namespace Shopio\Repositories;

use Shopio\Database\Database;
use Shopio\Services\RedisCacheService;

/**
 * Seller store profiles. Public reads return only store-facing columns; owner
 * identity columns are exposed solely to administrators.
 */
final class SellerRepository extends Repository
{
    public function __construct(Database $db, private readonly ?RedisCacheService $cache = null)
    {
        parent::__construct($db);
    }

    private const PUBLIC_COLUMNS = 's.id, s.user_id, s.store_name, s.store_slug, s.store_description,
                                    s.logo_url, s.banner_url, s.business_category, s.contact_phone,
                                    s.region_id, s.city_id, s.address, s.verification_status,
                                    s.commission_rate, s.status, s.created_at, s.updated_at';

    /**
     * @return array<string,mixed>|null
     */
    public function findById(int $id): ?array
    {
        return $this->db->selectOne(
            'SELECT ' . self::PUBLIC_COLUMNS . ' FROM seller_profiles s WHERE s.id = :id LIMIT 1',
            ['id' => $id],
        );
    }

    /**
     * Full row including private/verification columns — for the owning seller.
     *
     * @return array<string,mixed>|null
     */
    public function findByIdWithPrivate(int $id): ?array
    {
        return $this->db->selectOne(
            'SELECT ' . self::PUBLIC_COLUMNS . ', s.preferences, s.verification_notes, s.verified_by, s.verified_at
             FROM seller_profiles s WHERE s.id = :id LIMIT 1',
            ['id' => $id],
        );
    }

    /**
     * @return array<string,mixed>|null
     */
    public function findByUserId(int $userId): ?array
    {
        return $this->db->selectOne(
            'SELECT ' . self::PUBLIC_COLUMNS . ', s.preferences, s.verification_notes, s.verified_by, s.verified_at
             FROM seller_profiles s WHERE s.user_id = :user_id LIMIT 1',
            ['user_id' => $userId],
        );
    }

    /**
     * @return array<string,mixed>|null
     */
    public function findBySlug(string $slug): ?array
    {
        return $this->db->selectOne(
            'SELECT ' . self::PUBLIC_COLUMNS . ' FROM seller_profiles s WHERE s.store_slug = :slug LIMIT 1',
            ['slug' => $slug],
        );
    }

    /**
     * Public storefront data with aggregates from visible products and followers.
     * A seller ID is accepted only from the authenticated principal for own-store
     * preview; it is never read from a request parameter.
     *
     * @return array<string,mixed>|null
     */
    public function findStorefrontBySlug(string $slug, ?int $ownerSellerId = null): ?array
    {
        $visibility = "s.status = 'active' AND s.verification_status = 'approved'";
        $params = ['slug' => $slug];
        if ($ownerSellerId !== null) {
            $visibility = '(' . $visibility . "
                OR (s.id = :owner_seller_id AND s.status <> 'closed'))";
            $params['owner_seller_id'] = $ownerSellerId;
        }

        return $this->db->selectOne(
            'SELECT ' . self::PUBLIC_COLUMNS . ',
                    (SELECT COUNT(*) FROM products p
                     WHERE s.status = \'active\' AND s.verification_status = \'approved\'
                       AND p.seller_id = s.id AND p.status = \'active\'
                       AND p.deleted_at IS NULL) AS product_count,
                    (SELECT COALESCE(ROUND(AVG(r.rating), 2), 0.00)
                     FROM product_reviews r
                     INNER JOIN products reviewed_product ON reviewed_product.id = r.product_id
                     WHERE s.status = \'active\' AND s.verification_status = \'approved\'
                       AND reviewed_product.seller_id = s.id
                       AND reviewed_product.status = \'active\'
                       AND reviewed_product.deleted_at IS NULL
                       AND r.status = \'published\') AS rating,
                    (SELECT COUNT(*) FROM product_reviews r
                     INNER JOIN products reviewed_product ON reviewed_product.id = r.product_id
                     WHERE s.status = \'active\' AND s.verification_status = \'approved\'
                       AND reviewed_product.seller_id = s.id
                       AND reviewed_product.status = \'active\'
                       AND reviewed_product.deleted_at IS NULL
                       AND r.status = \'published\') AS review_count,
                    (SELECT COUNT(*) FROM seller_followers sf
                     INNER JOIN users follower ON follower.id = sf.buyer_id
                     WHERE sf.seller_id = s.id
                       AND follower.status = \'active\' AND follower.deleted_at IS NULL) AS follower_count
             FROM seller_profiles s
             INNER JOIN users owner ON owner.id = s.user_id
             WHERE s.store_slug = :slug AND ' . $visibility . '
               AND owner.status = \'active\' AND owner.deleted_at IS NULL
             LIMIT 1',
            $params,
        );
    }

    /**
     * @return list<array{store_slug:string}>
     */
    public function publicStoreSlugs(): array
    {
        return $this->db->select(
            "SELECT store_slug FROM seller_profiles
             WHERE status = 'active' AND verification_status = 'approved'
               AND EXISTS (
                   SELECT 1 FROM products p
                   WHERE p.seller_id = seller_profiles.id
                     AND p.status = 'active' AND p.deleted_at IS NULL
               )
             ORDER BY store_slug",
        );
    }

    public function slugExists(string $slug, ?int $exceptId = null): bool
    {
        $sql = 'SELECT 1 FROM seller_profiles WHERE store_slug = :slug';
        $params = ['slug' => $slug];

        if ($exceptId !== null) {
            $sql .= ' AND id <> :except';
            $params['except'] = $exceptId;
        }

        return $this->db->scalar($sql . ' LIMIT 1', $params) !== null;
    }

    public function create(int $userId, string $storeName, string $slug, ?string $description, ?string $businessCategory, string $commissionRate): int
    {
        $this->db->execute(
            'INSERT INTO seller_profiles
                (user_id, store_name, store_slug, store_description, business_category, commission_rate, verification_status, status)
             VALUES
                (:user_id, :store_name, :slug, :description, :business_category, :commission_rate, \'not_submitted\', \'active\')',
            [
                'user_id' => $userId,
                'store_name' => $storeName,
                'slug' => $slug,
                'description' => $description,
                'business_category' => $businessCategory,
                'commission_rate' => $commissionRate,
            ],
        );

        return $this->db->lastInsertId();
    }

    /**
     * Explicit allowlist; `verification_status`, `status` and `commission_rate`
     * are deliberately excluded (they require an administrative pathway).
     *
     * @param array<string,mixed> $fields
     */
    public function updateProfile(int $sellerId, array $fields): void
    {
        $allowed = [
            'store_name',
            'store_description',
            'logo_url',
            'banner_url',
            'business_category',
            'contact_phone',
            'region_id',
            'city_id',
            'address',
            'status',
        ];
        $sets = [];
        $params = ['id' => $sellerId];

        foreach ($allowed as $column) {
            if (!array_key_exists($column, $fields)) {
                continue;
            }
            $sets[] = "{$column} = :{$column}";
            $params[$column] = $fields[$column];
        }

        if ($sets === []) {
            return;
        }

        $this->db->execute('UPDATE seller_profiles SET ' . implode(', ', $sets) . ' WHERE id = :id', $params);
        $this->invalidatePublicStorefronts();
    }

    /**
     * @param array<string,mixed> $preferences
     */
    public function setPreferences(int $sellerId, array $preferences): void
    {
        $this->db->execute(
            'UPDATE seller_profiles SET preferences = :preferences WHERE id = :id',
            ['preferences' => json_encode($preferences, JSON_THROW_ON_ERROR), 'id' => $sellerId],
        );
    }

    /**
     * Moves a store into the review queue when documents are uploaded. An
     * already-approved store keeps its verified status.
     */
    public function markVerificationPending(int $sellerId): void
    {
        $this->db->execute(
            "UPDATE seller_profiles
             SET verification_status = 'pending', verification_notes = NULL
             WHERE id = :id AND verification_status IN ('not_submitted', 'rejected')",
            ['id' => $sellerId],
        );
        $this->invalidatePublicStorefronts();
    }

    public function markAutoApproved(int $sellerId): void
    {
        $this->db->execute(
            "UPDATE seller_profiles
             SET verification_status = 'approved', verification_notes = NULL,
                 verified_at = UTC_TIMESTAMP()
             WHERE id = :id",
            ['id' => $sellerId],
        );
        $this->invalidatePublicStorefronts();
    }

    public function updateVerification(int $sellerId, string $status, ?string $notes, int $verifiedBy): void
    {
        $this->db->execute(
            'UPDATE seller_profiles
             SET verification_status = :status, verification_notes = :notes,
                 verified_by = :verified_by, verified_at = UTC_TIMESTAMP()
             WHERE id = :id',
            ['status' => $status, 'notes' => $notes, 'verified_by' => $verifiedBy, 'id' => $sellerId],
        );
        $this->invalidatePublicStorefronts();
    }

    public function setStatus(int $sellerId, string $status): void
    {
        $this->db->execute(
            'UPDATE seller_profiles SET status = :status WHERE id = :id',
            ['status' => $status, 'id' => $sellerId],
        );
        $this->invalidatePublicStorefronts();
    }

    public function close(int $sellerId): void
    {
        $this->db->execute(
            "UPDATE seller_profiles SET status = 'closed' WHERE id = :id",
            ['id' => $sellerId],
        );
        $this->invalidatePublicStorefronts();
    }

    private function invalidatePublicStorefronts(): void
    {
        if ($this->cache === null) {
            return;
        }

        $this->db->afterCommit(function (): void {
            $this->cache?->clearNamespace('catalog');
            $this->cache?->clearNamespace('homepage');
        }, 'cache:public-catalog');
    }

    public function setCommissionRate(int $sellerId, string $rate): void
    {
        $this->db->execute(
            'UPDATE seller_profiles SET commission_rate = :rate WHERE id = :id',
            ['rate' => $rate, 'id' => $sellerId],
        );
    }

    /**
     * @return array<string,mixed>|null
     */
    public function lockForUpdate(int $sellerId): ?array
    {
        return $this->db->selectOne(
            'SELECT id, user_id, commission_rate, status, verification_status
             FROM seller_profiles WHERE id = :id LIMIT 1 FOR UPDATE',
            ['id' => $sellerId],
        );
    }

    /**
     * @param array<string,mixed> $filters
     * @return array{rows:list<array<string,mixed>>,total:int}
     */
    public function paginateAdmin(array $filters, int $page, int $perPage): array
    {
        $where = ['1=1'];
        $params = [];

        if (!empty($filters['q'])) {
            $where[] = '(s.store_name LIKE :q OR s.store_slug LIKE :q OR u.email LIKE :q OR u.full_name LIKE :q)';
            $params['q'] = '%' . str_replace(['%', '_'], ['\\%', '\\_'], (string) $filters['q']) . '%';
        }

        if (!empty($filters['verification_status'])) {
            $where[] = 's.verification_status = :vs';
            $params['vs'] = (string) $filters['verification_status'];
        }

        if (!empty($filters['status'])) {
            $where[] = 's.status = :st';
            $params['st'] = (string) $filters['status'];
        }

        $whereSql = implode(' AND ', $where);
        [$limit, $offset] = $this->window($page, $perPage);

        $total = (int) $this->db->scalar(
            "SELECT COUNT(*) FROM seller_profiles s JOIN users u ON u.id = s.user_id WHERE {$whereSql}",
            $params,
        );

        $rows = $this->db->select(
            "SELECT s.id, s.user_id, s.store_name, s.store_slug, s.store_description, s.logo_url, s.banner_url,
                    s.business_category, s.verification_status, s.verification_notes, s.verified_at,
                    s.commission_rate, s.status, s.created_at,
                    u.full_name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, u.status AS owner_status,
                    (SELECT COUNT(*) FROM products p WHERE p.seller_id = s.id AND p.deleted_at IS NULL) AS product_count
             FROM seller_profiles s
             JOIN users u ON u.id = s.user_id
             WHERE {$whereSql}
             ORDER BY s.created_at DESC, s.id DESC
             LIMIT {$limit} OFFSET {$offset}",
            $params,
        );

        return ['rows' => $rows, 'total' => $total];
    }

    public function countActive(): int
    {
        return (int) $this->db->scalar("SELECT COUNT(*) FROM seller_profiles WHERE status = 'active'");
    }

    public function countPendingVerification(): int
    {
        return (int) $this->db->scalar(
            "SELECT COUNT(*) FROM seller_profiles WHERE verification_status = 'pending'",
        );
    }

    public function countCreatedSince(string $sinceUtc): int
    {
        return (int) $this->db->scalar(
            'SELECT COUNT(*) FROM seller_profiles WHERE created_at >= :since',
            ['since' => $sinceUtc],
        );
    }
}
