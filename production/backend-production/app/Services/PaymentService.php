<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\NotFoundException;
use Shopio\Exceptions\PaymentException;
use Shopio\Http\Request;
use Shopio\Payments\GatewayRegistry;
use Shopio\Payments\PaymentIntent;
use Shopio\Payments\WebhookEvent;
use Shopio\Repositories\OrderRepository;
use Shopio\Repositories\PaymentRepository;
use Shopio\Repositories\SettingsRepository;
use Shopio\Repositories\WebhookEventRepository;
use Shopio\Support\Logger;
use Shopio\Support\Money;
use Shopio\Support\Presenter;
use Shopio\Services\EmailNotificationOutboxService;
use Shopio\Services\Mail\MailService;

/**
 * Payment lifecycle and provider webhooks.
 *
 * The only trusted signal that money changed hands is a signature-verified
 * provider webhook (or an explicit capture against the provider). A client can
 * request a payment, but cannot declare one successful.
 */
final class PaymentService
{
    public function __construct(
        private readonly Database $db,
        private readonly PaymentRepository $payments,
        private readonly OrderRepository $orders,
        private readonly GatewayRegistry $gateways,
        private readonly WebhookEventRepository $webhooks,
        private readonly OrderService $orderService,
        private readonly NotificationService $notifications,
        private readonly AuditService $audit,
        private readonly RewardsService $rewards,
        private readonly ReferralRewardsService $referralRewards,
        private readonly EmailNotificationOutboxService $emailNotifications,
        private readonly MailService $mail,
        private readonly SettingsRepository $settings,
    ) {
    }

    /**
     * @return array<string,mixed>
     */
    public function initiate(int $orderId, string $provider, ?string $paymentMethod, Request $request, ?string $idempotencyKey = null, array $metadata = []): array
    {
        if (strtolower($provider) === 'harakapay'
            && (!PlatformSettingsService::harakaPayAvailable()
                || !PlatformSettingsService::mobileMoneyEnabled($this->settings->get('payment_methods', ['Mobile Money'])))) {
            throw new ConflictException('Mobile money payments are not currently available.');
        }

        $order = $this->orders->findById($orderId);
        if ($order === null) {
            throw new NotFoundException('The requested order does not exist.');
        }

        if ($order['payment_status'] === 'paid') {
            throw new ConflictException('This order has already been paid.');
        }

        $totals = $this->orders->totals($orderId);
        $amount = (string) ($totals['grand_total'] ?? '0.00');
        if (Money::compare($amount, '0') <= 0) {
            throw new PaymentException('The order total is not payable.');
        }

        if ($idempotencyKey !== null) {
            $existing = $this->payments->findByIdempotencyKey($idempotencyKey);
            if ($existing !== null) {
                return Presenter::payment($existing);
            }
        }

        $latest = $this->payments->latestForOrder($orderId);
        if ($latest !== null
            && strtolower((string) $latest['provider']) === strtolower($provider)
            && in_array((string) $latest['status'], ['initiated', 'pending'], true)) {
            return Presenter::payment($latest);
        }

        $gateway = $this->gateways->resolve($provider);

        $result = $gateway->createIntent(new PaymentIntent(
            orderId: $orderId,
            orderNumber: (string) $order['order_number'],
            amount: $amount,
            currency: (string) $order['currency'],
            idempotencyKey: $idempotencyKey,
            paymentMethod: $paymentMethod,
            customerEmail: (string) $order['customer_email'],
            metadata: $metadata,
        ));

        $paymentId = $this->payments->create(
            $orderId,
            $gateway->name(),
            $amount,
            (string) $order['currency'],
            $result->pending() ? 'pending' : ($result->succeeded() ? 'succeeded' : 'failed'),
            $idempotencyKey,
            $result->providerReference,
            $result->paymentMethod,
            $result->raw,
        );

        if ($gateway->name() === 'harakapay') {
            $this->payments->setProviderOrder($paymentId, $result->providerReference, $result->raw);
            $this->payments->recordEvent(
                $paymentId,
                'collection_requested',
                'server',
                $result->pending() ? 'pending' : ($result->succeeded() ? 'completed' : 'failed'),
                $amount,
                (string) $order['currency'],
                $result->providerReference,
                ['provider_response' => 'normalized'],
            );
        }

        $this->orders->setPaymentStatus(
            $orderId,
            $result->succeeded() ? 'paid' : ($result->status === 'failed' ? 'failed' : 'pending'),
        );
        $this->audit->record(null, 'payment.initiated', 'payment', $paymentId, $request, ['provider' => $gateway->name()]);

        $payment = $this->payments->findById($paymentId) ?? [];

        return Presenter::payment($payment + [
            'client_secret' => $result->clientSecret,
            'redirect_url' => $result->redirectUrl,
        ]);
    }

