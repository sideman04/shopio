<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\NotFoundException;
use Shopio\Http\Request;
use Shopio\Repositories\InventoryRepository;
use Shopio\Repositories\OrderRepository;
use Shopio\Repositories\ShipmentRepository;
use Shopio\Repositories\SettingsRepository;
use Shopio\Services\Mail\MailService;
use Shopio\Support\Presenter;
use Shopio\Support\ShipmentCarrier;

/**
 * Order reads and status transitions.
 *
 * The order status machine is defined here (single source of truth) so that
 * customer, seller and admin pathways all obey the same rules.
 */
final class OrderService
{
    /** Allowed forward transitions for the order-level status. */
    private const TRANSITIONS = [
        'pending' => ['confirmed', 'cancelled'],
        'confirmed' => ['processing', 'shipped', 'partially_shipped', 'cancelled'],
        'processing' => ['shipped', 'partially_shipped', 'cancelled'],
        'partially_shipped' => ['shipped', 'delivered'],
        'shipped' => ['delivered'],
        'delivered' => ['refunded'],
        'cancelled' => [],
        'refunded' => [],
    ];

    private const FULFILLMENT_TRANSITIONS = [
        'unfulfilled' => ['processing', 'shipped', 'cancelled'],
        'processing' => ['shipped', 'cancelled'],
        'shipped' => ['delivered'],
        'delivered' => ['returned'],
        'cancelled' => [],
        'returned' => [],
    ];

    public function __construct(
        private readonly Database $db,
        private readonly OrderRepository $orders,
        private readonly InventoryRepository $inventory,
        private readonly ShipmentRepository $shipments,
        private readonly MailService $mail,
        private readonly AuditService $audit,
        private readonly SettingsRepository $settings,
        private readonly RewardsService $rewards,
        private readonly ReferralRewardsService $referralRewards,
        private readonly NotificationService $notifications,
    ) {
    }

    /**
     * @return array{items:list<array<string,mixed>>,total:int}
     */
    public function listForUser(AuthenticatedUser $auth, array $filters, int $page, int $perPage): array
    {
        $result = $this->orders->paginateForUser($auth->id, $filters, $page, $perPage);

        return [
            'items' => array_map(static fn (array $row): array => Presenter::orderSummary($row), $result['rows']),
            'total' => $result['total'],
        ];
    }

    /**
     * @return array{items:list<array<string,mixed>>,total:int}
     */
    public function listForSeller(AuthenticatedUser $auth, array $filters, int $page, int $perPage): array
    {
        $sellerId = $this->sellerId($auth);
        $result = $this->orders->paginateForSeller($sellerId, $filters, $page, $perPage);

        return [
            'items' => array_map(function (array $row) use ($sellerId): array {
                $summary = Presenter::orderSummary($row);
                $summary['sellerSubtotal'] = (string) ($row['seller_subtotal'] ?? '0.00');
                $summary['sellerItemCount'] = (int) ($row['seller_item_count'] ?? 0);
                $summary['items'] = array_map(
                    [Presenter::class, 'orderItem'],
                    $this->orders->itemsForSeller((int) $row['id'], $sellerId),
                );

                return $summary;
            }, $result['rows']),
            'total' => $result['total'],
        ];
    }

    /**
     * @return array{items:list<array<string,mixed>>,total:int}
     */
    public function listForAdmin(array $filters, int $page, int $perPage): array
    {
        $result = $this->orders->paginateForAdmin($filters, $page, $perPage);

        return [
            'items' => array_map(function (array $row): array {
                $summary = Presenter::orderSummary($row, true);
                $summary['items'] = array_map(
                    [Presenter::class, 'orderItem'],
                    $this->orders->items((int) $row['id']),
                );
                return $summary;
            }, $result['rows']),
            'total' => $result['total'],
        ];
    }

    /**
     * @return array<string,mixed>
     */
    public function detailForUser(AuthenticatedUser $auth, int $orderId): array
    {
        $order = $this->orders->findByIdForUser($orderId, $auth->id);
        if ($order === null) {
            throw new NotFoundException('The requested order does not exist.');
        }

        $presented = $this->present($order);
        $presented['shipments'] = $this->shipments->forOrderAndSeller($orderId, $this->sellerId($auth));

        return $presented;
    }

