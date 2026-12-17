<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\SellerFollowingService;

final class SellerFollowingController extends Controller
{
    private const MAX_PAGE = 100_000;

    public function __construct(private readonly SellerFollowingService $following)
    {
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

        return $this->paginated($result['items'], $result['total'], $page, $perPage, 'Followers retrieved successfully', $request);
    }

    public function buyerFollowing(Request $request): Response
    {
        $page = $this->boundedPage($request);
        $perPage = $this->perPage($request, 20, 50);
        $result = $this->following->following($this->auth($request), $page, $perPage);

        return $this->paginated($result['items'], $result['total'], $page, $perPage, 'Followed stores retrieved successfully', $request);
    }

    public function buyerFollowingCount(Request $request): Response
    {
        $buyer = $this->auth($request);
        $count = $this->following->followingCount($buyer);

        return $this->success(['followingCount' => $count], 'Following count retrieved successfully', 200, [], $request);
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
}