    /** @return array<string,mixed> */
    public function statusForCustomer(int $paymentId, \Shopio\Auth\AuthenticatedUser $auth, Request $request): array
    {
        $payment = $this->payments->findForCustomer($paymentId, $auth->id);
        if ($payment === null) {
            throw new NotFoundException('The requested payment does not exist.');
        }

        if (in_array((string) $payment['status'], ['initiated', 'pending'], true)
            && (string) $payment['provider'] === 'harakapay'
            && !empty($payment['provider_reference'])) {
            $gateway = $this->gateways->resolve('harakapay');
            $result = $gateway->capture(
                (string) $payment['provider_reference'],
                (string) $payment['amount'],
                (string) $payment['currency'],
            );
            $this->payments->markVerified((int) $payment['id'], $result->raw['status'] ?? $result->status, $result->raw);

            if ($result->succeeded()) {
                $event = new WebhookEvent(
                    provider: 'harakapay',
                    eventId: 'status:' . (string) $payment['provider_reference'],
                    type: 'payment.succeeded',
                    payload: $result->raw,
                    providerReference: (string) $payment['provider_reference'],
                    amount: (string) $payment['amount'],
                );
                $this->onPaymentSucceeded($event, $request);
            } elseif ($result->failureCode !== null && in_array($result->failureCode, ['failed', 'declined', 'cancelled', 'canceled', 'expired', 'amount_mismatch', 'reference_mismatch'], true)) {
                $this->payments->markFailed((int) $payment['id'], $result->failureCode, $result->failureMessage, $result->raw);
                $this->orders->setPaymentStatus((int) $payment['order_id'], 'failed');
            }

            $payment = $this->payments->findById((int) $payment['id']) ?? $payment;
        }

        return Presenter::payment($payment);
    }

    /**
     * Verifies and records a provider webhook, then applies it.
     *
     * @param array<string,string> $headers
     * @return array<string,mixed>
     */
    public function handleWebhook(string $provider, string $rawBody, array $headers, Request $request): array
    {
        $gateway = $this->gateways->resolve($provider);

        // Throws (400) when the signature or timestamp is invalid.
        $event = $gateway->parseWebhook($rawBody, $headers);

        $unsignedHarakaPay = $gateway->name() === 'harakapay';
        $record = $this->webhooks->record($gateway->name(), $event->eventId, $event->type, $rawBody, !$unsignedHarakaPay);
        if ($record['duplicate']) {
            return ['status' => 'duplicate', 'event_id' => $event->eventId];
        }

        $recordId = (int) $record['id'];

        try {
            $status = $this->apply($event, $request);
            $this->webhooks->markProcessed($recordId, $status);
        } catch (\Throwable $e) {
            $this->webhooks->markProcessed($recordId, 'failed', $e->getMessage());
            Logger::instance()->error('webhook_processing_failed', [
                'provider' => $gateway->name(),
                'event_id' => $event->eventId,
                'type' => $event->type,
            ]);
            throw $e;
        }

        return ['status' => $status, 'event_id' => $event->eventId];
    }

    /**
     * @return string The terminal processing status.
     */
    private function apply(WebhookEvent $event, Request $request): string
    {
        return match ($event->type) {
            'payment.succeeded' => $this->onPaymentSucceeded($event, $request),
            'payment.failed' => $this->onPaymentFailed($event, $request),
            'refund.succeeded' => $this->onRefundSucceeded($event),
            'refund.failed' => $this->onRefundFailed($event),
            default => 'ignored',
        };
    }

