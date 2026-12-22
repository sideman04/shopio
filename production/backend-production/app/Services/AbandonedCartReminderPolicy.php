<?php

declare(strict_types=1);

namespace Shopio\Services;

final class AbandonedCartReminderPolicy
{
    /**
     * @param list<array{variant_id:int,quantity:int}> $items
     */
    public static function snapshotHash(array $items): ?string
    {
        if ($items === []) {
            return null;
        }

        $snapshot = [];
        foreach ($items as $item) {
            $snapshot[] = [
                'variant_id' => (int) $item['variant_id'],
                'quantity' => (int) $item['quantity'],
            ];
        }
        usort($snapshot, static fn (array $left, array $right): int => $left['variant_id'] <=> $right['variant_id']);

        return hash('sha256', (string) json_encode($snapshot, JSON_UNESCAPED_SLASHES));
    }

    public static function eventKey(int $cartId, int $activityVersion, string $snapshotHash): string
    {
        return "abandoned-cart:{$cartId}:{$activityVersion}:{$snapshotHash}";
    }

    public static function isEnabled(mixed $setting): bool
    {
        return $setting === true || $setting === 1 || $setting === '1' || $setting === 'true';
    }
}
