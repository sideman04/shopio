<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Repositories\AddressRepository;
use Shopio\Repositories\CartRepository;
use Shopio\Repositories\CouponRepository;
use Shopio\Repositories\InventoryRepository;
use Shopio\Repositories\OrderRepository;
use Shopio\Repositories\ProductRepository;
use Shopio\Repositories\SettingsRepository;
use Shopio\Services\Mail\MailService;
use Shopio\Services\EmailNotificationOutboxService;
use Shopio\Support\CheckoutPricing;
use Shopio\Support\Money;
use Shopio\Support\Str;

/**
 * Checkout: turns the authenticated user's cart into an order.
 *
 * Everything that changes state runs in one transaction. Stock is held with the
 * guarded conditional UPDATE in {@see InventoryRepository::hold()} while the
 * variant row is locked, which is what makes concurrent checkouts safe. A
 * per-item `stock_reservations` row records the hold so it can be released or
 * settled later.
 */
final class CheckoutService
{
    public function __construct(
        private readonly Database $db,
        private readonly CartRepository $carts,
        private readonly CartService $cartService,
        private readonly ProductRepository $products,
        private readonly InventoryRepository $inventory,
        private readonly OrderRepository $orders,
        private readonly CouponRepository $coupons,
        private readonly CouponService $couponService,
        private readonly AddressRepository $addresses,
        private readonly OrderService $orderService,
        private readonly PaymentService $payments,
        private readonly AuditService $audit,
        private readonly SettingsRepository $settings,
        private readonly MailService $mail,
        private readonly EmailNotificationOutboxService $emailNotifications,
        private readonly RewardsService $rewards,
        private readonly NotificationService $notifications,
    ) {
    }

