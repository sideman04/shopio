<?php

declare(strict_types=1);

namespace Shopio\Middleware;

use Closure;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Exceptions\HttpException;
use Shopio\Http\Request;
use Shopio\Http\Response;

final class MaintenanceModeMiddleware
{
    private const OPERATIONAL_ROUTES = [
        '/auth/login',
        '/auth/logout',
        '/auth/forgot-password',
        '/auth/reset-password',
        '/auth/verify-email',
        '/auth/resend-verification',
        '/internal/maintenance',
    ];

    public function __construct(private readonly Closure $maintenanceEnabled)
    {
    }

    public function __invoke(Request $request, callable $next): Response
    {
        if (
            !in_array($request->method(), ['POST', 'PUT', 'PATCH', 'DELETE'], true)
            || $this->isOperationalRoute((string) $request->attribute('route_template', ''))
        ) {
            return $next($request);
        }

        $principal = $request->attribute('auth');
        if (
            $principal instanceof AuthenticatedUser
            && ($principal->hasRole('admin') || $principal->hasRole('super_admin'))
        ) {
            return $next($request);
        }

        if (($this->maintenanceEnabled)() !== true) {
            return $next($request);
        }

        throw new HttpException(503, 'The storefront is temporarily read-only for maintenance.');
    }

    private function isOperationalRoute(string $route): bool
    {
        return in_array($route, self::OPERATIONAL_ROUTES, true)
            || str_starts_with($route, '/webhooks/payments/');
    }
}
