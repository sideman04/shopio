<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Config\Config;
use Shopio\Support\Logger;

final class RedisConnectionService implements RedisStoreInterface
{
    private mixed $client = null;

    private float $retryAfter = 0.0;

    private int $failures = 0;

    private float $lastFailureLogAt = 0.0;

    private readonly bool $enabled;

    private readonly string $applicationPrefix;

    public function __construct()
    {
        $this->enabled = Config::bool('REDIS_ENABLED', false);
        $this->applicationPrefix = trim(Config::get('REDIS_PREFIX', 'ragize:') ?? 'ragize:');
    }

    public function getAndTrack(string $key, string $hitKey, string $missKey): ?string
    {
        $result = $this->withClient('get', static function (\Redis $redis) use ($key, $hitKey, $missKey): mixed {
            $script = "local value = redis.call('GET', KEYS[1]); "
                . "if value then redis.call('INCR', KEYS[2]) "
                . "else redis.call('INCR', KEYS[3]) end; return value";

            return $redis->eval($script, [$key, $hitKey, $missKey], 3);
        });

        return is_string($result) ? $result : null;
    }

    public function get(string $key): ?string
    {
        $result = $this->withClient('get', static fn (\Redis $redis): mixed => $redis->get($key));

        return is_string($result) ? $result : null;
    }

    public function set(string $key, string $value, int $ttlSeconds): bool
    {
        $result = $this->withClient('set', static function (\Redis $redis) use ($key, $value, $ttlSeconds): mixed {
            return $ttlSeconds > 0
                ? $redis->set($key, $value, ['ex' => $ttlSeconds])
                : $redis->set($key, $value);
        });

        return $result === true;
    }

    public function delete(string $key): bool
    {
        $result = $this->withClient('delete', static fn (\Redis $redis): mixed => $redis->del($key));

        return $result === true || (is_int($result) && $result > 0);
    }

    public function exists(string $key): bool
    {
        $result = $this->withClient('exists', static fn (\Redis $redis): mixed => $redis->exists($key));

        return $result === true || (is_int($result) && $result > 0);
    }

    public function deleteByPrefix(string $keyPrefix): int
    {
        if ($this->applicationPrefix === '' || !str_starts_with($keyPrefix, $this->applicationPrefix)) {
            return 0;
        }

        $result = $this->withClient('delete_by_prefix', static function (\Redis $redis) use ($keyPrefix): int {
            $cursor = null;
            $deleted = 0;

            do {
                $keys = $redis->scan($cursor, $keyPrefix . '*', 100);
                if (is_array($keys) && $keys !== []) {
                    $safeKeys = array_values(array_filter(
                        $keys,
                        static fn (mixed $key): bool => is_string($key) && str_starts_with($key, $keyPrefix),
                    ));
                    if ($safeKeys !== []) {
                        $deleted += (int) $redis->del($safeKeys);
                    }
                }
            } while ($cursor !== 0 && $cursor !== '0' && $cursor !== null);

            return $deleted;
        });

        return is_int($result) ? $result : 0;
    }

    public function increment(string $key): ?int
    {
        $result = $this->withClient('increment', static fn (\Redis $redis): mixed => $redis->incr($key));

        return is_int($result) ? $result : null;
    }

    public function health(): array
    {
        if (!$this->enabled) {
            return [
                'enabled' => false,
                'available' => false,
                'status' => 'disabled',
                'responseTimeMs' => null,
                'memoryUsageBytes' => null,
            ];
        }

        $startedAt = hrtime(true);
        $redis = $this->connect();
        if (!$redis instanceof \Redis) {
            return [
                'enabled' => true,
                'available' => false,
                'status' => 'unavailable',
                'responseTimeMs' => null,
                'memoryUsageBytes' => null,
            ];
        }

        try {
            $pong = $redis->ping();
            if ($pong !== true && stripos((string) $pong, 'PONG') === false) {
                $this->recordFailure('ping');
                $this->client = null;

                return [
                    'enabled' => true,
                    'available' => false,
                    'status' => 'unavailable',
                    'responseTimeMs' => round((hrtime(true) - $startedAt) / 1_000_000, 2),
                    'memoryUsageBytes' => null,
                ];
            }

            $memory = null;
            try {
                $info = $redis->info('memory');
                $memory = is_array($info) ? ($info['used_memory'] ?? null) : null;
            } catch (\Throwable) {
                $this->recordFailure('memory_info');
            }

            return [
                'enabled' => true,
                'available' => true,
                'status' => 'healthy',
                'responseTimeMs' => round((hrtime(true) - $startedAt) / 1_000_000, 2),
                'memoryUsageBytes' => is_numeric($memory) ? (int) $memory : null,
            ];
        } catch (\Throwable) {
            $this->recordFailure('health');
            $this->client = null;

            return [
                'enabled' => true,
                'available' => false,
                'status' => 'unavailable',
                'responseTimeMs' => round((hrtime(true) - $startedAt) / 1_000_000, 2),
                'memoryUsageBytes' => null,
            ];
        }
    }

