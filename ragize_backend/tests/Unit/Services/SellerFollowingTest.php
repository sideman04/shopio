<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\ValidationException;
use Shopio\Repositories\SellerFollowingRepository;
use Shopio\Services\SellerFollowingService;

final class SellerFollowingTest extends TestCase
{
    public function testMigrationDefinesUniquePairForeignKeysAndQueryIndexes(): void
    {
        $root = dirname(__DIR__, 4);
        $path = $root . '/production/database/migrations/0014_seller_following.sql';
        $this->assertFileExists($path);
        $sql = file_get_contents($path);
        $this->assertIsString($sql);
        $this->assertStringContainsString('CREATE TABLE IF NOT EXISTS seller_followers', $sql);
        $this->assertStringContainsString('UNIQUE KEY uq_seller_followers_buyer_seller (buyer_id, seller_id)', $sql);
        $this->assertStringContainsString('REFERENCES users(id) ON DELETE CASCADE', $sql);
        $this->assertStringContainsString('REFERENCES seller_profiles(id) ON DELETE CASCADE', $sql);
        $this->assertStringContainsString('idx_seller_followers_buyer_created', $sql);
        $this->assertStringContainsString('idx_seller_followers_seller_created', $sql);
        $this->assertStringContainsString('CREATE TABLE seller_followers', file_get_contents($root . '/production/database/production.sql'));
    }

    public function testAUserWithoutCustomerRoleCannotReadTheirFollowing(): void
    {
        $this->expectException(AuthorizationException::class);
        $this->service()->followingCount($this->user(['seller']));
    }

    public function testInvalidSellerIdIsRejectedBeforeDatabaseAccess(): void
    {
        $this->expectException(ValidationException::class);
        $this->service()->follow($this->user(['customer']), 0);
    }

    public function testSelfFollowAndSellerEligibilityAreChecked(): void
    {
        $source = file_get_contents(dirname(__DIR__, 4) . '/ragize_backend/app/Services/SellerFollowingService.php');
        $this->assertIsString($source);
        $this->assertStringContainsString('$seller[\'status\'] !== \'active\'', $source);
        $this->assertStringContainsString('$seller[\'verification_status\'] !== \'approved\'', $source);
        $this->assertStringContainsString('$seller[\'owner_status\'] !== \'active\'', $source);
        $this->assertStringContainsString('$seller[\'owner_deleted_at\'] !== null', $source);
        $this->assertStringContainsString('(int) $seller[\'user_id\'] === $buyer->id', $source);
    }

    public function testSellerFollowerProjectionExcludesPrivateBuyerFields(): void
    {
        $source = file_get_contents(dirname(__DIR__, 4) . '/ragize_backend/app/Repositories/SellerFollowingRepository.php');
        $this->assertIsString($source);
        $this->assertStringContainsString('SELECT u.full_name, sf.created_at AS followed_at', $source);
        $this->assertStringNotContainsString('u.email', $source);
        $this->assertStringNotContainsString('u.phone', $source);
    }

    public function testBothBackendRouteTablesKeepSellerListsPrivate(): void
    {
        $root = dirname(__DIR__, 4);
        foreach (['ragize_backend', 'production/backend-production'] as $backend) {
            $routes = file_get_contents($root . '/' . $backend . '/routes/api.php');
            $this->assertIsString($routes);
            $this->assertStringContainsString("'sellerFollowers'], \$approvedSeller", $routes);
            $this->assertStringContainsString("'follow'], array_merge(\$authCsrf, \$write)", $routes);
        }
    }

    private function service(): SellerFollowingService
    {
        $database = new Database(['database' => 'unused', 'username' => 'unused']);
        return new SellerFollowingService($database, new SellerFollowingRepository($database));
    }

    /** @param list<string> $roles */
    private function user(array $roles): AuthenticatedUser
    {
        return new AuthenticatedUser(17, [], $roles, null, 1, 'session', null);
    }
}