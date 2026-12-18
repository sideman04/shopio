<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Exceptions\ConflictException;
use Shopio\Services\PaymentFinalization;

final class PaymentFinalizationTest extends TestCase
{
    public function testSucceededHarakaPayPaymentDoesNotRequireProviderVerificationAgain(): void
    {
        self::assertFalse(PaymentFinalization::requiresProviderVerification([
            'provider' => 'harakapay',
            'status' => 'succeeded',
        ]));
    }

    public function testUnfinalizedHarakaPayPaymentStillRequiresProviderVerification(): void
    {
        self::assertTrue(PaymentFinalization::requiresProviderVerification([
            'provider' => 'harakapay',
            'status' => 'pending',
        ]));
    }

    public function testFailedPaymentTransitionDoesNotMarkOrderPaid(): void
    {
        $orderPaid = false;

        try {
            PaymentFinalization::markSucceeded(
                static fn (int $id, ?string $reference, string $method, array $payload): bool =>
                    $id === 17 && $reference === 'provider-ref' && $method === 'card' && $payload === ['verified' => true]
                    ? false
                    : throw new \LogicException('Unexpected payment transition arguments.'),
                static fn (int $id): array => $id === 17
                    ? ['id' => 17, 'status' => 'pending']
                    : throw new \LogicException('Unexpected payment reload.'),
                static function (int $id) use (&$orderPaid): void {
                    $orderPaid = true;
                },
                17,
                42,
                'provider-ref',
                'card',
                ['verified' => true],
            );
            self::fail('Expected payment finalization to fail.');
        } catch (ConflictException $exception) {
            self::assertSame('Payment could not be finalized.', $exception->getMessage());
        }
        self::assertFalse($orderPaid);
    }

    public function testConcurrentSucceededPaymentDoesNotConfirmOrderTwice(): void
    {
        $orderPaid = false;

        self::assertSame(
            'already_processed',
            PaymentFinalization::markSucceeded(
                static fn (): bool => false,
                static fn (int $id): array => $id === 17
                    ? ['id' => 17, 'status' => 'succeeded']
                    : throw new \LogicException('Unexpected payment reload.'),
                static function (int $id) use (&$orderPaid): void {
                    $orderPaid = true;
                },
                17,
                42,
                'provider-ref',
                'card',
                ['verified' => true],
            ),
        );
        self::assertFalse($orderPaid);
    }

    public function testSuccessfulHarakaPayFinalizationMarksPaymentAndOrderPaid(): void
    {
        $orderPaymentStatus = 'pending';
        $payment = ['id' => 17, 'order_id' => 42, 'provider' => 'harakapay', 'status' => 'pending'];

        self::assertTrue(PaymentFinalization::requiresProviderVerification($payment));

        self::assertSame(
            'processed',
            PaymentFinalization::markSucceeded(
                static fn (int $id, ?string $reference, string $method, array $payload): bool =>
                    $id === 17 && $reference === 'provider-ref' && $method === 'card' && $payload === ['verified' => true],
                static fn (int $id): null => null,
                static function (int $id) use (&$orderPaymentStatus): void {
                    if ($id !== 42) {
                        throw new \LogicException('Unexpected order id.');
                    }
                    $orderPaymentStatus = 'paid';
                },
                17,
                42,
                'provider-ref',
                'card',
                ['verified' => true],
            ),
        );
        self::assertSame('paid', $orderPaymentStatus);
    }

    public function testOtherProvidersCanStillFinalizeWithoutHarakaPayVerification(): void
    {
        $payment = ['id' => 17, 'order_id' => 42, 'provider' => 'sandbox', 'status' => 'pending'];
        $orderPaymentStatus = 'pending';

        self::assertFalse(PaymentFinalization::requiresProviderVerification($payment));
        self::assertSame(
            'processed',
            PaymentFinalization::markSucceeded(
                static fn (int $id, ?string $reference, string $method, array $payload): bool => true,
                static fn (int $id): null => null,
                static function (int $id) use (&$orderPaymentStatus): void {
                    if ($id !== 42) {
                        throw new \LogicException('Unexpected order id.');
                    }
                    $orderPaymentStatus = 'paid';
                },
                17,
                42,
                'provider-ref',
                'card',
                ['verified' => true],
            ),
        );
        self::assertSame('paid', $orderPaymentStatus);
    }
}
