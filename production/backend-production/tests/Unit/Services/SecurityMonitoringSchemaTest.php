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
        $performanceMigration = file_get_contents($root . '/production/database/migrations/0022_api_performance_monitoring.sql');
        $freshInstall = file_get_contents($root . '/production/database/production.sql');

        self::assertIsString($migration);
        self::assertIsString($performanceMigration);
        self::assertIsString($freshInstall);
        foreach (['security_events', 'security_endpoint_metrics', 'security_ip_rules', 'security_settings'] as $table) {
            self::assertStringContainsString('CREATE TABLE IF NOT EXISTS ' . $table, $migration);
            self::assertStringContainsString('CREATE TABLE ' . $table, $freshInstall);
        }
        self::assertStringContainsString('UNIQUE KEY uq_security_ip_rule (ip_address)', $migration);
        self::assertStringContainsString("('automatic_blocking_enabled', '0')", $migration);
        self::assertStringContainsString("('automatic_blocking_enabled','0')", $freshInstall);
        foreach ([
            'latency_sample_count',
            'response_time_sum_ms',
            'response_time_max_ms',
            'database_time_sum_ms',
            'database_time_max_ms',
            'slow_request_count',
            'latency_le_5ms',
            'latency_le_10ms',
            'latency_le_25ms',
            'latency_le_50ms',
            'latency_le_100ms',
            'latency_le_250ms',
            'latency_le_500ms',
            'latency_le_1000ms',
            'latency_le_2500ms',
            'latency_le_5000ms',
            'latency_le_10000ms',
            'latency_le_30000ms',
            'latency_le_60000ms',
            'latency_gt_60000ms',
        ] as $column) {
            self::assertStringContainsString('ADD COLUMN ' . $column, $performanceMigration);
            self::assertStringContainsString($column, $freshInstall);
        }
    }
}
