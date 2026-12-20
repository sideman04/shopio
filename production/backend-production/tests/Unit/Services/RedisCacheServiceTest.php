<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Services\RedisCacheService;
use Shopio\Services\RedisConnectionService;
use Shopio\Services\RedisStoreInterface;

final class RedisCacheServiceTest extends TestCase
{
    protected function setUp(): void
    {
        Config::reset();
        Config::set('REDIS_PREFIX', 'test-ragize:');
    }

    protected function tearDown(): void
    {
        Config::reset();
    }

    public function testRememberCachesStructuredDataAndTracksHitsAndMisses(): void
    {
        $store = new FakeRedisStore();
        $cache = new RedisCacheService($store);
        $loads = 0;
        $loader = static function () use (&$loads): array {
            $loads++;

            return ['items' => [['id' => 3, 'price' => '125.00']]];
        };

        self::assertSame(['items' => [['id' => 3, 'price' => '125.00']]], $cache->remember('catalog', 'products:query', 60, $loader));
        self::assertSame(['items' => [['id' => 3, 'price' => '125.00']]], $cache->remember('catalog', 'products:query', 60, $loader));
        self::assertSame(1, $loads);
        self::assertSame(1, $store->counter('test-ragize:cache-metrics:misses'));
        self::assertSame(1, $store->counter('test-ragize:cache-metrics:hits'));
    }

    public function testTtlExpiresAndDeleteAndInvalidateWork(): void
    {
        $store = new FakeRedisStore();
        $cache = new RedisCacheService($store);
        $cache->setWithTtl('catalog', 'product:one', ['id' => 1], 5);

        self::assertTrue($cache->exists('catalog', 'product:one'));
        self::assertSame(['id' => 1], $cache->get('catalog', 'product:one'));

        $store->advanceTime(6);
        self::assertNull($cache->get('catalog', 'product:one'));

        $cache->set('catalog', 'product:two', ['id' => 2]);
        self::assertTrue($cache->invalidate('catalog', 'product:two'));
        self::assertFalse($cache->exists('catalog', 'product:two'));
    }

    public function testPrefixDeletionIsLimitedToTheRequestedNamespace(): void
    {
        $store = new FakeRedisStore();
        $cache = new RedisCacheService($store);
        $cache->set('catalog', 'one', 'public');
        $cache->set('geography', 'one', 'location');

        self::assertSame(1, $cache->clearNamespace('catalog'));
        self::assertFalse($cache->exists('catalog', 'one'));
        self::assertTrue($cache->exists('geography', 'one'));
    }

    public function testUnavailableRedisFallsBackToLoader(): void
    {
        $store = new FakeRedisStore(false);
        $cache = new RedisCacheService($store);
        $loads = 0;
        $result = $cache->remember('catalog', 'products', 30, static function () use (&$loads): array {
            $loads++;

            return ['items' => []];
        });

        self::assertSame(['items' => []], $result);
        self::assertSame(1, $loads);
        self::assertSame('unavailable', $cache->monitoringSnapshot()['status']);
    }

    public function testCacheMetricsCalculateHitRatio(): void
    {
        $store = new FakeRedisStore();
        $cache = new RedisCacheService($store);
        $cache->get('catalog', 'absent');
        $cache->set('catalog', 'present', ['id' => 1]);
        $cache->get('catalog', 'present');

        $snapshot = $cache->monitoringSnapshot();
        self::assertSame(1, $snapshot['hits']);
        self::assertSame(1, $snapshot['misses']);
        self::assertSame(50.0, $snapshot['hitRatioPercent']);
        self::assertTrue($snapshot['available']);
    }

    public function testInvalidSerializedValueIsDeletedAndTreatedAsMiss(): void
    {
        $store = new FakeRedisStore();
        $cache = new RedisCacheService($store);
        $cacheKey = 'test-ragize:cache:catalog:' . hash('sha256', 'corrupt');
        $store->putRaw($cacheKey, '{invalid');

        self::assertNull($cache->get('catalog', 'corrupt'));
        self::assertFalse($store->exists($cacheKey));
    }