    private function onPaymentSucceeded(WebhookEvent $event, Request $request): string
    {
        return $this->db->transaction(function () use ($event, $request): string {
            $resolvedPayment = $this->resolvePayment($event);
            if ($resolvedPayment === null) {
                throw new NotFoundException('Unknown payment reference.');
            }

            $payment = $this->payments->lockById((int) $resolvedPayment['id']);
            if ($payment === null) {
                throw new NotFoundException('Unknown payment reference.');
            }

            if ((string) $payment['status'] === 'succeeded') {
                return 'already_processed';
            }

            if (PaymentFinalization::requiresProviderVerification($payment)) {
                $gateway = $this->gateways->resolve('harakapay');
                $result = $gateway->capture(
                    (string) ($payment['provider_reference'] ?? $event->providerReference),
                    (string) $payment['amount'],
                    (string) $payment['currency'],
                );
                $this->payments->markVerified((int) $payment['id'], $result->raw['status'] ?? $result->status, $result->raw);
                if (!$result->succeeded()) {
                    if ($result->status === 'failed') {
                        $this->payments->markFailed((int) $payment['id'], $result->failureCode, $result->failureMessage, $result->raw);
                        $this->orders->setPaymentStatus((int) $payment['order_id'], 'failed');
                        return 'processed';
                    }
                    return 'pending_verification';
                }
            }

            $orderId = (int) $payment['order_id'];
            $order = $this->orders->lockById($orderId);
            if ($order === null) {
                throw new NotFoundException('Unknown order for payment.');
            }

            $finalizationStatus = PaymentFinalization::markSucceeded(
                fn (int $paymentId, ?string $reference, string $method, array $payload): bool =>
                    $this->payments->markSucceeded($paymentId, $reference, $method, $payload),
                fn (int $paymentId): ?array => $this->payments->lockById($paymentId),
                function (int $orderId): void {
                    $this->orders->setPaymentStatus($orderId, 'paid');
                },
                (int) $payment['id'],
                $orderId,
                $event->providerReference ?? ($payment['provider_reference'] !== null ? (string) $payment['provider_reference'] : null),
                (string) ($payment['payment_method'] ?? 'unknown'),
                $event->payload,
            );
            if ($finalizationStatus === 'already_processed') {
                return $finalizationStatus;
            }

            if ($order['status'] === 'pending') {
                $this->orders->markConfirmed($orderId);
                $this->orders->addHistory($orderId, null, 'pending', 'confirmed', 'Payment received');
            }

            // Convert the stock hold into a real sale.
            $this->orderService->settleHolds($orderId);

            $eligibleTotal = (float) ($this->db->scalar('SELECT grand_total FROM v_order_totals WHERE order_id=:order_id', ['order_id' => $orderId]) ?? 0);
            $award = $this->rewards->awardPurchase((int) $order['user_id'], $orderId, $eligibleTotal);
            $this->referralRewards->qualifyFromOrder((int) $order['user_id'], $orderId);
            if ((float) $award['points'] > 0) {
                $this->notifications->notify(
                    (int) $order['user_id'],
                    'rewards',
                    'RAGIZE rewards earned',
                    $award['points'] . ' reward points were added to your wallet.',
                    '/account/rewards',
                    null,
                    'purchase-rewards-earned:' . $orderId,
                );
            }

            $this->notifications->notify(
                (int) $order['user_id'],
                'payment',
                'Payment confirmed',
                'Payment for order ' . $order['order_number'] . ' has been confirmed.',
                '/account/orders/' . $orderId,
                ['orderId' => $orderId],
                'order-payment-confirmed:' . $orderId,
            );
            $sellerUsers = $this->db->select(
                'SELECT DISTINCT sp.user_id
                 FROM order_items oi INNER JOIN seller_profiles sp ON sp.id = oi.seller_id
                 WHERE oi.order_id = :order_id ORDER BY sp.user_id ASC',
                ['order_id' => $orderId],
            );
            foreach ($sellerUsers as $sellerUser) {
                $sellerUserId = (int) $sellerUser['user_id'];
                $this->notifications->notify(
                    $sellerUserId,
                    'payment',
                    'Payment confirmed',
                    'Payment for order ' . (string) $order['order_number'] . ' has been confirmed.',
                    '/seller/orders',
                    ['orderId' => $orderId],
                    'order-payment-confirmed:' . $orderId . ':seller:' . $sellerUserId,
                );
            }
            $this->notifications->notifyRole(
                'admin',
                'payment',
                'Order payment confirmed',
                'Payment for order ' . (string) $order['order_number'] . ' has been confirmed.',
                '/admin/orders/' . $orderId,
                'order-payment-confirmed:' . $orderId . ':admin',
            );

            $paidAmount = (string) ($payment['amount'] ?? $this->orders->totals($orderId)['grand_total'] ?? '0.00');
            $currency = (string) ($payment['currency'] ?? $order['currency']);
            $text = "Hello " . (string) $order['customer_name'] . ",\n\n"
                . "Your payment for RAGIZE order " . (string) $order['order_number'] . " was successful.\n"
                . "Reference: " . (string) ($event->providerReference ?? $payment['provider_reference'] ?? '-') . "\n"
                . "Amount paid: {$paidAmount} {$currency}\n"
                . "Payment method: " . (string) ($payment['payment_method'] ?? 'Available in your payment history') . "\n\n"
                . "View your payment and order details in your RAGIZE account.";
            $html = $this->mail->renderTransactionEmail(
                'RAGIZE payment confirmed',
                (string) $order['customer_name'],
                'Your payment was successful.',
                [
                    'Order reference' => (string) $order['order_number'],
                    'Payment reference' => (string) ($event->providerReference ?? $payment['provider_reference'] ?? '-'),
                    'Amount paid' => "{$paidAmount} {$currency}",
                    'Payment method' => (string) ($payment['payment_method'] ?? 'Unknown'),
                ],
                'View your payment and order details in your RAGIZE account.',
            );
            $this->emailNotifications->enqueue(
                "payment.succeeded:{$payment['id']}",
                'payment.confirmed',
                (string) $order['customer_email'],
                (string) $order['customer_name'],
                'RAGIZE payment confirmed',
                $text,
                $html,
                ['order_id' => $orderId, 'payment_id' => (int) $payment['id']],
            );

            $this->audit->record(null, 'payment.succeeded', 'payment', (int) $payment['id'], $request, ['order_id' => $orderId]);

            return 'processed';
        });
    }

