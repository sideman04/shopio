<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\NotFoundException;
use Shopio\Exceptions\ValidationException;
use Shopio\Repositories\SellerFollowingRepository;

final class SellerFollowingService
{
    public function __construct(
        private readonly Database $db,
        private readonly SellerFollowingRepository $following,
    ) {
    }

    /** @return array{sellerId:int,following:bool,followerCount:int} */
    public function follow(AuthenticatedUser $buyer, int $sellerId): array
    {
        $this->assertBuyer($buyer);
        $this->assertSellerId($sellerId);

        return $this->db->transaction(function () use ($buyer, $sellerId): array {
            $seller = $this->following->findSeller($sellerId, true);
            if ($seller === null || $seller['status'] !== 'active' || $seller['verification_status'] !== 'approved'
                || $seller['owner_status'] !== 'active' || $seller['owner_deleted_at'] !== null) {
                throw new NotFoundException('The requested store does not exist.');
            }
            if ((int) $seller['user_id'] === $buyer->id) {
                throw new ValidationException(['seller_id' => ['You cannot follow your own store.']]);
            }

            $this->following->insertIfMissing($buyer->id, $sellerId);

            return [
                'sellerId' => $sellerId,
                'following' => true,
                'followerCount' => $this->following->followerCount($sellerId),
            ];
        });
    }

    /** @return array{sellerId:int,following:bool,followerCount:int} */
    public function unfollow(AuthenticatedUser $buyer, int $sellerId): array
    {
        $this->assertBuyer($buyer);
        $this->assertSellerId($sellerId);

        return $this->db->transaction(function () use ($buyer, $sellerId): array {
            if ($this->following->findSeller($sellerId) === null) {
                throw new NotFoundException('The requested store does not exist.');
            }

            $this->following->remove($buyer->id, $sellerId);

            return [
                'sellerId' => $sellerId,
                'following' => false,
                'followerCount' => $this->following->followerCount($sellerId),
            ];
        });
    }

    /** @return array{sellerId:int,following:bool} */
    public function status(AuthenticatedUser $buyer, int $sellerId): array
    {
        $this->assertBuyer($buyer);
        $this->assertSellerId($sellerId);
        if ($this->following->findSeller($sellerId) === null) {
            throw new NotFoundException('The requested store does not exist.');
        }

        return ['sellerId' => $sellerId, 'following' => $this->following->isFollowing($buyer->id, $sellerId)];
    }

    /** @return array{sellerId:int,followerCount:int} */
    public function publicFollowerCount(int $sellerId): array
    {
        $this->assertSellerId($sellerId);
        $seller = $this->following->findSeller($sellerId);
        if ($seller === null || $seller['status'] !== 'active' || $seller['verification_status'] !== 'approved'
            || $seller['owner_status'] !== 'active' || $seller['owner_deleted_at'] !== null) {
            throw new NotFoundException('The requested store does not exist.');
        }

        return ['sellerId' => $sellerId, 'followerCount' => $this->following->followerCount($sellerId)];
    }

    /** @return array{items:list<array{fullName:string,followedAt:string}>,total:int} */
    public function sellerFollowers(AuthenticatedUser $seller, int $page, int $perPage): array
    {
        if (!$seller->isSeller() || $seller->sellerId === null) {
            throw new AuthorizationException('A seller account is required.');
        }
        $this->assertSellerId($seller->sellerId);

        $rows = $this->following->paginateFollowers($seller->sellerId, $page, $perPage);
        $items = array_map(static fn (array $row): array => [
            'fullName' => (string) $row['full_name'],
            'followedAt' => (string) $row['followed_at'],
        ], $rows);

        return ['items' => $items, 'total' => $this->following->followerCount($seller->sellerId)];
    }

    /** @return array{items:list<array<string,mixed>>,total:int} */
    public function following(AuthenticatedUser $buyer, int $page, int $perPage): array
    {
        $this->assertBuyer($buyer);
        $rows = $this->following->paginateFollowing($buyer->id, $page, $perPage);
        $items = array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'storeName' => (string) $row['store_name'],
            'storeSlug' => (string) $row['store_slug'],
            'logoUrl' => $row['logo_url'] !== null ? (string) $row['logo_url'] : null,
            'followerCount' => (int) $row['follower_count'],
            'isAvailable' => (bool) $row['is_available'],
            'followedAt' => (string) $row['followed_at'],
        ], $rows);

        return ['items' => $items, 'total' => $this->following->countFollowing($buyer->id)];
    }

    public function followingCount(AuthenticatedUser $buyer): int
    {
        $this->assertBuyer($buyer);

        return $this->following->countFollowing($buyer->id);
    }

    private function assertBuyer(AuthenticatedUser $user): void
    {
        if (!$user->hasRole('customer')) {
            throw new AuthorizationException('A buyer account is required.');
        }
    }

    private function assertSellerId(int $sellerId): void
    {
        if ($sellerId < 1) {
            throw new ValidationException(['seller_id' => ['Choose a valid store.']]);
        }
    }
}