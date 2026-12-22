<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;

final class ShipmentWorkflowSchemaTest extends TestCase
{
    public function testShipmentItemsAreUniqueAndExposedOnOrderDetails(): void
    {
        $root = dirname(__DIR__, 5);
        $migration = file_get_contents($root . '/production/database/migrations/0025_admin_default_carrier_shipments.sql');
        $repository = file_get_contents($root . '/production/backend-production/app/Repositories/ShipmentRepository.php');
        $service = file_get_contents($root . '/production/backend-production/app/Services/OrderService.php');

        self::assertIsString($migration);
        self::assertIsString($repository);
        self::assertIsString($service);
        self::assertStringContainsString('order_item_id BIGINT UNSIGNED NULL', $migration);
        self::assertStringContainsString('uq_shipments_order_item (order_item_id)', $migration);
        self::assertStringContainsString('ON DUPLICATE KEY UPDATE', $repository);
        self::assertStringContainsString('SELECT id, order_id, order_item_id, carrier', $repository);
        self::assertStringContainsString('$this->settings->get(\'carrier\')', $service);
        self::assertStringContainsString('$presented[\'shipments\'] = $this->shipments->forOrder($orderId);', $service);
    }
}