    private function onPaymentFailed(WebhookEvent $event, Request $request): string
    {
        $payment = $this->resolvePayment($event);
        if ($payment === null) {
            throw new NotFoundException('Unknown payment reference.');
        }

        if ((string) $payment['provider'] === 'harakapay') {
            $gateway = $this->gateways->resolve('harakapay');
            $result = $gateway->capture(
                (string) ($payment['provider_reference'] ?? $event->providerReference),
                (string) $payment['amount'],
                (string) $payment['currency'],
            );
            $this->payments->markVerified((int) $payment['id'], $result->raw['status'] ?? $result->status, $result->raw);
            if ($result->pending()) {
                return 'pending_verification';
            }
            if ($result->succeeded()) {
                return $this->onPaymentSucceeded($event, $request);
            }
        }

        $this->payments->markFailed(
            (int) $payment['id'],
            isset($event->payload['data']['failure_code']) ? (string) $event->payload['data']['failure_code'] : 'provider_failed',
            isset($event->payload['data']['failure_message']) ? (string) $event->payload['data']['failure_message'] : 'Payment failed.',
            $event->payload,
        );
        $this->orders->setPaymentStatus((int) $payment['order_id'], 'failed');

        return 'processed';
    }

    private function onRefundSucceeded(WebhookEvent $event): string
    {
        $refund = $this->db->selectOne(
            'SELECT r.id, r.order_id, r.amount, o.user_id FROM refunds r JOIN orders o ON o.id=r.order_id WHERE r.provider_reference = :ref LIMIT 1',
            ['ref' => $event->providerReference],
        );

        if ($refund === null) {
            throw new NotFoundException('Unknown refund reference.');
        }

        $this->rewards->reversePurchase((int) $refund['user_id'], (int) $refund['order_id'], 'Refund completed');
        $this->referralRewards->invalidateOrder((int) $refund['order_id'], 'Qualifying order was refunded.');
        $this->db->execute(
            "UPDATE refunds SET status = 'succeeded', processed_at = UTC_TIMESTAMP() WHERE id = :id",
            ['id' => (int) $refund['id']],
        );

        return 'processed';
    }

    private function onRefundFailed(WebhookEvent $event): string
    {
        $refund = $this->db->selectOne(
            'SELECT id, order_id FROM refunds WHERE provider_reference = :ref LIMIT 1',
            ['ref' => $event->providerReference],
        );

        if ($refund === null) {
            throw new NotFoundException('Unknown refund reference.');
        }

        $this->db->execute("UPDATE refunds SET status = 'failed', processed_at = UTC_TIMESTAMP() WHERE id = :id", ['id' => (int) $refund['id']]);
        $this->referralRewards->reevaluateAfterRefund((int) $refund['order_id']);

        return 'processed';
    }

    /**
     * @return array<string,mixed>|null
     */
    private function resolvePayment(WebhookEvent $event): ?array
    {
        if ($event->providerReference !== null) {
            return $this->payments->findByProviderReference($event->provider, $event->providerReference);
        }

        if ($event->orderNumber !== null) {
            $order = $this->orders->findByNumber($event->orderNumber);

            return $order === null ? null : $this->payments->latestForOrder((int) $order['id']);
        }

        return null;
    }
}
