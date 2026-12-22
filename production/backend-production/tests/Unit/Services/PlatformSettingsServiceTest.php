<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Services\PlatformSettingsService;

final class PlatformSettingsServiceTest extends TestCase
{
    public function test_storefront_settings_are_publicly_projected_and_payment_is_gateway_gated(): void
    {
        $settings = PlatformSettingsService::publicSettings([
            'site_name' => 'Market',
            'support_email' => 'help@example.com',
            'support_phone' => '+255 700 123 456',
            'country' => 'KE',
            'timezone' => 'Africa/Nairobi',
            'currency' => 'USD',
            'payment_methods' => ['M-Pesa', 'Card'],
            'free_shipping_threshold' => '25000',
            'flat_shipping_fee' => '3000',
            'vat_rate' => '16',
            'tax_inclusive' => false,
            'maintenance_mode' => true,
            'smtp_password' => 'must-not-leak',
        ], true);

        self::assertSame('Market', $settings['general']['siteName']);
        self::assertSame('TZS', $settings['general']['currency']);
        self::assertSame('KE', $settings['general']['country']);
        self::assertSame(25000.0, $settings['shipping']['freeShippingThreshold']);
        self::assertSame(false, $settings['shipping']['taxInclusive']);
        self::assertSame(['Mobile Money'], $settings['payments']['methods']);
        self::assertSame('harakapay', $settings['payments']['provider']);
        self::assertTrue($settings['maintenanceMode']);
        self::assertArrayNotHasKey('smtp_password', $settings);
    }

    public function test_checkout_payment_is_unavailable_without_a_live_provider_or_enabled_method(): void
    {
        $withoutProvider = PlatformSettingsService::publicSettings(
            ['payment_methods' => ['Mobile Money']],
            false,
        );
        $withoutMethod = PlatformSettingsService::publicSettings(
            ['payment_methods' => ['Card']],
            true,
        );

        self::assertSame([], $withoutProvider['payments']['methods']);
        self::assertNull($withoutProvider['payments']['provider']);
        self::assertSame([], $withoutMethod['payments']['methods']);
        self::assertNull($withoutMethod['payments']['provider']);
    }

    public function test_missing_payment_settings_match_the_admin_default_when_gateway_is_available(): void
    {
        $settings = PlatformSettingsService::publicSettings([], true);

        self::assertSame(['Mobile Money'], $settings['payments']['methods']);
        self::assertSame('harakapay', $settings['payments']['provider']);
    }
}
