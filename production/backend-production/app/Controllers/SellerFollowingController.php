<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\FollowingFeedService;
use Shopio\Services\SellerFollowingService;

final class SellerFollowingController extends Controller
{
    private const MAX_PAGE = 100_000;

    public function __construct(
        private readonly SellerFollowingService $following,
        private readonly FollowingFeedService $feed,
    ) {
    }

    /** @param array<string,string> $params */
    public function follow(Request $request, array $params): Response
    {
        return $this->success(
            $this->following->follow($this->auth($request), $this->sellerId($params)),
            'Store followed successfully',
            200,
            [],
            $request,
        );
    }

    /** @param array<string,string> $params */
    public function unfollow(Request $request, array $params): Response
    {
        return $this->success(
            $this->following->unfollow($this->auth($request), $this->sellerId($params)),
            'Store unfollowed successfully',
            200,
            [],
            $request,
        );
    }

    /** @param array<string,string> $params */
    public function status(Request $request, array $params): Response
    {
        return $this->success(
            $this->following->status($this->auth($request), $this->sellerId($params)),
            'Follow status retrieved successfully',
            200,
            [],
            $request,
        );
    }

    /** @param array<string,string> $params */
    public function count(Request $request, array $params): Response
    {
        return $this->success(
            $this->following->publicFollowerCount($this->sellerId($params)),
            'Follower count retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function sellerFollowers(Request $request): Response
    {
        $page = $this->boundedPage($request);
        $perPage = $this->perPage($request, 20, 50);
        $result = $this->following->sellerFollowers($this->auth($request), $page, $perPage);
        return $this->paginated(
            $result['items'],
            $result['total'],
            $page,
            $perPage,
            'Followers retrieved successfully',
            $request,
        );
    }

    public function buyerFollowing(Request $request): Response
    {
        $page = $this->boundedPage($request);
        $perPage = $this->perPage($request, 20, 50);
        $result = $this->following->following($this->auth($request), $page, $perPage);
        return $this->paginated(
            $result['items'],
            $result['total'],
            $page,
            $perPage,
            'Followed stores retrieved successfully',
            $request,
        );
    }

    public function buyerFollowingCount(Request $request): Response
    {
        return $this->success(
            ['followingCount' => $this->following->followingCount($this->auth($request))],
            'Following count retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function buyerFollowingFeed(Request $request): Response
    {
        $page = $this->validatedInteger($request, 'page', 1, self::MAX_PAGE);
        $perPage = $this->validatedInteger($request, 'per_page', 20, 50);
        $result = $this->feed->feed(
            $this->auth($request),
            $this->optionalString($request, 'category'),
            $this->optionalString($request, 'seller'),
            $this->optionalString($request, 'sort') ?? 'latest',
            $page,
            $perPage,
            $this->optionalString($request, 'cursor'),
        );
        $totalPages = (int) ceil($result['total'] / $perPage);

        return $this->success(
            $result['items'],
            'Following feed retrieved successfully',
            200,
            [
                'pagination' => [
                    'total' => $result['total'],
                    'page' => $page,
                    'per_page' => $perPage,
                    'total_pages' => $totalPages,
                    'has_more' => $result['hasMore'],
                ],
                'following_count' => $result['followingCount'],
                'next_cursor' => $result['nextCursor'],
            ],
            $request,
        )->withHeader('Cache-Control', 'private, no-store, max-age=0');
    }

    /** @param array<string,string> $params */
    private function sellerId(array $params): int
    {
        $value = $params['id'] ?? '';
        if (!preg_match('/^[1-9][0-9]*$/D', $value) || filter_var($value, FILTER_VALIDATE_INT) === false) {
            throw new ValidationException(['seller_id' => ['Choose a valid store.']]);
        }

        return (int) $value;
    }

    private function boundedPage(Request $request): int
    {
        return min(self::MAX_PAGE, $this->page($request));
    }

    private function optionalString(Request $request, string $key): ?string
    {
        $value = $request->query($key);
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value)) {
            throw new ValidationException([$key => ['Must be a string.']]);
        }

        return $value;
    }

    private function validatedInteger(Request $request, string $key, int $default, int $maximum): int
    {
        $value = $request->query($key);
        if ($value === null || $value === '') {
            return $default;
        }
        if ((!is_string($value) && !is_int($value))
            || preg_match('/^[1-9][0-9]*$/D', (string) $value) !== 1
            || filter_var($value, FILTER_VALIDATE_INT) === false) {
            throw new ValidationException([$key => ['Must be a positive integer.']]);
        }

        return min($maximum, (int) $value);
    }
}