    public function failureCount(): int
    {
        return $this->failures;
    }

    private function connect(): ?\Redis
    {
        if (!$this->enabled || $this->client instanceof \Redis) {
            return $this->client instanceof \Redis ? $this->client : null;
        }

        if ($this->retryAfter > microtime(true)) {
            return null;
        }

        if (!extension_loaded('redis') || !class_exists(\Redis::class)) {
            $this->retryAfter = microtime(true) + 1.0;
            $this->recordFailure('extension_unavailable');

            return null;
        }

        $prefix = $this->applicationPrefix;
        if ($prefix === '' || preg_match('/^[A-Za-z0-9:_-]+$/', $prefix) !== 1) {
            $this->retryAfter = microtime(true) + 60.0;
            $this->recordFailure('invalid_prefix');

            return null;
        }

        try {
            $host = Config::get('REDIS_HOST', '127.0.0.1') ?? '127.0.0.1';
            $port = Config::int('REDIS_PORT', 6379);
            $timeout = $this->timeout('REDIS_TIMEOUT', 2.0);
            $readTimeout = $this->timeout('REDIS_READ_TIMEOUT', $timeout);
            $database = Config::int('REDIS_DATABASE', 0);
            if ($port < 1 || $port > 65535 || $database < 0 || $database > 15) {
                $this->retryAfter = microtime(true) + 60.0;
                $this->recordFailure('invalid_configuration');

                return null;
            }

            $redis = new \Redis();
            if (!$redis->connect($host, $port, $timeout, null, 0, $readTimeout)) {
                throw new \RuntimeException('Redis connection failed.');
            }

            $password = Config::get('REDIS_PASSWORD', '') ?? '';
            $username = Config::get('REDIS_USERNAME', '') ?? '';
            if ($password !== '' || $username !== '') {
                $credentials = $username !== '' ? [$username, $password] : $password;
                if (!$redis->auth($credentials)) {
                    throw new \RuntimeException('Redis authentication failed.');
                }
            }

            if ($database !== 0 && !$redis->select($database)) {
                throw new \RuntimeException('Redis database selection failed.');
            }

            $this->client = $redis;
            $this->retryAfter = 0.0;

            return $redis;
        } catch (\Throwable) {
            $this->client = null;
            $this->retryAfter = microtime(true) + 1.0;
            $this->recordFailure('connect');

            return null;
        }
    }

    private function withClient(string $operation, callable $callback): mixed
    {
        $redis = $this->connect();
        if (!$redis instanceof \Redis) {
            return null;
        }

        try {
            return $callback($redis);
        } catch (\Throwable) {
            $this->client = null;
            $this->retryAfter = microtime(true) + 0.1;
            $this->recordFailure($operation);

            return null;
        }
    }

    private function recordFailure(string $operation): void
    {
        $this->failures++;
        if (microtime(true) - $this->lastFailureLogAt < 60.0) {
            return;
        }

        $this->lastFailureLogAt = microtime(true);
        Logger::instance()->warning('Redis cache operation failed', ['operation' => $operation]);
    }

    private function timeout(string $key, float $default): float
    {
        $value = Config::get($key);
        if ($value === null || $value === '') {
            return $default;
        }

        return is_numeric($value) ? max(0.1, min(30.0, (float) $value)) : $default;
    }
}
