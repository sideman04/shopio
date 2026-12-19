<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Validators;

use PHPUnit\Framework\TestCase;
use Shopio\Exceptions\ValidationException;
use Shopio\Validators\CatalogValidator;

final class ProductUpdateValidatorTest extends TestCase
{
    public function testProductUpdateAcceptsRetainedAndNewImages(): void
    {
        $validated = CatalogValidator::productUpdate([
            'images' => [
                [
                    'id' => 12,
                    'image_url' => 'https://shop.example/media/images/old.webp',
                    'sort_order' => 0,
                    'is_primary' => true,
                ],
                [
                    'image_url' => 'https://shop.example/media/images/new.webp',
                    'sort_order' => 1,
                    'is_primary' => false,
                ],
            ],
        ]);

        self::assertSame(12, $validated['images'][0]['id']);
        self::assertSame('https://shop.example/media/images/new.webp', $validated['images'][1]['image_url']);
    }

    public function testProductUpdateRejectsEmptyImageCollection(): void
    {
        try {
            CatalogValidator::productUpdate(['images' => []]);
            self::fail('Expected an empty image collection to be rejected.');
        } catch (ValidationException $exception) {
            self::assertArrayHasKey('images', $exception->errors());
        }
    }

    public function testVariantUpdateAllowsSkuToRemainOptional(): void
    {
        self::assertSame(
            ['price' => '25.00'],
            CatalogValidator::variantUpdate(['price' => '25.00']),
        );
    }
}
