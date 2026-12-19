<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Middleware;

use PHPUnit\Framework\TestCase;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Exceptions\HttpException;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Middleware\MaintenanceModeMiddleware;

final class MaintenanceModeMiddlewareTest extends TestCase
{
    public function testEnabledModeRejectsAllStorefrontWriteMethods(): void
    {
        $middleware = new MaintenanceModeMiddleware(static fn (): bool => true);

        foreach (['POST', 'PUT', 'PATCH', 'DELETE'] as $method) {
            $request = new Request($method, '/orders', []);
            $request->setAttribute('route_template', '/orders');

            try {
                $middleware($request, static fn (Request $request): Response => Response::noContent());
                self::fail(sprintf('%s storefront writes must be rejected during maintenance.', $method));
            } catch (HttpException $exception) {
                self::assertSame(503, $exception->statusCode());
                self::assertSame('The storefront is temporarily read-only for maintenance.', $exception->getMessage());
            }
        }
    }

    public function testBrowsingAndOperationalRoutesRemainAvailable(): void
    {
        $middleware = new MaintenanceModeMiddleware(static fn (): bool => true);
        $next = static fn (Request $request): Response => Response::noContent();
        $products = new Request('GET', '/products', []);
        $login = new Request('POST', '/auth/login', []);
        $webhook = new Request('POST', '/webhooks/payments/provider', []);
        $login->setAttribute('route_template', '/auth/login');
        $webhook->setAttribute('route_template', '/webhooks/payments/{provider}');

        self::assertSame(204, $middleware($products, $next)->status());
        self::assertSame(204, $middleware($login, $next)->status());
        self::assertSame(204, $middleware($webhook, $next)->status());
    }

    public function testAdministratorsCanManageTheStorefrontDuringMaintenance(): void
    {
        $request = new Request('POST', '/admin/settings', []);
        $request->setAttribute('route_template', '/admin/settings');
        $request->setAttribute('auth', new AuthenticatedUser(1, [], ['admin'], null, 1, 'test', null));
        $middleware = new MaintenanceModeMiddleware(static fn (): bool => true);

        self::assertSame(204, $middleware($request, static fn (Request $request): Response => Response::noContent())->status());
    }

    public function testDisabledModeAllowsStorefrontWrites(): void
    {
        $request = new Request('POST', '/orders', []);
        $request->setAttribute('route_template', '/orders');
        $middleware = new MaintenanceModeMiddleware(static fn (): bool => false);

        self::assertSame(204, $middleware($request, static fn (Request $request): Response => Response::noContent())->status());
    }
}
