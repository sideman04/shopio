<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Services\DocumentService;

final class DocumentServiceTest extends TestCase
{
    public function test_customer_invoice_uses_ragize_branding_and_complete_tzs_totals(): void
    {
        $html = (new DocumentService())->invoiceHtml($this->order(), 'RAG-INV-2026-000042', 'customer');

        self::assertStringNotContainsString('PAYMENT RECEIPT', $html);
        self::assertStringContainsString('INVOICE', $html);
        self::assertStringContainsString('data:image/png;base64,', $html);
        self::assertStringContainsString('TZS 20,000.00', $html);
        self::assertStringContainsString('TZS 1,000.00', $html);
        self::assertStringContainsString('TZS 2,500.00', $html);
        self::assertStringContainsString('TZS 21,500.00', $html);
        self::assertStringContainsString('counter(page)', $html);
    }

    public function test_seller_invoice_only_uses_passed_seller_items_and_shows_commission(): void
    {
        $order = $this->order();
        $order['items'] = [$order['items'][0]];
        $order['items'][0]['unitPrice'] = '10.00';
        $order['items'][0]['discountAmount'] = '5.00';
        $order['grandTotal'] = '999999.00';
        $order['sellerInfo'] = [
            'id' => 17,
            'store_name' => 'Seller One',
            'contact_phone' => '+255 700 000 000',
            'email' => 'seller@example.test',
        ];
        $order['payouts'] = [[
            'payout_reference' => 'PAY-TEST-1',
            'amount' => '13.50',
            'status' => 'paid',
            'processed_at' => '2026-12-01 10:00:00',
        ]];

        $html = (new DocumentService())->invoiceHtml($order, 'RAG-SINV-2026-000042-17', 'seller');

        self::assertStringContainsString('SELLER INVOICE', $html);
        self::assertStringContainsString('Seller One', $html);
        self::assertStringContainsString('TZS 1.50', $html);
        self::assertStringContainsString('TZS 13.50', $html);
        self::assertStringContainsString('PAY-TEST-1', $html);
        self::assertStringNotContainsString('Second product', $html);
        self::assertStringNotContainsString('TZS 999,999.00', $html);
        self::assertStringNotContainsString('buyer@example.test', $html);
    }

    public function test_receipt_and_packing_slip_render_valid_pdf_documents(): void
    {
        $this->requireGd();
        $service = new DocumentService();
        $order = $this->order();
        $payment = [
            'id' => 91,
            'amount' => '21500.00',
            'payment_method' => 'mobile_money',
            'provider' => 'sandbox',
            'paid_at' => '2026-12-01 10:00:00',
        ];
        $receipt = $service->receiptPdf($order, $payment, '21500.00');
        $packingSlip = $service->packingSlipPdf($order, $order['items'], 'customer');

        self::assertStringStartsWith('%PDF-', $receipt);
        self::assertStringStartsWith('%PDF-', $packingSlip);
    }

    public function test_long_orders_render_multiple_pdf_pages(): void
    {
        $this->requireGd();
        $order = $this->order();
        $order['items'] = array_fill(0, 70, $order['items'][0]);
        $pdf = (new DocumentService())->invoicePdf($order);
        preg_match_all('/\\/Type\\s*\\/Page\\b/', $pdf, $matches);

        self::assertGreaterThan(1, count($matches[0]));
    }

    /**
     * @return array<string,mixed>
     */
    private function order(): array
    {
        return [
            'id' => 42,
            'orderNumber' => 'RAG-TEST-42',
            'customerName' => 'Test Customer',
            'customerEmail' => 'buyer@example.test',
            'customerPhone' => '+255 711 111 111',
            'currency' => 'TZS',
            'status' => 'confirmed',
            'paymentStatus' => 'paid',
            'shippingAddressLine' => '1 Example Road',
            'shippingDistrict' => 'Ilala',
            'shippingCity' => 'Dar es Salaam',
            'shippingRegion' => 'Dar es Salaam',
            'shippingCountryCode' => 'TZ',
            'shippingPostalCode' => null,
            'shippingInstructions' => 'Leave with reception',
            'placedAt' => '2026-12-01 10:00:00',
            'itemsSubtotal' => '20000.00',
            'itemsDiscount' => '1000.00',
            'shippingTotal' => '2500.00',
            'taxTotal' => '0.00',
            'otherAdjustments' => '0.00',
            'grandTotal' => '21500.00',
            'items' => [
                [
                    'productName' => 'First product',
                    'sku' => 'SKU-1',
                    'variantName' => 'Blue / Large',
                    'quantity' => 2,
                    'unitPrice' => '10000.00',
                    'discountAmount' => '1000.00',
                    'sellerCommissionRate' => '10.00',
                ],
                [
                    'productName' => 'Second product',
                    'sku' => 'SKU-2',
                    'variantName' => 'Standard',
                    'quantity' => 1,
                    'unitPrice' => '1000.00',
                    'discountAmount' => '0.00',
                    'sellerCommissionRate' => '10.00',
                ],
            ],
        ];
    }

    private function requireGd(): void
    {
        if (!extension_loaded('gd')) {
            self::markTestSkipped('Dompdf needs the GD extension to render the official PNG logo.');
        }
    }
}
