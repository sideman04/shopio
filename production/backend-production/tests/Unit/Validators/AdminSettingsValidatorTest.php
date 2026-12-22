<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Validators;

use PHPUnit\Framework\TestCase;
use Shopio\Exceptions\ValidationException;
use Shopio\Validators\AdminValidator;

final class AdminSettingsValidatorTest extends TestCase
{
    public function test_settings_accept_supported_server_values(): void
    {
        $validated = AdminValidator::settings([
            'settings' => [
                'commission_rate' => '10',
                'vat_rate' => '18',
                'tax_inclusive' => true,
                'emails.order_confirmation' => false,
                'emails.reply_to' => 'orders@example.com',
                'payment_methods' => ['Mobile Money'],
            ],
        ]);

        self::assertSame('10', $validated['settings']['commission_rate']);
        self::assertSame(false, $validated['settings']['emails.order_confirmation']);
    }

    public function test_settings_reject_invalid_tax_rate(): void
    {
        try {
            AdminValidator::settings(['settings' => ['vat_rate' => '101']]);
            self::fail('Expected an invalid VAT rate to fail validation.');
        } catch (ValidationException $exception) {
            self::assertArrayHasKey('vat_rate', $exception->errors());
        }
    }

    public function test_settings_reject_invalid_reply_to_address(): void
    {
        try {
            AdminValidator::settings(['settings' => ['emails.reply_to' => 'not-an-email']]);
            self::fail('Expected an invalid reply-to address to fail validation.');
        } catch (ValidationException $exception) {
            self::assertArrayHasKey('emails.reply_to', $exception->errors());
        }
    }

    public function test_settings_reject_unsupported_currency_and_payment_methods(): void
    {
        foreach ([
            ['currency' => 'USD'],
            ['payment_methods' => ['Card']],
        ] as $settings) {
            try {
                AdminValidator::settings(['settings' => $settings]);
                self::fail('Expected unsupported platform settings to fail validation.');
            } catch (ValidationException $exception) {
                self::assertNotEmpty($exception->errors());
            }
        }
    }
}