    /**
     * @return array<string,mixed>
     */
    public function detailForSeller(AuthenticatedUser $auth, int $orderId): array
    {
        $sellerId = $this->sellerId($auth);
        $order = $this->orders->findForSeller($orderId, $sellerId);
        if ($order === null) {
            throw new NotFoundException('The requested order does not exist.');
        }

        $presented = $this->present($order, items: $this->orders->itemsForSeller($orderId, $sellerId));
        $presented['shipments'] = $this->shipments->forOrderAndSeller($orderId, $sellerId);

        return $presented;
    }

    /**
     * @return array<string,mixed>
     */
    public function detailForAdmin(int $orderId): array
    {
        $order = $this->orders->findById($orderId);
        if ($order === null) {
            throw new NotFoundException('The requested order does not exist.');
        }

        $presented = $this->present($order);
        $presented['payments'] = array_map([Presenter::class, 'payment'], $this->paymentsFor($orderId));
        $presented['shipments'] = $this->shipments->forOrder($orderId);

        return $presented;
    }

    /**
     * @param list<array<string,mixed>>|null $items
     * @return array<string,mixed>
     */
    public function present(array $order, ?array $items = null, array $extra = []): array
    {
        $orderId = (int) $order['id'];

        return Presenter::order(
            $order,
            $items ?? $this->orders->items($orderId),
            $this->orders->adjustments($orderId),
            $this->orders->history($orderId),
            $this->orders->totals($orderId),
        ) + $extra;
    }

    public function cancelByCustomer(AuthenticatedUser $auth, int $orderId, ?string $reason, Request $request): array
    {
        $result = $this->db->transaction(function () use ($auth, $orderId, $reason, $request): array {
            $order = $this->orders->lockById($orderId);
            if ($order === null || (int) $order['user_id'] !== $auth->id) {
                throw new NotFoundException('The requested order does not exist.');
            }

            $this->assertTransition((string) $order['status'], 'cancelled');

            $this->releaseHolds($orderId);
            $this->orders->markCancelled($orderId);
            $this->orders->addHistory($orderId, $auth->id, (string) $order['status'], 'cancelled', $reason);
            $this->rewards->reversePurchase($auth->id, $orderId, 'Order cancelled');
            $this->referralRewards->invalidateOrder($orderId, 'Qualifying order was cancelled.');

            $this->audit->record($auth, 'order.cancelled', 'order', $orderId, $request, ['reason' => $reason]);

            return $this->present($this->orders->findById($orderId) ?? $order);
        });
        $this->notifyOrderStatus($orderId, 'cancelled');
        $this->notifyOrderSellers($orderId, 'Order cancelled', 'Order ' . (string) ($result['orderNumber'] ?? $orderId) . ' was cancelled by the customer.');
        $this->notifications->notifyRole(
            'admin',
            'order',
            'Order cancelled',
            'Order ' . (string) ($result['orderNumber'] ?? $orderId) . ' was cancelled by the customer.',
            '/admin/orders/' . $orderId,
            'order-cancelled:' . $orderId . ':admin',
        );
        return $result;
    }

