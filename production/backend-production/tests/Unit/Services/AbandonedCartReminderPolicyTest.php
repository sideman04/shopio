<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Services\AbandonedCartReminderPolicy;

final class AbandonedCartReminderPolicyTest extends TestCase
{
    public function test_empty_cart_has_no_snapshot(): void
    {
        self::assertNull(AbandonedCartReminderPolicy::snapshotHash([]));
    }

    public function test_snapshot_hash_is_order_independent_and_changes_with_cart_contents(): void
    {
        $first = [
            ['variant_id' => 12, 'quantity' => 1],
            ['variant_id' => 3, 'quantity' => 2],
        ];
        $reordered = array_reverse($first);
        $changed = [
            ['variant_id' => 12, 'quantity' => 1],
            ['variant_id' => 3, 'quantity' => 3],
        ];

        self::assertSame(
            AbandonedCartReminderPolicy::snapshotHash($first),
            AbandonedCartReminderPolicy::snapshotHash($reordered),
        );
        self::assertNotSame(
            AbandonedCartReminderPolicy::snapshotHash($first),
            AbandonedCartReminderPolicy::snapshotHash($changed),
        );
    }

    public function test_event_key_changes_when_activity_generation_changes(): void
    {
        $snapshot = AbandonedCartReminderPolicy::snapshotHash([
            ['variant_id' => 1, 'quantity' => 1],
        ]);
        self::assertNotSame(
            AbandonedCartReminderPolicy::eventKey(7, 4, (string) $snapshot),
            AbandonedCartReminderPolicy::eventKey(7, 5, (string) $snapshot),
        );
    }

    public function test_reminders_require_an_enabled_setting(): void
    {
        self::assertTrue(AbandonedCartReminderPolicy::isEnabled(true));
        self::assertTrue(AbandonedCartReminderPolicy::isEnabled(1));
        self::assertFalse(AbandonedCartReminderPolicy::isEnabled(false));
        self::assertFalse(AbandonedCartReminderPolicy::isEnabled(null));
    }
}
