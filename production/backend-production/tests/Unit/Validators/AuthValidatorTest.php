<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Validators;

use PHPUnit\Framework\TestCase;
use Shopio\Exceptions\ValidationException;
use Shopio\Validators\AuthValidator;

final class AuthValidatorTest extends TestCase
{
    public function test_registration_accepts_generated_referral_code(): void
    {
        $validated = AuthValidator::register([
            'full_name' => 'Referral Customer',
            'email' => 'customer@example.com',
            'password' => 'ShopioPass123!',
            'password_confirmation' => 'ShopioPass123!',
            'accept_terms' => 1,
            'referral_code' => 'RZABC123XYZ9',
        ]);

        self::assertSame('RZABC123XYZ9', $validated['referral_code']);
    }

    public function test_registration_rejects_malformed_referral_code(): void
    {
        try {
            AuthValidator::register([
                'full_name' => 'Referral Customer',
                'email' => 'customer@example.com',
                'password' => 'ShopioPass123!',
                'password_confirmation' => 'ShopioPass123!',
                'accept_terms' => 1,
                'referral_code' => 'RZ-code!',
            ]);
            self::fail('Expected malformed referral code to fail validation.');
        } catch (ValidationException $exception) {
            self::assertSame(
                ['Must be a valid referral code.'],
                $exception->errors()['referral_code'],
            );
        }
    }
}
