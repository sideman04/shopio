<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Config\Config;
use Shopio\Http\Cookie;

final class CookieTest extends TestCase
{
    protected function setUp(): void
    {
        Config::reset();
    }

    protected function tearDown(): void
    {
        Config::reset();
    }

    public function testSessionCookieIsHttpOnlyAndCsrfCookieIsReadable(): void
    {
        Config::set('SESSION_SECURE_COOKIE', 'true');
        Config::set('SESSION_SAMESITE', 'Lax');

        $sessionCookie = Cookie::session('ragize_session', 'opaque-token', 3600);
        $csrfCookie = Cookie::csrf('ragize_csrf', 'csrf-token', 3600);

        self::assertStringContainsString('Secure', $sessionCookie);
        self::assertStringContainsString('HttpOnly', $sessionCookie);
        self::assertStringContainsString('SameSite=Lax', $sessionCookie);
        self::assertStringContainsString('Secure', $csrfCookie);
        self::assertStringNotContainsString('HttpOnly', $csrfCookie);
        self::assertStringContainsString('SameSite=Lax', $csrfCookie);
    }
}