    /**
     * @param array<string,mixed> $data
     * @return array{order:array<string,mixed>,payment:array<string,mixed>|null}
     */
    public function checkout(AuthenticatedUser $auth, array $data, Request $request): array
    {
        if (strtolower((string) ($data['payment_provider'] ?? '')) === 'harakapay'
            && (!PlatformSettingsService::harakaPayAvailable()
                || !PlatformSettingsService::mobileMoneyEnabled($this->settings->get('payment_methods', ['Mobile Money'])))) {
            throw new ConflictException('Mobile money payments are not currently available.');
        }

        $cartId = $this->cartService->resolveCartId($auth);
        $items = $this->carts->items($cartId);

        if ($items === []) {
            throw new ValidationException(['cart' => ['Your cart is empty.']]);
        }

        $shipping = $this->resolveShipping($auth, $data);

        $orderId = $this->db->transaction(function () use ($auth, $cartId, $items, $shipping, $data): int {
            $subtotal = '0.00';
            $lines = [];

            foreach ($items as $item) {
                $variantId = (int) $item['variant_id'];
                $quantity = (int) $item['quantity'];

                // Lock the variant (and its inventory row) for the duration of the
                // transaction so availability cannot change under us.
                $variant = $this->products->lockVariantForCheckout($variantId);
                if ($variant === null || (int) $variant['variant_is_active'] !== 1
                    || $variant['product_status'] !== 'active' || $variant['product_deleted_at'] !== null
                    || $variant['seller_status'] !== 'active') {
                    throw new ValidationException(['cart' => ['"' . (string) $item['product_name'] . '" is no longer available.']]);
                }

                if (!$this->inventory->hold($variantId, $quantity)) {
                    throw new ConflictException('"' . (string) $item['product_name'] . '" does not have enough stock.');
                }

                $unitPrice = (string) $variant['price'];
                $subtotal = Money::add($subtotal, Money::mul($unitPrice, $quantity));

                $lines[] = [
                    'variant' => $variant,
                    'quantity' => $quantity,
                    'unit_price' => $unitPrice,
                    'image' => $this->primaryImage((int) $variant['product_id']),
                ];
            }

            $coupon = null;
            $discount = '0.00';
            if (!empty($data['coupon_code'])) {
                $coupon = $this->coupons->findByCode((string) $data['coupon_code']);
                if ($coupon === null) {
                    // Fail closed: a supplied-but-unknown code must be reported,
                    // never silently ignored (which would charge full price).
                    throw new ValidationException(['coupon_code' => ['This coupon code is not valid.']]);
                }

                $locked = $this->coupons->lockById((int) $coupon['id']) ?? $coupon;
                $this->couponService->assertUsable($locked, $subtotal, $auth->id);
                $discount = $this->couponService->discountFor($locked, $subtotal);
                $coupon = $locked;
            }

            $taxable = Money::sub($subtotal, $discount);
            $freeShippingThreshold = Money::format((string) $this->settings->get('free_shipping_threshold', '150000'));
            $flatShippingFee = Money::format((string) $this->settings->get(
                'flat_shipping_fee',
                Config::get('DEFAULT_SHIPPING_FLAT', '12000') ?? '12000',
            ));
            $taxRate = Money::format((string) $this->settings->get('vat_rate', '18'));
            $taxInclusiveSetting = $this->settings->get('tax_inclusive', true);
            $taxInclusive = in_array($taxInclusiveSetting, [true, 1, '1', 'true'], true);
            $shippingFlat = CheckoutPricing::shippingFee($taxable, $freeShippingThreshold, $flatShippingFee);
            $tax = CheckoutPricing::taxAmount($taxable, $taxRate, $taxInclusive);

            $orderId = $this->orders->create([
                'order_number' => $this->orders->generateOrderNumber(),
                'user_id' => $auth->id,
                'customer_email' => $shipping['customer_email'],
                'customer_name' => $shipping['customer_name'],
                'customer_phone' => $shipping['customer_phone'],
                'currency' => 'TZS',
                'tax_inclusive' => $taxInclusive,
                'status' => 'pending',
                'payment_status' => 'unpaid',
                'shipping_address_line' => $shipping['shipping_address_line'],
                'shipping_district' => $shipping['shipping_district'],
                'shipping_city' => $shipping['shipping_city'],
                'shipping_region' => $shipping['shipping_region'],
                'shipping_country_code' => $shipping['shipping_country_code'],
                'shipping_postal_code' => $shipping['shipping_postal_code'],
                'shipping_instructions' => $shipping['shipping_instructions'],
                'customer_note' => $data['customer_note'] ?? null,
            ]);

            $expiresAt = gmdate('Y-m-d H:i:s', time() + Config::int('STOCK_RESERVATION_TTL', 900));

            foreach ($lines as $line) {
                $variant = $line['variant'];
                $orderItemId = $this->orders->createItem([
                    'order_id' => $orderId,
                    'variant_id' => (int) $variant['variant_id'],
                    'seller_id' => (int) $variant['seller_id'],
                    'product_name_snapshot' => (string) $variant['product_name'],
                    'sku_snapshot' => (string) $variant['sku'],
                    'variant_snapshot' => (string) $variant['variant_name'],
                    'image_url_snapshot' => $line['image'],
                    'quantity' => $line['quantity'],
                    'unit_price' => $line['unit_price'],
                    'discount_amount' => '0.00',
                    'seller_commission_rate' => (string) $variant['commission_rate'],
                    'fulfillment_status' => 'unfulfilled',
                ]);

                $this->inventory->createReservation(
                    $orderId,
                    $orderItemId,
                    (int) $variant['variant_id'],
                    $line['quantity'],
                    $expiresAt,
                );
            }

            if (!Money::isZero($discount)) {
                $this->orders->createAdjustment([
                    'order_id' => $orderId,
                    'adjustment_type' => 'discount',
                    'label' => 'Coupon ' . (string) ($coupon['code'] ?? ''),
                    'amount' => $discount,
                ]);
            }

            if (!Money::isZero($shippingFlat)) {
                $this->orders->createAdjustment([
                    'order_id' => $orderId,
                    'adjustment_type' => 'shipping',
                    'label' => 'Shipping',
                    'amount' => $shippingFlat,
                ]);
            }

            if (!Money::isZero($tax)) {
                $this->orders->createAdjustment([
                    'order_id' => $orderId,
                    'adjustment_type' => 'tax',
                    'label' => 'Tax',
                    'amount' => $tax,
                ]);
            }

            if ($coupon !== null && !Money::isZero($discount)) {
                $this->coupons->recordApplied((int) $coupon['id'], $orderId, $auth->id, $discount);
            }

            $this->orders->addHistory($orderId, $auth->id, null, 'pending', 'Order placed');
            $this->carts->markConverted($cartId);
            $this->carts->clear($cartId);

            return $orderId;
        });

        $this->audit->record($auth, 'order.created', 'order', $orderId, $request);

        $rewardPoints = isset($data['reward_points']) ? (float) $data['reward_points'] : 0.0;
        if ($rewardPoints > 0) {
            $grandTotal = (float) ($this->db->scalar('SELECT grand_total FROM v_order_totals WHERE order_id=:order_id', ['order_id' => $orderId]) ?? 0);
            $this->rewards->reserveForOrder($auth->id, $orderId, $rewardPoints, $grandTotal);
        }

        $payment = null;
        if (!empty($data['payment_provider'])) {
            $metadata = (string) $data['payment_provider'] === 'harakapay'
                ? ['phone' => (string) ($shipping['customer_phone'] ?? '')]
                : [];
            $payment = $this->payments->initiate(
                $orderId,
                (string) $data['payment_provider'],
                $data['payment_method'] ?? null,
                $request,
                null,
                $metadata,
            );
        }

        $order = $this->orders->findById($orderId);
        if ($order === null) {
            throw new ConflictException('The order could not be created.');
        }

        $orderNumber = (string) $order['order_number'];
        $this->notifications->notify(
            $auth->id,
            'order',
            'Order placed',
            'Your order ' . $orderNumber . ' was placed successfully.',
            '/account/orders/' . $orderId,
            ['orderId' => $orderId],
            'order-placed:' . $orderId . ':customer:' . $auth->id,
        );
        $sellerUsers = $this->db->select(
            'SELECT DISTINCT sp.user_id
             FROM order_items oi
             INNER JOIN seller_profiles sp ON sp.id = oi.seller_id
             WHERE oi.order_id = :order_id ORDER BY sp.user_id ASC',
            ['order_id' => $orderId],
        );
        foreach ($sellerUsers as $sellerUser) {
            $sellerUserId = (int) $sellerUser['user_id'];
            $this->notifications->notify(
                $sellerUserId,
                'order',
                'New order received',
                'Order ' . $orderNumber . ' includes items from your store.',
                '/seller/orders',
                ['orderId' => $orderId],
                'order-placed:' . $orderId . ':seller:' . $sellerUserId,
            );
        }
        $this->notifications->notifyRole(
            'admin',
            'order',
            'New order placed',
            'Order ' . $orderNumber . ' was placed.',
            '/admin/orders/' . $orderId,
            'order-placed:' . $orderId . ':admin',
        );

        $confirmationEnabled = $this->settings->get('emails.order_confirmation', true);
        $confirmationEnabled = $confirmationEnabled === true || $confirmationEnabled === 1 || $confirmationEnabled === 'true';
        if ($confirmationEnabled && !empty($order['customer_email'])) {
            try {
                $orderNumber = (string) $order['order_number'];
                $text = "Hello " . (string) $order['customer_name'] . ",\n\n"
                    . "Thank you for your RAGIZE order {$orderNumber}.\n"
                    . "Payment status: " . (string) $order['payment_status'] . "\n"
                    . "Grand total: " . (string) $order['grand_total'] . " " . (string) $order['currency'] . "\n\n"
                    . "View your order: " . rtrim(\Shopio\Config\Config::get('FRONTEND_URL', \Shopio\Config\Config::get('APP_URL', 'https://ragize.com') ?? 'https://ragize.com') ?? 'https://ragize.com', '/') . "/account/orders/{$orderId}";
                $html = $this->mail->renderTransactionEmail(
                    'Your order is confirmed',
                    (string) $order['customer_name'],
                    "Thank you for your RAGIZE order {$orderNumber}.",
                    [
                        'Order reference' => $orderNumber,
                        'Payment status' => (string) $order['payment_status'],
                        'Grand total' => (string) $order['grand_total'] . ' ' . (string) $order['currency'],
                    ],
                    'We will notify you as your order moves through the fulfillment process.',
                );
                $this->emailNotifications->enqueue(
                    "order.confirmed:{$orderId}",
                    'order.confirmed',
                    (string) $order['customer_email'],
                    (string) $order['customer_name'],
                    "RAGIZE order {$orderNumber} confirmed",
                    $text,
                    $html,
                    ['order_id' => $orderId, 'order_number' => $orderNumber],
                );
            } catch (\Throwable $e) {
                \Shopio\Support\Logger::instance()->error('Order confirmation email failed', [
                    'order_id' => $orderId,
                    'order_number' => (string) $order['order_number'],
                    'exception' => $e::class,
                    'message' => $e->getMessage(),
                ]);
            }
        }

        return ['order' => $this->orderService->present($order), 'payment' => $payment];
    }

