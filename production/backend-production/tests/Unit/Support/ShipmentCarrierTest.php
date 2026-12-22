<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Support;

use PHPUnit\Framework\TestCase;
use Shopio\Support\ShipmentCarrier;

final class ShipmentCarrierTest extends TestCase
{
    public function testRequestCarrierOverridesTheAdminDefault(): void
    {
        self::assertSame('Seller carrier', ShipmentCarrier::resolve(' Seller carrier ', 'Admin carrier'));
    }

    public function testMissingOrBlankRequestUsesTheAdminDefault(): void
    {
        self::assertSame('Admin carrier', ShipmentCarrier::resolve(null, ' Admin carrier '));
        self::assertSame('Admin carrier', ShipmentCarrier::resolve('  ', 'Admin carrier'));
    }

    public function testMissingOrNonStringDefaultResolvesToNull(): void
    {
        self::assertNull(ShipmentCarrier::resolve(null, null));
        self::assertNull(ShipmentCarrier::resolve(null, ['carrier' => 'Admin carrier']));
    }
}
