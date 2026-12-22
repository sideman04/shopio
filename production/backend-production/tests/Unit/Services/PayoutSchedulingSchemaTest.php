<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;

final class PayoutSchedulingSchemaTest extends TestCase
{
    public function testMigrationAddsAQueuedStateAndIndexedScheduledDate(): void
    {
        $root = dirname(__DIR__, 5);
        $migration = file_get_contents($root . '/production/database/migrations/0026_admin_payout_schedule.sql');

        self::assertIsString($migration);
        self::assertStringContainsString("'scheduled','requested','pending'", $migration);
        self::assertStringContainsString('scheduled_for DATE NULL', $migration);
        self::assertStringContainsString('idx_payout_schedule_release (status, scheduled_for, id)', $migration);
    }

    public function testReleaseQueryIsIdempotentAndOnlyMovesDueScheduledRequestsToPending(): void
    {
        $root = dirname(__DIR__, 5);
        $repository = file_get_contents($root . '/production/backend-production/app/Repositories/PayoutRepository.php');

        self::assertIsString($repository);
        self::assertMatchesRegularExpression(
            "/INSERT INTO seller_payouts\\s+\\(seller_id, payout_reference, amount, currency, payout_method, destination_label, status, requested_at, scheduled_for\\)\\s+VALUES\\s+\\(:seller_id, :reference, :amount, :currency, :method, :destination, \\\\'scheduled\\\\', UTC_TIMESTAMP\\(\\), :scheduled_for\\)/s",
            $repository,
        );
        self::assertMatchesRegularExpression(
            "/UPDATE seller_payouts\\s+SET status = 'pending'\\s+WHERE status = 'scheduled' AND scheduled_for <= :date/s",
            $repository,
        );
    }
}
