<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;

final class CheckoutSettingsSchemaTest extends TestCase
{
    public function testMigrationAndFreshInstallKeepTaxInclusiveOrderTotalsInSync(): void
    {
        $root = dirname(__DIR__, 5);
        $migration = file_get_contents($root . '/production/database/migrations/0024_admin_checkout_settings.sql');
        $freshInstall = file_get_contents($root . '/production/database/production.sql');

        self::assertIsString($migration);
        self::assertIsString($freshInstall);
        self::assertStringContainsString('tax_inclusive TINYINT(1) NOT NULL DEFAULT 0', $migration);
        self::assertStringContainsString('tax_inclusive TINYINT(1) NOT NULL DEFAULT 0', $freshInstall);
        self::assertStringContainsString(
            'CASE WHEN o.tax_inclusive = 1 THEN 0.00 ELSE COALESCE(a.tax_total,0.00) END',
            $migration,
        );
        self::assertStringContainsString(
            'CASE WHEN o.tax_inclusive = 1 THEN 0.00 ELSE COALESCE(a.tax_total,0.00) END',
            $freshInstall,
        );
    }
}
