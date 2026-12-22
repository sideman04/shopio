<?php

declare(strict_types=1);

namespace Shopio\Repositories;

/**
 * Shipments for an order (one order may be split across several shipments).
 */
final class ShipmentRepository extends Repository
{
    public function create(
        int $orderId,
        ?string $carrier,
        ?string $serviceName,
        ?string $trackingNumber,
        string $status,
        string $shippingCost = '0',
        ?string $trackingUrl = null,
    ): int {
        $this->db->execute(
            'INSERT INTO shipments
                (order_id, carrier, service_name, tracking_number, status, shipping_cost, tracking_url,
                 shipped_at)
             VALUES
                (:order_id, :carrier, :service, :tracking, :status, :cost, :url,
                 CASE WHEN :status2 IN (\'shipped\', \'in_transit\', \'delivered\') THEN UTC_TIMESTAMP() ELSE NULL END)',
            [
                'order_id' => $orderId,
                'carrier' => $carrier,
                'service' => $serviceName,
                'tracking' => $trackingNumber,
                'status' => $status,
                'status2' => $status,
                'cost' => $shippingCost,
                'url' => $trackingUrl,
            ],
        );

        return $this->db->lastInsertId();
    }

    public function upsertForOrderItem(
        int $orderId,
        int $orderItemId,
        ?string $carrier,
        ?string $trackingNumber,
        string $status,
        ?string $shippingCost = null,
        ?string $trackingUrl = null,
        ?string $defaultCarrier = null,
    ): int {
        $this->db->execute(
            'INSERT INTO shipments
                (order_id, order_item_id, carrier, tracking_number, status, shipping_cost, tracking_url,
                 shipped_at, delivered_at)
             VALUES
                (:order_id, :order_item_id, COALESCE(:carrier_insert, :default_carrier), :tracking_number, :status_insert,
                 COALESCE(:shipping_cost_insert, 0), :tracking_url,
                 CASE WHEN :shipped_status_insert IN (\'shipped\', \'in_transit\', \'delivered\')
                      THEN UTC_TIMESTAMP() ELSE NULL END,
                 CASE WHEN :delivered_status_insert = \'delivered\' THEN UTC_TIMESTAMP() ELSE NULL END)
             ON DUPLICATE KEY UPDATE
                 id = LAST_INSERT_ID(id),
                 carrier = COALESCE(:carrier_update, carrier),
                 tracking_number = COALESCE(:tracking_number_update, tracking_number),
                 status = :status_update,
                 shipping_cost = COALESCE(:shipping_cost_update, shipping_cost),
                 tracking_url = COALESCE(:tracking_url_update, tracking_url),
                 shipped_at = CASE WHEN :shipped_status_update IN (\'shipped\', \'in_transit\', \'delivered\')
                                   THEN COALESCE(shipped_at, UTC_TIMESTAMP()) ELSE shipped_at END,
                 delivered_at = CASE WHEN :delivered_status_update = \'delivered\'
                                     THEN COALESCE(delivered_at, UTC_TIMESTAMP()) ELSE delivered_at END',
            [
                'order_id' => $orderId,
                'order_item_id' => $orderItemId,
                'carrier_insert' => $carrier,
                'default_carrier' => $defaultCarrier,
                'tracking_number' => $trackingNumber,
                'status_insert' => $status,
                'shipping_cost_insert' => $shippingCost,
                'tracking_url' => $trackingUrl,
                'shipped_status_insert' => $status,
                'delivered_status_insert' => $status,
                'carrier_update' => $carrier,
                'tracking_number_update' => $trackingNumber,
                'status_update' => $status,
                'shipping_cost_update' => $shippingCost,
                'tracking_url_update' => $trackingUrl,
                'shipped_status_update' => $status,
                'delivered_status_update' => $status,
            ],
        );

        return $this->db->lastInsertId();
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function forOrder(int $orderId): array
    {
        return $this->db->select(
            'SELECT id, order_id, order_item_id, carrier, service_name, tracking_number, status, shipping_cost,
                    shipped_at, delivered_at, tracking_url, created_at, updated_at
             FROM shipments WHERE order_id = :order_id ORDER BY id ASC',
            ['order_id' => $orderId],
        );
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function forOrderAndSeller(int $orderId, int $sellerId): array
    {
        return $this->db->select(
            'SELECT sh.id, sh.order_id, sh.order_item_id, sh.carrier, sh.service_name, sh.tracking_number,
                    sh.status, sh.shipping_cost, sh.shipped_at, sh.delivered_at, sh.tracking_url,
                    sh.created_at, sh.updated_at
             FROM shipments sh
             INNER JOIN order_items oi ON oi.id = sh.order_item_id
             WHERE sh.order_id = :order_id AND oi.seller_id = :seller_id
             ORDER BY sh.id ASC',
            ['order_id' => $orderId, 'seller_id' => $sellerId],
        );
    }

    /**
     * @return array<string,mixed>|null
     */
    public function findById(int $id): ?array
    {
        return $this->db->selectOne('SELECT * FROM shipments WHERE id = :id LIMIT 1', ['id' => $id]);
    }

    public function updateStatus(int $id, string $status): void
    {
        $this->db->execute(
            "UPDATE shipments
             SET status = :status,
                 shipped_at = CASE WHEN :status2 IN ('shipped', 'in_transit', 'delivered')
                                   THEN COALESCE(shipped_at, UTC_TIMESTAMP()) ELSE shipped_at END,
                 delivered_at = CASE WHEN :status3 = 'delivered' THEN COALESCE(delivered_at, UTC_TIMESTAMP())
                                     ELSE delivered_at END
             WHERE id = :id",
            ['status' => $status, 'status2' => $status, 'status3' => $status, 'id' => $id],
        );
    }

    /**
     * @return array{total:int,delivered:int,in_transit:int,pending:int}
     */
    public function summaryForSeller(int $sellerId): array
    {
        $row = $this->db->selectOne(
            "SELECT COUNT(*) AS total,
                    SUM(CASE WHEN sh.status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
                    SUM(CASE WHEN sh.status IN ('shipped', 'in_transit') THEN 1 ELSE 0 END) AS in_transit,
                    SUM(CASE WHEN sh.status IN ('pending', 'packed') THEN 1 ELSE 0 END) AS pending
             FROM shipments sh
             WHERE sh.order_id IN (SELECT DISTINCT oi.order_id FROM order_items oi WHERE oi.seller_id = :seller_id)",
            ['seller_id' => $sellerId],
        );

        return [
            'total' => (int) ($row['total'] ?? 0),
            'delivered' => (int) ($row['delivered'] ?? 0),
            'in_transit' => (int) ($row['in_transit'] ?? 0),
            'pending' => (int) ($row['pending'] ?? 0),
        ];
    }
}
