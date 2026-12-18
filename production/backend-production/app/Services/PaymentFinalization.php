<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Exceptions\ConflictException;

/**
 * Applies the guarded payment and order payment-status transition.
 *
 * The caller must run this inside the payment transaction and lock the payment
 * row before provider verification.
 */
final class PaymentFinalization
{
    /**
     * @param array<string,mixed> $payload
     * @param callable(int,?string,string,array<string,mixed>):bool $markSucceeded
     * @param callable(int):?array<string,mixed> $reloadPaymentForUpdate
     * @param callable(int):void $markOrderPaid
     */
    public static function markSucceeded(
        callable $markSucceeded,
        callable $reloadPaymentForUpdate,
        callable $markOrderPaid,
        int $paymentId,
        int $orderId,
        ?string $providerReference,
        string $paymentMethod,
        array $payload,
    ): string {
        $markedSucceeded = $markSucceeded(
            $paymentId,
            $providerReference,
            $paymentMethod,
            $payload,
        );

        if (!$markedSucceeded) {
            $currentPayment = $reloadPaymentForUpdate($paymentId);
            if ($currentPayment !== null && (string) $currentPayment['status'] === 'succeeded') {
                return 'already_processed';
            }

            throw new ConflictException('Payment could not be finalized.');
        }

        $markOrderPaid($orderId);

        return 'processed';
    }

    /**
     * @param array<string,mixed> $payment
     */
    public static function requiresProviderVerification(array $payment): bool
    {
        return (string) ($payment['status'] ?? '') !== 'succeeded'
            && (string) ($payment['provider'] ?? '') === 'harakapay';
    }
}