    /**
     * @param array<string,mixed> $data
     */
    public function updateStatusByAdmin(AuthenticatedUser $auth, int $orderId, array $data, Request $request): array
    {
        $result = $this->db->transaction(function () use ($auth, $orderId, $data, $request): array {
            $order = $this->orders->lockById($orderId);
            if ($order === null) {
                throw new NotFoundException('The requested order does not exist.');
            }

            if (isset($data['payment_status'])) {
                $this->orders->setPaymentStatus($orderId, (string) $data['payment_status']);
                $this->audit->record($auth, 'order.payment_status_changed', 'order', $orderId, $request, [
                    'payment_status' => $data['payment_status'],
                ]);
            }

            if (isset($data['status'])) {
                $target = (string) $data['status'];
                $this->assertTransition((string) $order['status'], $target);

                if ($target === 'cancelled') {
                    $this->releaseHolds($orderId);
                }
                if ($target === 'delivered') {
                    $this->orders->markDelivered($orderId);
                } elseif ($target === 'confirmed') {
                    $this->orders->markConfirmed($orderId);
                } elseif ($target === 'cancelled') {
                    $this->orders->markCancelled($orderId);
                    $this->rewards->reversePurchase((int) $order['user_id'], $orderId, 'Order cancelled by administration');
                    $this->referralRewards->invalidateOrder($orderId, 'Qualifying order was cancelled by administration.');
                } else {
                    $this->orders->setStatus($orderId, $target);
                }

                if ($target !== 'cancelled') {
                    $this->referralRewards->qualifyFromOrder((int) $order['user_id'], $orderId);
                }

                $this->orders->addHistory($orderId, $auth->id, (string) $order['status'], $target, $data['note'] ?? null);
                $this->audit->record($auth, 'order.status_changed', 'order', $orderId, $request, ['status' => $target]);

                $emailEnabled = match ($target) {
                    'shipped', 'partially_shipped' => $this->settings->get('emails.shipping_notification', true),
                    'delivered' => $this->settings->get('emails.delivery_confirmation', true),
                    default => true,
                };
                $emailEnabled = $emailEnabled === true || $emailEnabled === 1 || $emailEnabled === 'true';
                if ($emailEnabled && !empty($order['customer_email'])) {
                    try {
                        $this->mail->sendOrderStatusChanged(
                            (string) $order['customer_email'],
                            (string) $order['customer_name'],
                            (string) $order['order_number'],
                            $target,
                        );
                    } catch (\Throwable $e) {
                        \Shopio\Support\Logger::instance()->error('Order status email failed', [
                            'order_id' => $orderId,
                            'order_number' => (string) $order['order_number'],
                            'status' => $target,
                        ]);
                    }
                }
            }

            return $this->present($this->orders->findById($orderId) ?? $order);
        });
        if (isset($data['status'])) {
            $this->notifyOrderStatus($orderId, (string) $data['status']);
        }
        if (($data['payment_status'] ?? null) === 'paid') {
            $this->notifyOrderPaymentConfirmed($orderId);
        }
        return $result;
    }

    /**
     * Seller advances the fulfillment status of one of their items.
     *
     * @param array<string,mixed> $data
     */
    public function updateItemFulfillment(AuthenticatedUser $auth, int $orderId, int $itemId, array $data, Request $request): array
    {
        $sellerId = $this->sellerId($auth);

        $result = $this->db->transaction(function () use ($auth, $orderId, $itemId, $sellerId, $data, $request): array {
            $order = $this->orders->findForSeller($orderId, $sellerId);
            if ($order === null) {
                throw new NotFoundException('The requested order does not exist.');
            }

            $item = $this->orders->itemByIdForSeller($itemId, $sellerId);
            if ($item === null || (int) $item['order_id'] !== $orderId) {
                throw new NotFoundException('The requested order item does not exist.');
            }

            $target = (string) $data['status'];
            $current = (string) $item['fulfillment_status'];
            $allowed = self::FULFILLMENT_TRANSITIONS[$current] ?? [];
            if (!in_array($target, $allowed, true)) {
                throw new ConflictException('This fulfillment transition is not permitted.');
            }

            $this->orders->setItemFulfillmentForSeller($itemId, $sellerId, $target);
            if (in_array($target, ['shipped', 'delivered'], true)) {
                $requestedCarrier = ShipmentCarrier::resolve(
                    isset($data['carrier']) ? (string) $data['carrier'] : null,
                    null,
                );
                $defaultCarrier = ShipmentCarrier::resolve(null, $this->settings->get('carrier'));
                $this->shipments->upsertForOrderItem(
                    $orderId,
                    $itemId,
                    $requestedCarrier,
                    isset($data['tracking_number']) ? (string) $data['tracking_number'] : null,
                    $target,
                    isset($data['shipping_cost']) ? (string) $data['shipping_cost'] : null,
                    isset($data['tracking_url']) ? (string) $data['tracking_url'] : null,
                    $defaultCarrier,
                );
            }
            $this->synchroniseOrderFulfillment($orderId, $target);
            $this->orders->addHistory($orderId, $auth->id, null, (string) $order['status'], 'Item #' . $itemId . ' -> ' . $target);
            $this->audit->record($auth, 'order.item_fulfillment', 'order_item', $itemId, $request, ['status' => $target]);

            $presented = $this->present(
                $this->orders->findById($orderId) ?? $order,
                items: $this->orders->itemsForSeller($orderId, $sellerId),
            );
            $presented['shipments'] = $this->shipments->forOrder($orderId);

            return $presented;
        });
        $this->notifyOrderItemStatus($orderId, $itemId, (string) $data['status']);
        return $result;
    }

