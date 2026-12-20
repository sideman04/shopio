<?php

declare(strict_types=1);

namespace Shopio\Services;

use JsonException;
use Shopio\Config\Config;
use Shopio\Support\Logger;

final class RedisCacheService
{
    private readonly string $basePrefix;

    private readonly string $metricsPrefix;

    public function __construct(private readonly RedisStoreInterface $store)
    {
        $prefix = trim(Config::get('REDIS_PREFIX', 'ragize:') ?? 'ragize:');
        $this->basePrefix = $prefix . 'cache:';
        $this->metricsPrefix = $prefix . 'cache-metrics:';
    }

    public function get(string $namespace, string $key): mixed
    {
        $encoded = $this->store->getAndTrack(
            $this->key($namespace, $key),
            $this->metricsPrefix . 'hits',
            $this->metricsPrefix . 'misses',
        );
        if ($encoded === null) {
            return null;
        }

        try {
            return json_decode($encoded, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            Logger::instance()->warning('Invalid JSON found in Redis cache');
            $this->store->delete($this->key($namespace, $key));

            return null;
        }
    }

    public function set(string $namespace, string $key, mixed $value): bool
    {
        return $this->setWithTtl($namespace, $key, $value, 300);
    }

    public function setWithTtl(string $namespace, string $key, mixed $value, int $ttlSeconds): bool
    {
        if ($ttlSeconds < 1) {
            throw new \InvalidArgumentException('Cache TTL must be at least one second.');
        }

        try {
            $encoded = json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } catch (JsonException) {
            Logger::instance()->warning('Redis cache value could not be serialized');

            return false;
        }

        return $this->store->set($this->key($namespace, $key), $encoded, $ttlSeconds);
    }

    public function delete(string $namespace, string $key): bool
    {
        return $this->store->delete($this->key($namespace, $key));
    }

    public function exists(string $namespace, string $key): bool
    {
        return $this->store->exists($this->key($namespace, $key));
    }

    public function remember(string $namespace, string $key, int $ttlSeconds, callable $loader): mixed
    {
        $value = $this->get($namespace, $key);
        if ($value !== null) {
            return $value;
        }

        $value = $loader();
        $this->setWithTtl($namespace, $key, $value, $ttlSeconds);

        return $value;
    }

    public function invalidate(string $namespace, string $key): bool
    {
        return $this->delete($namespace, $key);
    }

    public function deleteByPrefix(string $namespacePrefix): int
    {
        $this->assertNamespace($namespacePrefix);

        return $this->store->deleteByPrefix($this->basePrefix . $namespacePrefix . ':');
    }

    public function clearNamespace(string $namespace): int
    {
        return $this->deleteByPrefix($namespace);
    }

    /** @return array{enabled:bool,available:bool,status:string,hits:int,misses:int,hitRatioPercent:float,memoryUsageBytes:?int,operationFailures:int,responseTimeMs:?float} */
    public function monitoringSnapshot(): array
    {
        $health = $this->store->health();
        $hits = max(0, (int) ($this->store->get($this->metricsPrefix . 'hits') ?? 0));
        $misses = max(0, (int) ($this->store->get($this->metricsPrefix . 'misses') ?? 0));
        $total = $hits + $misses;

        return [
            'enabled' => $health['enabled'],
            'available' => $health['available'],
            'status' => $health['status'],
            'hits' => $hits,
            'misses' => $misses,
            'hitRatioPercent' => $total === 0 ? 0.0 : round(($hits / $total) * 100, 1),
            'memoryUsageBytes' => $health['memoryUsageBytes'],
            'operationFailures' => $this->store->failureCount(),
            'responseTimeMs' => $health['responseTimeMs'],
        ];
    }

    private function key(string $namespace, string $key): string
    {
        $this->assertNamespace($namespace);

        return $this->basePrefix . $namespace . ':' . hash('sha256', $key);
    }

    private function assertNamespace(string $namespace): void
    {
        if (preg_match('/^[A-Za-z0-9._-]{1,80}$/', $namespace) !== 1) {
            throw new \InvalidArgumentException('Invalid cache namespace.');
        }
    }
}
