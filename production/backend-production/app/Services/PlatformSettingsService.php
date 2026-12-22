<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Config\Config;
use Shopio\Repositories\SettingsRepository;

final class PlatformSettingsService
{
    public function __construct(private readonly SettingsRepository $settings)
    {
    }

    /**
     * @return array<string,mixed>
     */
    public function storefront(): array
    {
        $providerAvailable = self::harakaPayAvailable();

        return self::publicSettings($this->settings->all(), $providerAvailable);
    }

    public static function harakaPayAvailable(): bool
    {
        return Config::bool('HARAKAPAY_ENABLED', false)
            && trim((string) (Config::get('HARAKAPAY_API_KEY', '') ?? '')) !== '';
    }

    public static function mobileMoneyEnabled(mixed $configuredMethods): bool
    {
        if (!is_array($configuredMethods)) {
            return false;
        }

        foreach ($configuredMethods as $method) {
            if (is_string($method) && in_array($method, ['Mobile Money', 'M-Pesa', 'Tigo Pesa', 'Airtel Money'], true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param array<string,mixed> $stored
     * @return array<string,mixed>
     */
    public static function publicSettings(array $stored, bool $providerAvailable): array
    {
        $configuredMethods = $stored['payment_methods'] ?? ['Mobile Money'];
        $mobileMoneyEnabled = self::mobileMoneyEnabled($configuredMethods);
        $siteName = self::stringValue($stored, 'site_name', 'RAGIZE');
        $supportEmail = self::stringValue($stored, 'support_email', 'support@ragize.com');
        $supportPhone = self::stringValue($stored, 'support_phone', '+255 700 000 001');
        $timezone = self::stringValue($stored, 'timezone', 'Africa/Dar_es_Salaam');
        $country = strtoupper(self::stringValue($stored, 'country', 'TZ'));

        return [
            'general' => [
                'siteName' => $siteName,
                'supportEmail' => $supportEmail,
                'supportPhone' => $supportPhone,
                'currency' => 'TZS',
                'timezone' => in_array($timezone, \DateTimeZone::listIdentifiers(), true) || $timezone === 'UTC'
                    ? $timezone
                    : 'Africa/Dar_es_Salaam',
                'country' => preg_match('/^[A-Z]{2}$/D', $country) === 1 ? $country : 'TZ',
            ],
            'shipping' => [
                'freeShippingThreshold' => self::numericValue($stored, 'free_shipping_threshold', 150000),
                'flatShippingFee' => self::numericValue($stored, 'flat_shipping_fee', 12000),
                'vatRate' => self::numericValue($stored, 'vat_rate', 18),
                'taxInclusive' => self::booleanValue($stored, 'tax_inclusive', true),
                'carrier' => self::stringValue($stored, 'carrier', 'RAGIZE Express'),
            ],
            'payments' => [
                'provider' => $providerAvailable && $mobileMoneyEnabled ? 'harakapay' : null,
                'methods' => $providerAvailable && $mobileMoneyEnabled ? ['Mobile Money'] : [],
            ],
            'maintenanceMode' => self::booleanValue($stored, 'maintenance_mode', false),
        ];
    }

    /**
     * @param array<string,mixed> $stored
     */
    private static function stringValue(array $stored, string $key, string $default): string
    {
        $value = $stored[$key] ?? null;

        return is_string($value) && trim($value) !== '' ? trim($value) : $default;
    }

    /**
     * @param array<string,mixed> $stored
     */
    private static function numericValue(array $stored, string $key, float $default): float
    {
        $value = $stored[$key] ?? null;

        return is_numeric($value) && is_finite((float) $value) && (float) $value >= 0
            ? (float) $value
            : $default;
    }

    /**
     * @param array<string,mixed> $stored
     */
    private static function booleanValue(array $stored, string $key, bool $default): bool
    {
        $value = $stored[$key] ?? null;

        return is_bool($value) ? $value : $default;
    }
}
