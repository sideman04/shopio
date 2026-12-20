<?php

declare(strict_types=1);

namespace Shopio\Middleware;

use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\SecurityMonitoringService;
use Shopio\Services\SecurityThreatDetector;
use Shopio\Support\Logger;
use Throwable;

final class SecurityMonitoringMiddleware
{
    private bool $monitoringUnavailableLogged = false;

    public function __construct(
        private readonly SecurityMonitoringService $monitoring,
        private readonly SecurityThreatDetector $detector,
        private readonly Database $database,
    ) {
    }

    public function __invoke(Request $request, callable $next): Response
    {
        if (!$this->isApiRequest($request) || $request->method() === 'OPTIONS') {
            return $next($request);
        }

        $this->database->resetQueryMetrics();
        $requestStartedAt = hrtime(true);
        $ip = $request->clientIp();
        if (filter_var($ip, FILTER_VALIDATE_IP) === false) {
            $ip = null;
        }

        $ipRule = null;
        try {
            $ipRule = $this->monitoring->activeIpRule($ip);
        } catch (Throwable $exception) {
            $this->logUnavailable($exception);
        }

        if ($ipRule !== null && $ipRule['rule_type'] === 'BLOCK') {
            $response = Response::error(
                'Requests from this address are temporarily restricted.',
                [],
                403,
                is_string($request->attribute('request_id')) ? $request->attribute('request_id') : null,
            )->withHeader('X-Request-Id', (string) $request->attribute('request_id', ''));
            $databaseMetrics = $this->database->queryMetrics();
            $this->recordSafely(
                $request,
                $response,
                [],
                $ipRule,
                round((hrtime(true) - $requestStartedAt) / 1_000_000, 3),
                $databaseMetrics['durationMs'],
            );

            return $response;
        }

        $response = $next($request);
        try {
            $monitoringEnabled = $this->monitoring->monitoringEnabled();
            if ($monitoringEnabled) {
                $signals = $this->detector->detect($request);
                $databaseMetrics = $this->database->queryMetrics();
                $this->monitoring->recordRequest(
                    $request,
                    $response,
                    $signals,
                    $ipRule,
                    round((hrtime(true) - $requestStartedAt) / 1_000_000, 3),
                    $databaseMetrics['durationMs'],
                );
            }
        } catch (Throwable $exception) {
            $this->logUnavailable($exception);
        }

        return $response;
    }

    private function recordSafely(
        Request $request,
        Response $response,
        array $signals,
        ?array $rule,
        float $responseTimeMs,
        float $databaseTimeMs,
    ): void
    {
        try {
            $this->monitoring->recordRequest($request, $response, $signals, $rule, $responseTimeMs, $databaseTimeMs);
        } catch (Throwable $exception) {
            $this->logUnavailable($exception);
        }
    }

    private function isApiRequest(Request $request): bool
    {
        $prefix = '/' . trim(Config::get('API_PREFIX', '/api/v1') ?? '/api/v1', '/');
        $path = $request->path();

        return $path === $prefix
            || str_starts_with($path, $prefix . '/')
            || $path === '/api'
            || str_starts_with($path, '/api/');
    }

    private function logUnavailable(Throwable $exception): void
    {
        if ($this->monitoringUnavailableLogged) {
            return;
        }
        $this->monitoringUnavailableLogged = true;
        Logger::instance()->error('Security telemetry or IP protection lookup failed; this request continued without those controls', [
            'exception' => $exception::class,
        ]);
    }
}
