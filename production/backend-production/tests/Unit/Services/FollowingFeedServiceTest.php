<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\ValidationException;
use Shopio\Repositories\ProductRepository;
use Shopio\Repositories\SellerFollowingRepository;
use Shopio\Services\FollowingFeedService;

final class FollowingFeedServiceTest extends TestCase
{
    public function testRejectsUsersWithoutBuyerRole(): void
    {
        $service = $this->service();
        $buyer = new AuthenticatedUser(7, [], ['seller'], null, 1, 'test', null);

        $this->expectException(AuthorizationException::class);
        $service->feed($buyer, null, null, 'latest', 1, 20, null);
    }

    public function testRejectsUnsupportedSortValues(): void
    {
        $service = $this->service();
        $buyer = new AuthenticatedUser(7, [], ['customer'], null, 1, 'test', null);

        $this->expectException(ValidationException::class);
        $service->feed($buyer, null, null, 'price-asc', 1, 20, null);
    }

    public function testRejectsMalformedCategoryFilters(): void
    {
        $service = $this->service();
        $buyer = new AuthenticatedUser(7, [], ['customer'], null, 1, 'test', null);

        $this->expectException(ValidationException::class);
        $service->feed($buyer, 'electronics OR 1=1', null, 'latest', 1, 20, null);
    }

    public function testRejectsMalformedPaginationCursors(): void
    {
        $service = $this->service();
        $buyer = new AuthenticatedUser(7, [], ['customer'], null, 1, 'test', null);

        $this->expectException(ValidationException::class);
        $service->feed($buyer, null, null, 'latest', 2, 20, 'not-a-valid-cursor');
    }

    private function service(): FollowingFeedService
    {
        $database = new Database();

        return new FollowingFeedService(
            new ProductRepository($database),
            new SellerFollowingRepository($database),
        );
    }
}