    /**
     * Adds an internal note to the order history without changing its status.
     *
     * @param array<string,mixed> $data
     */
    public function addAdminNote(AuthenticatedUser $auth, int $orderId, array $data, Request $request): array
    {
        return $this->db->transaction(function () use ($auth, $orderId, $data, $request): array {
            $order = $this->orders->lockById($orderId);
            if ($order === null) {
                throw new NotFoundException('The requested order does not exist.');
            }

            $note = trim((string) $data['note']);
            $this->orders->addHistory($orderId, $auth->id, null, (string) $order['status'], $note);
            $this->audit->record($auth, 'order.note_added', 'order', $orderId, $request, ['note' => $note]);

            return $this->present($this->orders->findById($orderId) ?? $order);
        });
    }

    /**
     * Administrators may advance or correct any item's fulfilment status.
     *
     * @param array<string,mixed> $data
     */
    public function updateItemFulfillmentByAdmin(
        AuthenticatedUser $auth,
        int $orderId,
        int $itemId,
        array $data,
        Request $request,
    ): array {
        $result = $this->db->transaction(function () use ($auth, $orderId, $itemId, $data, $request): array {
            $order = $this->orders->lockById($orderId);
            if ($order === null) {
                throw new NotFoundException('The requested order does not exist.');
            }

            $item = $this->orders->itemById($itemId);
            if ($item === null || (int) $item['order_id'] !== $orderId) {
                throw new NotFoundException('The requested order item does not exist.');
            }

            $target = (string) $data['status'];
            $this->orders->setItemFulfillment($itemId, $target);
            $this->synchroniseOrderFulfillment($orderId, $target);

            $updated = $this->orders->findById($orderId) ?? $order;
            $this->orders->addHistory(
                $orderId,
                $auth->id,
                (string) $order['status'],
                (string) $updated['status'],
                $data['note'] ?? ('Item #' . $itemId . ' -> ' . $target),
            );
            $this->audit->record($auth, 'order.item_fulfillment_admin', 'order_item', $itemId, $request, [
                'status' => $target,
            ]);

            return $this->present($updated);
        });
        $this->notifyOrderItemStatus($orderId, $itemId, (string) $data['status']);
        return $result;
    }

    public function sellerId(AuthenticatedUser $auth): int
    {
        if ($auth->sellerId === null) {
            throw new NotFoundException('No store is associated with this account.');
        }

        return $auth->sellerId;
    }

    /**
     * Releases every held reservation for an order (used on cancellation).
     */
    public function releaseHolds(int $orderId): void
    {
        foreach ($this->inventory->heldReservationsForOrder($orderId) as $reservation) {
            $this->inventory->release((int) $reservation['variant_id'], (int) $reservation['quantity']);
            $this->inventory->markReservation((int) $reservation['id'], 'released');
        }
    }

    /**
     * Settles every held reservation for an order (used on payment success).
     */
    public function settleHolds(int $orderId, ?int $actorId = null): void
    {
        foreach ($this->inventory->heldReservationsForOrder($orderId) as $reservation) {
            $this->inventory->settleHold((int) $reservation['variant_id'], (int) $reservation['quantity'], $orderId, $actorId);
            $this->inventory->markReservation((int) $reservation['id'], 'consumed');
        }
    }

    public function assertTransition(string $from, string $to): void
    {
        if ($from === $to) {
            return;
        }

        $allowed = self::TRANSITIONS[$from] ?? [];
        if (!in_array($to, $allowed, true)) {
            throw new ConflictException('This order status transition is not permitted.');
        }
    }

    /**
     * @return list<array<string,mixed>>
     */
    private function paymentsFor(int $orderId): array
    {
        $sql = 'SELECT pay.*, o.order_number FROM payments pay
                JOIN orders o ON o.id = pay.order_id
                WHERE pay.order_id = :order_id ORDER BY pay.id ASC';

        return $this->db->select($sql, ['order_id' => $orderId]);
    }

