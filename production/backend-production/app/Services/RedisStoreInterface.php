<?php

declare(strict_types=1);

namespace Shopio\Services;

interface RedisStoreInterface
{
    public function getAndTrack(string $key, string $hitKey, string $missKey): ?string;

    public function get(string $key): ?string;

    public function set(string $key, string $value, int $ttlSeconds): bool;

    public function delete(string $key): bool;

    public function exists(string $key): bool;

    public function deleteByPrefix(string $keyPrefix): int;

    public function increment(string $key): ?int;

    /** @return array{enabled:bool,available:bool,status:string,responseTimeMs:?float,memoryUsageBytes:?int} */
    public function health(): array;

    public function failureCount(): int;
}
