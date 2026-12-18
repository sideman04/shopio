<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;

final class SecurityMonitoringSchemaTest extends TestCase
{
    public function testMigrationAndFreshInstallSchemaIncludeSecurityMonitoringTables(): void
    {
        $root = dirname(__DIR__, 5);
        $migration = file_get_contents($root . '/production/database/migrations/0020_security_monitoring_center.sql');
        $freshInstall = file_get_contents($root . '/production/database/production.sql');

        self::assertIsString($migration);
        self::assertIsString($freshInstall);
        foreach (['security_events', 'security_endpoint_metrics', 'security_ip_rules', 'security_settings'] as $table) {
            self::assertStringContainsString('CREATE TABLE IF NOT EXISTS ' . $table, $migration);
            self::assertStringContainsString('CREATE TABLE ' . $table, $freshInstall);
        }
        self::assertStringContainsString('UNIQUE KEY uq_security_ip_rule (ip_address)', $migration);
        self::assertStringContainsString("('automatic_blocking_enabled', '0')", $migration);
        self::assertStringContainsString("('automatic_blocking_enabled','0')", $freshInstall);
    }
}
