<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Support;

use PHPUnit\Framework\TestCase;
use Shopio\Support\Presenter;

final class ProductPresenterTest extends TestCase
{
    public function testProductSummaryIncludesSellerLogoUrl(): void
    {
        $product = Presenter::productSummary([
            'id' => 12,
            'seller_id' => 34,
            'category_id' => null,
            'name' => 'Product',
            'slug' => 'product',
            'condition_type' => 'new',
            'seller_logo_url' => '/media/seller-logo.png',
        ]);

        self::assertSame('/media/seller-logo.png', $product['sellerLogoUrl']);
    }
}
