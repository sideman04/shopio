<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Config\Config;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\CatalogService;

final class SeoController extends Controller
{
    private const PRODUCT_PAGE_SIZE = 60;

    public function __construct(private readonly CatalogService $catalog)
    {
    }

    public function sitemap(Request $request): Response
    {
        $type = $request->query('type', 'index');
        $type = \is_string($type) ? $type : 'index';
        $siteUrl = rtrim(Config::get('FRONTEND_URL', 'https://ragize.com') ?? 'https://ragize.com', '/');

        if ($type === 'index') {
            $locations = [$this->sitemapLocation($siteUrl, 'static')];
            if ($this->catalog->sitemapCategoryPaths() !== []) {
                $locations[] = $this->sitemapLocation($siteUrl, 'categories');
            }
            if ($this->catalog->sitemapStoreSlugs() !== []) {
                $locations[] = $this->sitemapLocation($siteUrl, 'stores');
            }
            $productPages = (int) ceil($this->catalog->sitemapProductCount() / self::PRODUCT_PAGE_SIZE);
            for ($page = 1; $page <= $productPages; $page++) {
                $locations[] = $this->sitemapLocation($siteUrl, 'products', $page);
            }

            $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
            $xml .= '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
            foreach ($locations as $location) {
                $xml .= '  <sitemap><loc>' . $this->escapeXml($location) . '</loc></sitemap>' . "\n";
            }
            $xml .= '</sitemapindex>';

            return $this->xmlResponse($xml);
        }

        $paths = match ($type) {
            'static' => [
                '/', '/shop', '/categories', '/become-a-seller', '/about', '/contact', '/faq',
                '/shipping-returns', '/privacy-policy', '/cookie-policy', '/terms',
            ],
            'categories' => array_map(
                static fn (string $path): string => '/categories/' . implode(
                    '/',
                    array_map('rawurlencode', explode('/', $path)),
                ),
                $this->catalog->sitemapCategoryPaths(),
            ),
            'stores' => array_map(
                static fn (string $slug): string => '/store/' . rawurlencode($slug),
                $this->catalog->sitemapStoreSlugs(),
            ),
            'products' => array_map(
                static fn (array $product): string => '/product/' . rawurlencode((string) $product['slug']),
                $this->catalog->sitemapProducts(max(1, (int) $request->query('page', 1))),
            ),
            default => null,
        };

        if ($paths === null) {
            return Response::error('The requested sitemap does not exist.', [], 404);
        }

        $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
        $xml .= '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
        foreach ($paths as $path) {
            $xml .= '  <url><loc>' . $this->escapeXml($siteUrl . $path) . '</loc></url>' . "\n";
        }
        $xml .= '</urlset>';

        return $this->xmlResponse($xml);
    }

    private function sitemapLocation(string $siteUrl, string $type, ?int $page = null): string
    {
        $query = http_build_query(array_filter(['type' => $type, 'page' => $page]));

        return $siteUrl . '/sitemap.xml?' . $query;
    }

    private function escapeXml(string $value): string
    {
        return htmlspecialchars($value, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }

    private function xmlResponse(string $xml): Response
    {
        return new Response(200, $xml, [
            'Content-Type' => 'application/xml; charset=utf-8',
            'Cache-Control' => 'public, max-age=300, stale-while-revalidate=600',
        ]);
    }
}
