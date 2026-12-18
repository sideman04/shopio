<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Http;

use PHPUnit\Framework\TestCase;
use Shopio\Http\Response;
use Shopio\Kernel;

final class ResponseTimestampTest extends TestCase
{
    public function testDatabaseTimestampsAreSerializedAsExplicitUtcInstants(): void
    {
        $response = Response::success([
            'created_at' => '2026-12-18 15:30:00',
            'placedAt' => '2026-12-18 15:30:00',
            'paid_at' => '2026-12-18 15:30:00',
            'readAt' => '2026-12-18 15:30:00',
            'last_used_at' => '2026-12-18 15:30:00',
            'scheduledAt' => '2026-12-18T18:30:00+03:00',
            'businessDate' => '2026-12-18',
            'invalid_at' => 'not-a-timestamp',
        ]);
        $payload = json_decode($response->body(), true, 512, JSON_THROW_ON_ERROR);

        self::assertSame('2026-12-18T15:30:00Z', $payload['data']['created_at']);
        self::assertSame('2026-12-18T15:30:00Z', $payload['data']['placedAt']);
        self::assertSame('2026-12-18T15:30:00Z', $payload['data']['paid_at']);
        self::assertSame('2026-12-18T15:30:00Z', $payload['data']['readAt']);
        self::assertSame('2026-12-18T15:30:00Z', $payload['data']['last_used_at']);
        self::assertSame('2026-12-18T15:30:00Z', $payload['data']['scheduledAt']);
        self::assertSame('2026-12-18', $payload['data']['businessDate']);
        self::assertSame('not-a-timestamp', $payload['data']['invalid_at']);
    }

    public function testKernelUsesUtcAsThePhpDefaultTimezone(): void
    {
        $previousTimezone = date_default_timezone_get();
        date_default_timezone_set('Africa/Dar_es_Salaam');

        try {
            Kernel::boot(dirname(__DIR__, 3));
            self::assertSame('UTC', date_default_timezone_get());
        } finally {
            restore_error_handler();
            restore_exception_handler();
            date_default_timezone_set($previousTimezone);
        }
    }
}
