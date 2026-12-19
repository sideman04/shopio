<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Validators\CatalogValidator;

final class BulkProductServiceTest extends TestCase
{
    public function test_shared_product_validator_keeps_sku_optional_for_bulk_products(): void
    {
        $base = [
            'name' => 'Wood chair',
            'category_id' => 1,
            'variants' => [['price' => 15000, 'stock' => 2]],
            'images' => [
                ['image_url' => 'https://example.com/chair-front.jpg'],
                ['image_url' => 'https://example.com/chair-side.jpg'],
            ],
        ];

        $withoutSku = CatalogValidator::productCreate($base);
        $withSku = CatalogValidator::productCreate([
            ...$base,
            'variants' => [['sku' => 'CHAIR-01', 'price' => 15000, 'stock' => 2]],
        ]);

        self::assertArrayNotHasKey('sku', $withoutSku['variants'][0]);
        self::assertSame('CHAIR-01', $withSku['variants'][0]['sku']);
        self::assertCount(2, $withoutSku['images']);
    }

    public function test_shared_product_validator_accepts_variant_attributes(): void
    {
        $product = CatalogValidator::productCreate([
            'name' => 'Cotton shirt',
            'category_id' => 1,
            'variants' => [
                ['variant_name' => 'Small', 'price' => 12000, 'stock' => 3, 'options' => ['Size' => 'Small']],
                ['variant_name' => 'Medium', 'price' => 12000, 'stock' => 4, 'options' => ['Size' => 'Medium']],
            ],
            'images' => [['image_url' => 'https://example.com/shirt.jpg']],
        ]);

        self::assertCount(2, $product['variants']);
        self::assertSame(['Size' => 'Small'], $product['variants'][0]['options']);
    }
}