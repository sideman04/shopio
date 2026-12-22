<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\PlatformSettingsService;

final class PlatformSettingsController extends Controller
{
    public function __construct(private readonly PlatformSettingsService $settings)
    {
    }

    public function storefront(Request $request): Response
    {
        return $this->success(
            $this->settings->storefront(),
            'Storefront settings retrieved successfully',
            200,
            [],
            $request,
        );
    }
}
