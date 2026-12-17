<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Validators;

use PHPUnit\Framework\TestCase;
use Shopio\Exceptions\ValidationException;
use Shopio\Validators\Validator;

final class ValidatorTest extends TestCase
{
    public function test_request_key_regex_accepts_notification_campaign_uuid(): void
    {
        $validated = Validator::check(
            ['request_key' => '8b91a1d4-cd76-4288-b2fe-1cc9abcdef01'],
            ['request_key' => 'required|string|min:16|max:100|regex:/^[A-Za-z0-9._:-]+$/D'],
        );

        self::assertSame('8b91a1d4-cd76-4288-b2fe-1cc9abcdef01', $validated['request_key']);
    }

    public function test_regex_rule_preserves_alternation_pipes(): void
    {
        $validated = Validator::check(
            ['audience' => 'customers'],
            ['audience' => 'required|string|regex:/^(customers|sellers)$/D'],
        );

        self::assertSame('customers', $validated['audience']);
    }

    public function test_request_key_regex_rejects_unsupported_characters(): void
    {
        try {
            Validator::check(
                ['request_key' => 'invalid key with spaces'],
                ['request_key' => 'required|string|min:16|max:100|regex:/^[A-Za-z0-9._:-]+$/D'],
            );
            self::fail('Expected invalid request key to fail validation.');
        } catch (ValidationException $exception) {
            self::assertSame(
                ['The format is invalid.'],
                $exception->errors()['request_key'],
            );
        }
    }
}
