<?php

declare(strict_types=1);

namespace Shopio\Support;

final class ShipmentCarrier
{
    public static function resolve(?string $requested, mixed $default): ?string
    {
        $requested = trim((string) $requested);
        if ($requested !== '') {
            return $requested;
        }

        if (!is_string($default)) {
            return null;
        }

        $default = trim($default);

        return $default === '' ? null : $default;
    }
}
