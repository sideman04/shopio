<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Http\Request;
use Shopio\Services\SecurityThreatDetector;

final class SecurityThreatDetectorTest extends TestCase
{
    public function testDetectsCommonInjectionIndicatorsWithoutStoringRequestValues(): void
    {
        $request = new Request(
            'POST',
            '/api/v1/products',
            ['content-type' => 'application/json'],
            [],
            [],
            [],
            [],
            '192.0.2.10',
            '{"search":"1 UNION SELECT email FROM users"}',
        );

        $signals = (new SecurityThreatDetector())->detect($request);

        self::assertSame('sql_injection_indicator', $signals[0]['code']);
        self::assertSame('HIGH', $signals[0]['severity']);
        self::assertGreaterThanOrEqual(80, $signals[0]['confidence']);
    }

    public function testDoesNotFlagOrdinarySearchText(): void
    {
        $request = new Request(
            'GET',
            '/api/v1/products',
            [],
            ['q' => 'cotton shirt for men'],
        );

        self::assertSame([], (new SecurityThreatDetector())->detect($request));
    }

    public function testDetectsPathTraversalAndXssAsSeparateIndicators(): void
    {
        $request = new Request(
            'GET',
            '/api/v1/products',
            [],
            ['file' => '../../etc/passwd', 'description' => '<script>alert(1)</script>'],
        );

        $codes = array_column((new SecurityThreatDetector())->detect($request), 'code');

        self::assertContains('path_traversal_indicator', $codes);
        self::assertContains('cross_site_scripting_indicator', $codes);
    }

    public function testDetectsSsrfAndXmlExternalEntityIndicators(): void
    {
        $request = new Request(
            'POST',
            '/api/v1/import',
            ['content-type' => 'application/json'],
            [],
            [],
            [],
            [],
            '192.0.2.10',
            '{"url":"http://169.254.169.254/latest/meta-data","xml":"<!DOCTYPE foo [<!ENTITY x SYSTEM \\"file:///etc/passwd\\">]>"}',
        );

        $codes = array_column((new SecurityThreatDetector())->detect($request), 'code');

        self::assertContains('server_side_request_forgery_indicator', $codes);
        self::assertContains('xml_external_entity_indicator', $codes);
    }

    public function testDoesNotScanVeryLargeBodies(): void
    {
        $request = new Request(
            'POST',
            '/api/v1/import',
            ['content-length' => '70000'],
            [],
            [],
            [],
            [],
            '192.0.2.10',
            '{"payload":"1 UNION SELECT email FROM users"}',
        );

        self::assertSame([], (new SecurityThreatDetector())->detect($request));
    }

    public function testNormalizedRequestSharesAttributesForGlobalMonitoring(): void
    {
        $request = new Request('GET', '/api/v1/products', []);
        $normalized = $request->withPath('/products');
        $normalized->setAttribute('route_template', '/products');

        self::assertSame('/products', $request->attribute('route_template'));
    }
}
