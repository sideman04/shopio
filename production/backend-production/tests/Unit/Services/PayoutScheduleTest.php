<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use DateTimeImmutable;
use PHPUnit\Framework\TestCase;
use Shopio\Support\PayoutSchedule;

final class PayoutScheduleTest extends TestCase
{
    public function testWeeklyCadenceUsesNextMondayAndSkipsTodayWhenItIsMonday(): void
    {
        self::assertSame(
            '2026-03-02',
            PayoutSchedule::nextDueDate('weekly', new DateTimeImmutable('2026-03-01 23:59:00+00:00'))->format('Y-m-d'),
        );
        self::assertSame(
            '2026-03-09',
            PayoutSchedule::nextDueDate('weekly', new DateTimeImmutable('2026-03-02 00:00:00+00:00'))->format('Y-m-d'),
        );
    }

    public function testBiweeklyCadenceUsesEveryOtherMondayFromTheEpochAnchor(): void
    {
        self::assertSame(
            '1970-01-05',
            PayoutSchedule::nextDueDate('bi-weekly', new DateTimeImmutable('1970-01-04'))->format('Y-m-d'),
        );
        self::assertSame(
            '1970-01-19',
            PayoutSchedule::nextDueDate('bi-weekly', new DateTimeImmutable('1970-01-06'))->format('Y-m-d'),
        );
    }

    public function testMonthlyCadenceUsesTheFirstDayOfTheNextCalendarMonth(): void
    {
        self::assertSame(
            '2026-03-01',
            PayoutSchedule::nextDueDate('monthly', new DateTimeImmutable('2026-02-28'))->format('Y-m-d'),
        );
        self::assertSame(
            '2026-04-01',
            PayoutSchedule::nextDueDate('monthly', new DateTimeImmutable('2026-03-01'))->format('Y-m-d'),
        );
    }
}
