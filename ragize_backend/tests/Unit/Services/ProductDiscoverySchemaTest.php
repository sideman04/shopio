<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;

final class ProductDiscoverySchemaTest extends TestCase
{
    public function testMigrationDefinesRequiredDiscoveryTables(): void
    {
        $path = dirname(__DIR__, 4) . '/production/database/migrations/0009_product_discovery.sql';
        $this->assertFileExists($path);
        $sql = file_get_contents($path);
        $this->assertIsString($sql);
        $this->assertStringContainsString('product_behavior_events', $sql);
        $this->assertStringContainsString('customer_category_preferences', $sql);
        $this->assertStringContainsString('recommendation_cache', $sql);
    }
}
