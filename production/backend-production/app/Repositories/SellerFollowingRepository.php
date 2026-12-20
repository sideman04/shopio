<?php

declare(strict_types=1);

namespace Shopio\Repositories;

use Shopio\Database\Database;
use Shopio\Services\RedisCacheService;

final class SellerFollowingRepository extends Repository
{
    public function __construct(Database $db, private readonly ?RedisCacheService $cache = null)
    {
        parent::__construct($db);
    }

    /**
     * @return array<string,mixed>|null
     */
    public function findSeller(int $sellerId, bool $lock = false): ?array
    {
        $sql = 'SELECT s.id, s.user_id, s.status, s.verification_status,
                   u.status AS owner_status, u.deleted_at AS owner_deleted_at
            FROM seller_profiles s
            INNER JOIN users u ON u.id = s.user_id
            WHERE s.id = :id LIMIT 1';
        if ($lock) {
            $sql .= ' FOR UPDATE';
        }

        return $this->db->selectOne($sql, ['id' => $sellerId]);
    }

    public function insertIfMissing(int $buyerId, int $sellerId): void
    {
        $this->db->execute(
            'INSERT INTO seller_followers (buyer_id, seller_id)
             VALUES (:buyer_id, :seller_id)
             ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)',
            ['buyer_id' => $buyerId, 'seller_id' => $sellerId],
        );
        $this->invalidatePublicStorefronts();
    }

    public function remove(int $buyerId, int $sellerId): void
    {
        $this->db->execute(
            'DELETE FROM seller_followers WHERE buyer_id = :buyer_id AND seller_id = :seller_id',
            ['buyer_id' => $buyerId, 'seller_id' => $sellerId],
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

    public function isFollowing(int $buyerId, int $sellerId): bool
    {
        return $this->db->scalar(
            'SELECT 1 FROM seller_followers WHERE buyer_id = :buyer_id AND seller_id = :seller_id LIMIT 1',
            ['buyer_id' => $buyerId, 'seller_id' => $sellerId],
        ) !== null;
    }

    public function followerCount(int $sellerId): int
    {
        return (int) $this->db->scalar(
            "SELECT COUNT(*) FROM seller_followers sf
             INNER JOIN users u ON u.id = sf.buyer_id
             WHERE sf.seller_id = :seller_id AND u.status = 'active' AND u.deleted_at IS NULL",
            ['seller_id' => $sellerId],
        );
    }

    /**
     * @return list<array{full_name:string,followed_at:string}>
     */
    public function paginateFollowers(int $sellerId, int $page, int $perPage): array
    {
        [$limit, $offset] = $this->window($page, $perPage);

        return $this->db->select(
            "SELECT u.full_name, sf.created_at AS followed_at
             FROM seller_followers sf
             INNER JOIN users u ON u.id = sf.buyer_id
             WHERE sf.seller_id = :seller_id AND u.status = 'active' AND u.deleted_at IS NULL
             ORDER BY sf.created_at DESC, sf.id DESC
             LIMIT :limit OFFSET :offset",
            ['seller_id' => $sellerId, 'limit' => $limit, 'offset' => $offset],
        );
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function paginateFollowing(int $buyerId, int $page, int $perPage): array
    {
        [$limit, $offset] = $this->window($page, $perPage);

        return $this->db->select(
            "SELECT s.id, s.store_name, s.store_slug, s.logo_url, s.status,
                    s.verification_status, sf.created_at AS followed_at,
                    (s.status = 'active' AND s.verification_status = 'approved'
                     AND seller_owner.status = 'active' AND seller_owner.deleted_at IS NULL) AS is_available,
                    (SELECT COUNT(*) FROM seller_followers count_sf
                     INNER JOIN users count_u ON count_u.id = count_sf.buyer_id
                     WHERE count_sf.seller_id = s.id
                       AND count_u.status = 'active' AND count_u.deleted_at IS NULL) AS follower_count
             FROM seller_followers sf
             INNER JOIN seller_profiles s ON s.id = sf.seller_id
             INNER JOIN users seller_owner ON seller_owner.id = s.user_id
             WHERE sf.buyer_id = :buyer_id
             ORDER BY sf.created_at DESC, sf.id DESC
             LIMIT :limit OFFSET :offset",
            ['buyer_id' => $buyerId, 'limit' => $limit, 'offset' => $offset],
        );
    }

    public function countFollowing(int $buyerId): int
    {
        return (int) $this->db->scalar(
            'SELECT COUNT(*) FROM seller_followers WHERE buyer_id = :buyer_id',
            ['buyer_id' => $buyerId],
        );
    }
}