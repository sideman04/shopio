<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Support;

use PHPUnit\Framework\TestCase;
use Shopio\Support\CheckoutPricing;

final class CheckoutPricingTest extends TestCase
{
    public function testFreeShippingThresholdUsesDiscountedSubtotal(): void
    {
        self::assertSame('0.00', CheckoutPricing::shippingFee('1000.00', '1000.00', '12000.00'));
        self::assertSame('12000.00', CheckoutPricing::shippingFee('999.99', '1000.00', '12000.00'));
    }

    public function testTaxInclusivePricesReportTaxWithoutAddingItAgain(): void
    {
        self::assertSame('15.25', CheckoutPricing::taxAmount('100.00', '18.00', true));
    }

    public function testShippingTabValuesFromTheAdminScreenAreApplied(): void
    {
        self::assertSame('0.00', CheckoutPricing::shippingFee('1000.00', '1000.00', '0.00'));
        self::assertSame('9.90', CheckoutPricing::taxAmount('1000.00', '1.00', true));
    }

    public function testTaxExclusivePricesAddTaxAtTheConfiguredRate(): void
    {
        self::assertSame('18.00', CheckoutPricing::taxAmount('100.00', '18.00', false));
    }
}
