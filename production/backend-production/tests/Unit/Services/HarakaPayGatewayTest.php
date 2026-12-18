<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Payments\HarakaPayGateway;

final class HarakaPayGatewayTest extends TestCase
{
    public function testNormalizesSupportedTanzanianPhoneFormats(): void
    {
        $gateway = new HarakaPayGateway();
        $method = new \ReflectionMethod($gateway, 'normalizePhone');

        self::assertSame('0712345678', $method->invoke($gateway, '0712345678'));
        self::assertSame('0712345678', $method->invoke($gateway, '255712345678'));
        self::assertSame('0612345678', $method->invoke($gateway, '0612345678'));
        self::assertNull($method->invoke($gateway, '123456'));
    }

    public function testWebhookPayloadIsNormalizedWithoutClaimingVerification(): void
    {
        $gateway = new HarakaPayGateway();
        $event = $gateway->parseWebhook(json_encode([
            'order_id' => 'HP1706123456789',
            'status' => 'completed',
            'amount' => 10000,
        ], JSON_THROW_ON_ERROR), []);

        self::assertSame('harakapay', $event->provider);
        self::assertSame('HP1706123456789', $event->providerReference);
        self::assertSame('payment.succeeded', $event->type);
        self::assertSame('10000', $event->amount);
    }
}
