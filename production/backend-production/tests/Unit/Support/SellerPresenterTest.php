<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Support;

use PHPUnit\Framework\TestCase;
use Shopio\Support\Presenter;

final class SellerPresenterTest extends TestCase
{
    public function testStorefrontStatsArePresentedWithoutOwnerIdentity(): void
    {
        $seller = Presenter::seller([
            'id' => 14,
            'user_id' => 29,
            'store_name' => 'Real Store',
            'store_slug' => 'real-store',
            'store_description' => 'A public store.',
            'logo_url' => '/media/store.png',
            'banner_url' => '/media/banner.png',
            'business_category' => 'Home',
            'contact_phone' => null,
            'region_id' => null,
            'city_id' => null,
            'address' => null,
            'verification_status' => 'approved',
            'commission_rate' => '5.00',
            'status' => 'active',
            'created_at' => '2025-01-01 00:00:00',
            'product_count' => 8,
            'rating' => '4.25',
            'review_count' => 12,
            'follower_count' => 37,
        ]);

        self::assertSame(8, $seller['productCount']);
        self::assertSame(4.25, $seller['rating']);
        self::assertSame(12, $seller['reviewCount']);
        self::assertSame(37, $seller['followerCount']);
        self::assertArrayNotHasKey('userId', $seller);
    }
}