    private function synchroniseOrderFulfillment(int $orderId, string $lastStatus): void
    {
        $counts = $this->db->selectOne(
            "SELECT COUNT(*) AS total,
                    SUM(CASE WHEN fulfillment_status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
                    SUM(CASE WHEN fulfillment_status = 'shipped' THEN 1 ELSE 0 END) AS shipped
             FROM order_items WHERE order_id = :order_id",
            ['order_id' => $orderId],
        );

        $total = (int) ($counts['total'] ?? 0);
        $delivered = (int) ($counts['delivered'] ?? 0);
        $shipped = (int) ($counts['shipped'] ?? 0);

        if ($total > 0 && $delivered === $total) {
            $this->orders->markDelivered($orderId);
        } elseif ($shipped > 0) {
            $this->orders->setFulfillmentStatus($orderId, $shipped === $total ? 'fulfilled' : 'partial');
            $this->orders->setStatus($orderId, $shipped === $total ? 'shipped' : 'partially_shipped');
        } else {
            $this->orders->setFulfillmentStatus($orderId, $lastStatus === 'processing' ? 'partial' : 'unfulfilled');
        }

        $userId = $this->db->scalar('SELECT user_id FROM orders WHERE id=:order_id', ['order_id' => $orderId]);
        if ($userId !== null) {
            $this->referralRewards->qualifyFromOrder((int) $userId, $orderId);
        }
    }

    private function notifyOrderStatus(int $orderId, string $status): void
    {
        $order = $this->orders->findById($orderId);
        if ($order === null) {
            return;
        }
        $labels = [
            'confirmed' => 'Order confirmed',
            'processing' => 'Order processing',
            'shipped' => 'Order shipped',
            'partially_shipped' => 'Order partially shipped',
            'delivered' => 'Order delivered',
            'cancelled' => 'Order cancelled',
        ];
        $title = $labels[$status] ?? 'Order updated';
        $this->notifications->notify(
            (int) $order['user_id'],
            'order',
            $title,
            'Order ' . (string) $order['order_number'] . ' is now ' . str_replace('_', ' ', $status) . '.',
            '/account/orders/' . $orderId,
            ['orderId' => $orderId, 'status' => $status],
            'order-status:' . $orderId . ':' . $status,
        );
    }

    private function notifyOrderPaymentConfirmed(int $orderId): void
    {
        $order = $this->orders->findById($orderId);
        if ($order === null) {
            return;
        }
        $this->notifications->notify(
            (int) $order['user_id'],
            'payment',
            'Payment confirmed',
            'Payment for order ' . (string) $order['order_number'] . ' has been confirmed.',
            '/account/orders/' . $orderId,
            ['orderId' => $orderId],
            'order-payment-confirmed:' . $orderId,
        );
    }

    private function notifyOrderItemStatus(int $orderId, int $itemId, string $status): void
    {
        $order = $this->orders->findById($orderId);
        if ($order === null) {
            return;
        }
        $this->notifications->notify(
            (int) $order['user_id'],
            'order',
            'Order ' . str_replace('_', ' ', $status),
            'An item in order ' . (string) $order['order_number'] . ' is now ' . str_replace('_', ' ', $status) . '.',
            '/account/orders/' . $orderId,
            ['orderId' => $orderId, 'orderItemId' => $itemId, 'status' => $status],
            'order-item-status:' . $itemId . ':' . $status,
        );
    }

    private function notifyOrderSellers(int $orderId, string $title, string $message): void
    {
        $sellerUsers = $this->db->select(
            'SELECT DISTINCT sp.user_id
             FROM order_items oi INNER JOIN seller_profiles sp ON sp.id = oi.seller_id
             WHERE oi.order_id = :order_id ORDER BY sp.user_id ASC',
            ['order_id' => $orderId],
        );
        foreach ($sellerUsers as $sellerUser) {
            $userId = (int) $sellerUser['user_id'];
            $this->notifications->notify(
                $userId,
                'order',
                $title,
                $message,
                '/seller/orders',
                ['orderId' => $orderId],
                'order-cancelled:' . $orderId . ':seller:' . $userId,
            );
        }
    }
}
