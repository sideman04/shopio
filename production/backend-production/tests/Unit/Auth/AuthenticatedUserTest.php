<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Auth;

use PHPUnit\Framework\TestCase;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Exceptions\AuthorizationException;

final class AuthenticatedUserTest extends TestCase
{
    public function test_unverified_seller_cannot_submit_documents(): void
    {
        $user = $this->principal(['seller'], null);

        $this->expectException(AuthorizationException::class);
        $user->assertCanSubmitSellerDocuments();
    }

    public function test_verified_seller_can_submit_documents(): void
    {
        $user = $this->principal(['seller'], '2026-01-01 00:00:00');

        $user->assertCanSubmitSellerDocuments();
        $this->assertTrue($user->isSeller());
    }

    public function test_verified_customer_cannot_submit_seller_documents(): void
    {
        $user = $this->principal(['customer'], '2026-01-01 00:00:00');

        $this->expectException(AuthorizationException::class);
        $user->assertCanSubmitSellerDocuments();
    }

    /**
     * @param list<string> $roles
     */
    private function principal(array $roles, ?string $emailVerifiedAt): AuthenticatedUser
    {
        return new AuthenticatedUser(1, ['email_verified_at' => $emailVerifiedAt], $roles, 1, 1, 'test', null);
    }
}