    /**
     * @param array<string,mixed> $data
     * @return array<string,string|null>
     */
    private function resolveShipping(AuthenticatedUser $auth, array $data): array
    {
        if (!empty($data['address_id'])) {
            $address = $this->addresses->findOwned((int) $data['address_id'], $auth->id);
            if ($address === null) {
                throw new ValidationException(['address_id' => ['The selected address does not exist.']]);
            }

            return [
                'customer_name' => (string) $address['recipient_name'],
                'customer_email' => $auth->email(),
                'customer_phone' => (string) $address['phone'],
                'shipping_address_line' => (string) $address['street_address'],
                'shipping_district' => $address['district'] !== null ? (string) $address['district'] : null,
                'shipping_city' => (string) $address['city_name'],
                'shipping_region' => (string) $address['region_name'],
                'shipping_country_code' => (string) ($address['country_code'] ?? 'TZ'),
                'shipping_postal_code' => $address['postal_code'] !== null ? (string) $address['postal_code'] : null,
                'shipping_instructions' => $address['delivery_instructions'] !== null ? (string) $address['delivery_instructions'] : null,
            ];
        }

        $name = trim((string) ($data['customer_name'] ?? $auth->fullName()));
        $email = trim((string) ($data['customer_email'] ?? $auth->email()));
        $phone = Str::normalisePhone($data['customer_phone'] ?? null);

        if ($name === '' || $email === '') {
            throw new ValidationException(['customer_name' => ['A customer name and email are required.']]);
        }

        if ($phone === null) {
            throw new ValidationException(['customer_phone' => ['A contact phone number is required.']]);
        }

        return [
            'customer_name' => $name,
            'customer_email' => $email,
            'customer_phone' => $phone,
            'shipping_address_line' => (string) ($data['shipping_address_line'] ?? ''),
            'shipping_district' => $data['shipping_district'] ?? null,
            'shipping_city' => (string) ($data['shipping_city'] ?? ''),
            'shipping_region' => (string) ($data['shipping_region'] ?? ''),
            'shipping_country_code' => strtoupper((string) ($data['shipping_country_code'] ?? 'TZ')),
            'shipping_postal_code' => $data['shipping_postal_code'] ?? null,
            'shipping_instructions' => $data['shipping_instructions'] ?? null,
        ];
    }

    private function primaryImage(int $productId): ?string
    {
        $images = $this->products->images($productId);

        return $images === [] ? null : (string) $images[0]['image_url'];
    }
}
