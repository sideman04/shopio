<?php

declare(strict_types=1);

namespace Shopio\Support;

final class CheckoutPricing
{
    public static function shippingFee(string $taxableAmount, string $freeShippingThreshold, string $flatFee): string
    {
        if (Money::compare($taxableAmount, $freeShippingThreshold) >= 0) {
            return '0.00';
        }

        return Money::format($flatFee);
    }

    public static function taxAmount(string $taxableAmount, string $rate, bool $taxInclusive): string
    {
        if ($taxInclusive) {
            $rateWithBase = Money::add('100', $rate);

            return Money::div(Money::mul($taxableAmount, $rate), $rateWithBase);
        }

        return Money::percent($taxableAmount, $rate);
    }
}
