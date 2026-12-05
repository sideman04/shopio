<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Middleware;

use PHPUnit\Framework\TestCase;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Middleware\CsrfMiddleware;
use Shopio\Support\Str;

final class CsrfMiddlewareTest extends TestCase
{
    public function testInvalidCookieCsrfTokenIsForbiddenWithoutBeingAnAuthenticationFailure(): void
    {
        $principal = new AuthenticatedUser(
            id: 1,
            user: [],
            roles: ['customer'],
            sellerId: null,
            sessionId: 7,
            via: 'cookie',
            csrfHash: Str::hashToken('expected-token'),
        );
        $request = new Request(
            'POST',
            '/account/update',
            ['x-csrf-token' => 'incorrect-token'],
        );
        $request->setAttribute('auth', $principal);

        try {
            (new CsrfMiddleware())($request, static fn (Request $request): Response => Response::noContent());
            self::fail('An invalid CSRF token must be rejected.');
        } catch (AuthorizationException $exception) {
            self::assertSame(403, $exception->statusCode());
        }
    }
}
