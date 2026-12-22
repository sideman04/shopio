<?php

declare(strict_types=1);

namespace Shopio\Support;

use DateTimeImmutable;
use DateTimeZone;
use InvalidArgumentException;

/**
 * Calendar release dates are Mondays (every other Monday for bi-weekly) or
 * the first day of the month, all in UTC.
 */
final class PayoutSchedule
{
    private const BIWEEKLY_ANCHOR = '1970-01-05';

    public static function nextDueDate(string $cadence, DateTimeImmutable $from): DateTimeImmutable
    {
        $utc = new DateTimeZone('UTC');
        $date = $from->setTimezone($utc)->setTime(0, 0);

        if ($cadence === 'monthly') {
            return $date->modify('first day of next month');
        }

        if (!in_array($cadence, ['weekly', 'bi-weekly'], true)) {
            throw new InvalidArgumentException('Unsupported payout schedule.');
        }

        $nextMonday = $date->modify('+' . (8 - (int) $date->format('N')) . ' days');
        if ($cadence === 'weekly') {
            return $nextMonday;
        }

        $anchor = new DateTimeImmutable(self::BIWEEKLY_ANCHOR, $utc);
        $daysFromAnchor = (int) $anchor->diff($nextMonday)->format('%r%a');
        if ($daysFromAnchor % 14 !== 0) {
            $nextMonday = $nextMonday->modify('+7 days');
        }

        return $nextMonday;
    }
}