    public function testAfterCommitRunsImmediatelyOutsideTransaction(): void
    {
        $database = new Database();
        $called = false;

        $database->afterCommit(static function () use (&$called): void {
            $called = true;
        });

        self::assertTrue($called);
    }

    public function testRedisConnectionCanBeDisabledWithoutExtensionOrCredentials(): void
    {
        Config::set('REDIS_ENABLED', 'false');
        $connection = new RedisConnectionService();

        self::assertNull($connection->get('test-ragize:cache:unused'));
        self::assertSame('disabled', $connection->health()['status']);
        self::assertSame(0, $connection->failureCount());
    }

    public function testUnavailableRedisDoesNotPreventRememberLoaderFromRunning(): void
    {
        Config::set('REDIS_ENABLED', 'true');
        Config::set('REDIS_HOST', '127.0.0.1');
        Config::set('REDIS_PORT', '1');
        Config::set('REDIS_TIMEOUT', '0.1');
        $cache = new RedisCacheService(new RedisConnectionService());

        self::assertSame('database result', $cache->remember(
            'catalog',
            'fallback',
            10,
            static fn (): string => 'database result',
        ));
        self::assertSame('unavailable', $cache->monitoringSnapshot()['status']);
    }
}

final class FakeRedisStore implements RedisStoreInterface
{
    /** @var array<string,array{value:string,expiresAt:int|null}> */
    private array $values = [];

    private int $now = 1000;

    public function __construct(private readonly bool $available = true)
    {
    }

    public function getAndTrack(string $key, string $hitKey, string $missKey): ?string
    {
        $value = $this->get($key);
        $this->increment($value === null ? $missKey : $hitKey);

        return $value;
    }

    public function get(string $key): ?string
    {
        if (!$this->available) {
            return null;
        }

        $entry = $this->values[$key] ?? null;
        if ($entry === null) {
            return null;
        }
        if ($entry['expiresAt'] !== null && $entry['expiresAt'] <= $this->now) {
            unset($this->values[$key]);

            return null;
        }

        return $entry['value'];
    }

    public function set(string $key, string $value, int $ttlSeconds): bool
    {
        if (!$this->available) {
            return false;
        }

        $this->values[$key] = ['value' => $value, 'expiresAt' => $this->now + $ttlSeconds];

        return true;
    }

    public function delete(string $key): bool
    {
        if (!$this->available || !isset($this->values[$key])) {
            return false;
        }

        unset($this->values[$key]);

        return true;
    }

    public function exists(string $key): bool
    {
        return $this->get($key) !== null;
    }

    public function deleteByPrefix(string $keyPrefix): int
    {
        if (!$this->available) {
            return 0;
        }

        $deleted = 0;
        foreach (array_keys($this->values) as $key) {
            if (str_starts_with($key, $keyPrefix)) {
                unset($this->values[$key]);
                $deleted++;
            }
        }

        return $deleted;
    }

    public function increment(string $key): ?int
    {
        if (!$this->available) {
            return null;
        }

        $current = (int) ($this->get($key) ?? 0) + 1;
        $this->values[$key] = ['value' => (string) $current, 'expiresAt' => null];

        return $current;
    }

    public function health(): array
    {
        return [
            'enabled' => true,
            'available' => $this->available,
            'status' => $this->available ? 'healthy' : 'unavailable',
            'responseTimeMs' => $this->available ? 0.1 : null,
            'memoryUsageBytes' => null,
        ];
    }

    public function failureCount(): int
    {
        return 0;
    }

    public function counter(string $key): int
    {
        return (int) ($this->get($key) ?? 0);
    }

    public function putRaw(string $key, string $value): void
    {
        $this->values[$key] = ['value' => $value, 'expiresAt' => null];
    }

    public function advanceTime(int $seconds): void
    {
        $this->now += $seconds;
    }
}
