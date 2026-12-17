<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\ValidationException;
use Shopio\Repositories\ProductRepository;
use Shopio\Repositories\SellerFollowingRepository;
use Shopio\Support\Presenter;

final class FollowingFeedService
{
    public function __construct(
        private readonly ProductRepository $products,
        private readonly SellerFollowingRepository $following,
    ) {
    }

    /**
     * @return array{
     *     items:list<array<string,mixed>>,
     *     total:int,
     *     followingCount:int,
     *     hasMore:bool,
     *     nextCursor:?string
     * }
     */
    public function feed(
        AuthenticatedUser $buyer,
        ?string $categorySlug,
        ?string $sellerSlug,
        string $sort,
        int $page,
        int $perPage,
        ?string $cursor,
    ): array {
        if (!$buyer->hasRole('customer')) {
            throw new AuthorizationException('A buyer account is required.');
        }

        if (!in_array($sort, ['latest', 'recently_updated'], true)) {
            throw new ValidationException(['sort' => ['Choose latest or recently updated.']]);
        }
        $categorySlug = $this->validateSlug($categorySlug, 'category', 150);
        $sellerSlug = $this->validateSlug($sellerSlug, 'seller', 180);
        $cursorData = $this->validateCursor($cursor);

        $result = $this->products->followingFeed(
            $buyer->id,
            $categorySlug,
            $sellerSlug,
            $sort,
            $page,
            $perPage,
            $cursorData,
        );
        $nextCursor = null;
        if ($result['hasMore'] && $result['rows'] !== []) {
            $lastRow = $result['rows'][array_key_last($result['rows'])];
            $cursorValue = (string) $lastRow['feed_sort_at'] . '|' . (int) $lastRow['id'];
            $nextCursor = rtrim(strtr(base64_encode($cursorValue), '+/', '-_'), '=');
        }

        return [
            'items' => array_map([Presenter::class, 'followingFeedProduct'], $result['rows']),
            'total' => $result['total'],
            'followingCount' => $this->following->countFollowing($buyer->id),
            'hasMore' => $result['hasMore'],
            'nextCursor' => $nextCursor,
        ];
    }

    private function validateSlug(?string $value, string $field, int $maxLength): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (strlen($value) > $maxLength || preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $value) !== 1) {
            throw new ValidationException([$field => ['Choose a valid filter.']]);
        }

        return $value;
    }

    /**
     * @return array{timestamp:string,id:int}|null
     */
    private function validateCursor(?string $value): ?array
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (strlen($value) > 128 || preg_match('/^[A-Za-z0-9_-]+$/D', $value) !== 1) {
            throw new ValidationException(['cursor' => ['Choose a valid feed cursor.']]);
        }

        $base64 = strtr($value, '-_', '+/');
        $base64 = str_pad($base64, (int) (ceil(strlen($base64) / 4) * 4), '=', STR_PAD_RIGHT);
        $decoded = base64_decode($base64, true);
        if (!is_string($decoded) || preg_match('/^(.+)\|([1-9][0-9]*)$/D', $decoded, $matches) !== 1) {
            throw new ValidationException(['cursor' => ['Choose a valid feed cursor.']]);
        }

        $timestamp = $matches[1];
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $timestamp);
        $id = filter_var($matches[2], FILTER_VALIDATE_INT);
        if ($date === false || $date->format('Y-m-d H:i:s') !== $timestamp || $id === false) {
            throw new ValidationException(['cursor' => ['Choose a valid feed cursor.']]);
        }

        return ['timestamp' => $timestamp, 'id' => $id];
    }
}
