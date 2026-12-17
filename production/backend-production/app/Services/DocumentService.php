<?php

declare(strict_types=1);

namespace Shopio\Services;

use Dompdf\Dompdf;
use Dompdf\Options;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Shopio\Support\Money;

final class DocumentService
{
    public function invoicePdf(array $order, string $scope = 'customer'): string
    {
        if ($scope === 'seller' && (!isset($order['sellerInfo']['id']) || !isset($order['sellerInfo']['store_name']))) {
            throw new \InvalidArgumentException('Seller invoice data must include the authorized seller profile.');
        }

        $referencePrefix = $scope === 'seller' ? 'RAG-SINV' : 'RAG-INV';
        $reference = sprintf(
            '%s-%s-%06d%s',
            $referencePrefix,
            gmdate('Y', strtotime((string) ($order['placedAt'] ?? 'now'))),
            (int) $order['id'],
            $scope === 'seller' ? '-' . (int) $order['sellerInfo']['id'] : '',
        );
        $html = $this->invoiceHtml($order, $reference, $scope);

        return $this->renderPdf($html);
    }

    /**
     * @param array<string,mixed> $payment
     */
    public function receiptPdf(array $order, array $payment, string $paidTotal): string
    {
        $reference = sprintf('RAG-RCP-%s-%06d', gmdate('Y', strtotime((string) ($order['placedAt'] ?? 'now'))), (int) $payment['id']);
        $html = '<main>'
            . $this->documentHeader('PAYMENT RECEIPT', $reference, (string) $order['orderNumber'], 'Payment confirmed')
            . $this->partyDetails($order, 'Customer', 'Receipt details', $reference)
            . $this->productTable($order['items'], 'customer')
            . $this->orderTotals($order)
            . '<section class="payment-confirmation"><strong>Payment received</strong><br>'
            . 'We have received ' . $this->money((string) $payment['amount']) . ' via '
            . $this->escape(ucwords(str_replace(['_', '-'], ' ', (string) ($payment['payment_method'] ?? $payment['provider'] ?? 'payment'))))
            . ' on ' . $this->date((string) ($payment['paid_at'] ?? $payment['created_at'] ?? ''))
            . (empty($payment['provider_reference']) ? '' : '<br>Payment reference: ' . $this->escape((string) $payment['provider_reference']))
            . '.</section>'
            . '<section class="payment-summary"><table>'
            . $this->totalRow('This payment', (string) $payment['amount'], false, 'payment-row')
            . $this->totalRow('Total paid to date', $paidTotal, false)
            . $this->totalRow('Outstanding balance', $this->balanceDue($order, $paidTotal), true, 'balance-row')
            . '</table></section>'
            . $this->documentFooter('Authenticity reference: ' . $reference)
            . '</main>';

        return $this->renderPdf($this->page($html));
    }

    public function packingSlipPdf(array $order, array $items, string $scope = 'seller'): string
    {
        $reference = sprintf('RAG-PCK-%s-%06d', gmdate('Y', strtotime((string) ($order['placedAt'] ?? 'now'))), (int) $order['id']);
        $html = '<main>'
            . $this->documentHeader('PACKING SLIP', $reference, (string) $order['orderNumber'])
            . $this->partyDetails($order, 'Ship to', 'Order details', $reference, true)
            . $this->productTable($items, 'packing')
            . '<section class="checklist"><span>□ Quantity checked</span><span>□ Items verified</span><span>□ Package secured</span></section>'
            . '<section class="signature-grid"><table><tr><td>Packed by: ____________________</td><td>Checked by: ____________________</td></tr></table></section>'
            . $this->documentFooter('Packing slip - RAGIZE')
            . '</main>';

        return $this->renderPdf($this->page($html));
    }

    public function invoiceHtml(array $order, string $reference, string $scope): string
    {
        $isSeller = $scope === 'seller';
        $title = $isSeller ? 'SELLER INVOICE' : 'INVOICE';
        $status = (string) ($order['paymentStatus'] ?? 'pending');
        $html = '<main>'
            . $this->documentHeader($title, $reference, (string) $order['orderNumber'], $status)
            . $this->partyDetails($order, $isSeller ? 'Seller' : 'Bill to', 'Invoice details', $reference, false, $isSeller)
            . $this->productTable($order['items'], $isSeller ? 'seller' : 'customer')
            . ($isSeller ? $this->sellerTotals($order) : $this->orderTotals($order) . $this->balanceSection($order))
            . $this->documentFooter('Authenticity reference: ' . $reference)
            . '</main>';

        return $this->page($html);
    }

    /**
     * @param array<string,mixed> $order
     */
    private function partyDetails(
        array $order,
        string $partyLabel,
        string $detailsLabel,
        string $reference,
        bool $packing = false,
        bool $seller = false,
    ): string {
        $party = $seller ? (array) ($order['sellerInfo'] ?? []) : [];
        if ($seller) {
            $partyContent = '<strong>' . $this->escape((string) $party['store_name']) . '</strong>';
            foreach (['address', 'contact_phone', 'email'] as $field) {
                if (!empty($party[$field])) {
                    $partyContent .= '<br>' . $this->escape((string) $party[$field]);
                }
            }
        } elseif ($packing) {
            $partyContent = '<strong>' . $this->escape((string) ($order['customerName'] ?? '')) . '</strong>'
                . $this->addressMarkup($order)
                . '<br>' . $this->escape((string) ($order['customerPhone'] ?? ''));
        } else {
            $partyContent = '<strong>' . $this->escape((string) ($order['customerName'] ?? '')) . '</strong>'
                . $this->addressMarkup($order)
                . '<br>' . $this->escape((string) ($order['customerPhone'] ?? ''))
                . '<br>' . $this->escape((string) ($order['customerEmail'] ?? ''));
        }

        $details = 'Order: ' . $this->escape((string) ($order['orderNumber'] ?? ''))
            . '<br>Issued: ' . $this->date((string) ($order['placedAt'] ?? ''))
            . '<br>Order status: ' . $this->escape(ucwords(str_replace('_', ' ', (string) ($order['status'] ?? ''))));
        if ($packing) {
            $instructions = trim((string) ($order['shippingInstructions'] ?? ''));
            if ($instructions !== '') {
                $details .= '<br><br><strong>Delivery notes</strong><br>' . nl2br($this->escape($instructions));
            }
        } elseif (!$seller) {
            $details .= '<br>Payment status: <span class="badge">' . $this->escape(ucwords(str_replace('_', ' ', (string) ($order['paymentStatus'] ?? 'pending')))) . '</span>';
            $details .= '<br>Reference: ' . $this->escape($reference);
        } else {
            $details .= '<br>Seller reference: ' . $this->escape($reference);
        }

        return '<section class="details-grid"><table><tr>'
            . '<td><h3>' . $this->escape($partyLabel) . '</h3><p>' . $partyContent . '</p></td>'
            . '<td><h3>' . $this->escape($detailsLabel) . '</h3><p>' . $details . '</p></td>'
            . '</tr></table></section>';
    }

    /**
     * @param array<string,mixed> $order
     */
    private function addressMarkup(array $order): string
    {
        $parts = array_filter([
            $order['shippingAddressLine'] ?? null,
            $order['shippingDistrict'] ?? null,
            trim((string) (($order['shippingCity'] ?? '') . ' ' . ($order['shippingRegion'] ?? ''))),
            $order['shippingPostalCode'] ?? null,
            $order['shippingCountryCode'] ?? null,
        ], static fn(mixed $value): bool => trim((string) $value) !== '');

        return $parts === [] ? '' : '<br>' . implode('<br>', array_map(fn(mixed $part): string => $this->escape((string) $part), $parts));
    }

    /**
     * @param list<array<string,mixed>> $items
     */
    private function productTable(array $items, string $type): string
    {
        $rows = '';
        foreach ($items as $item) {
            $product = '<strong>' . $this->escape((string) ($item['productName'] ?? '')) . '</strong>';
            if (!empty($item['variantName'])) {
                $product .= '<br><small>' . $this->escape((string) $item['variantName']) . '</small>';
            }
            if ($type === 'packing') {
                $rows .= '<tr><td>' . $product . '</td><td>' . $this->escape((string) ($item['sku'] ?? '')) . '</td>'
                    . '<td class="qty">' . (int) ($item['quantity'] ?? 0) . '</td></tr>';
            } elseif ($type === 'seller') {
                if (!empty($item['sku'])) {
                    $product .= '<br><small>SKU: ' . $this->escape((string) $item['sku']) . '</small>';
                }
                $gross = Money::sub(Money::mul((string) $item['unitPrice'], (int) $item['quantity']), (string) $item['discountAmount']);
                $commission = Money::div(Money::mul($gross, (string) $item['sellerCommissionRate']), '100');
                $earnings = Money::sub($gross, $commission);
                $rows .= '<tr><td>' . $product . '</td><td class="qty">' . (int) $item['quantity'] . '</td>'
                    . '<td class="num">' . $this->money((string) $item['unitPrice']) . '</td>'
                    . '<td class="num">' . $this->money((string) $item['discountAmount']) . '</td>'
                    . '<td class="num">' . $this->money($commission) . '<br><small>' . $this->escape((string) $item['sellerCommissionRate']) . '%</small></td>'
                    . '<td class="num">' . $this->money($earnings) . '</td></tr>';
            } else {
                $lineTotal = Money::sub(Money::mul((string) $item['unitPrice'], (int) $item['quantity']), (string) $item['discountAmount']);
                $rows .= '<tr><td>' . $product . '</td><td>' . $this->escape((string) ($item['sku'] ?? '')) . '</td>'
                    . '<td class="qty">' . (int) ($item['quantity'] ?? 0) . '</td>'
                    . '<td class="num">' . $this->money((string) $item['unitPrice']) . '</td>'
                    . '<td class="num">' . $this->money((string) $item['discountAmount']) . '</td>'
                    . '<td class="num">' . $this->money($lineTotal) . '</td></tr>';
            }
        }

        if ($rows === '') {
            $columns = $type === 'seller' ? 6 : ($type === 'packing' ? 3 : 6);
            $rows = '<tr><td class="empty-row" colspan="' . $columns . '">No products were recorded for this document.</td></tr>';
        }

        if ($type === 'packing') {
            $headings = '<th>Product</th><th>SKU</th><th class="qty">Qty</th>';
            $columnWidths = [63, 22, 15];
        } elseif ($type === 'seller') {
            $headings = '<th>Product / SKU</th><th class="qty">Qty</th><th class="num">Unit price</th><th class="num">Discount</th><th class="num">Commission</th><th class="num">Earnings</th>';
            $columnWidths = [38, 6, 14, 13, 15, 14];
        } else {
            $headings = '<th>Product / variant</th><th>SKU</th><th class="qty">Qty</th><th class="num">Unit price</th><th class="num">Discount</th><th class="num">Line total</th>';
            $columnWidths = [35, 14, 6, 15, 14, 16];
        }
        $columns = '';
        foreach ($columnWidths as $width) {
            $columns .= '<col style="width:' . $width . '%">';
        }

        return '<table class="items-table"><colgroup>' . $columns . '</colgroup><thead><tr>'
            . $headings . '</tr></thead><tbody>' . $rows . '</tbody></table>';
    }

    /**
     * @param array<string,mixed> $order
     */
    private function orderTotals(array $order): string
    {
        $rows = $this->totalRow('Subtotal', (string) ($order['itemsSubtotal'] ?? '0.00'))
            . $this->totalRow('Discount', (string) ($order['itemsDiscount'] ?? '0.00'))
            . $this->totalRow('Shipping', (string) ($order['shippingTotal'] ?? '0.00'))
            . $this->totalRow('Tax / VAT', (string) ($order['taxTotal'] ?? '0.00'));
        $other = (string) ($order['otherAdjustments'] ?? '0.00');
        if (!Money::isZero($other)) {
            $rows .= $this->totalRow('Other adjustments', $other);
        }
        $rows .= $this->totalRow('Grand total', (string) ($order['grandTotal'] ?? '0.00'), true, 'grand-total');

        return '<section class="totals"><table>' . $rows . '</table></section>';
    }

    /**
     * @param list<array<string,mixed>> $items
     */
    private function sellerTotals(array $order): string
    {
        $grossTotal = '0.00';
        $discountTotal = '0.00';
        $commissionTotal = '0.00';
        $earningsTotal = '0.00';
        foreach ($order['items'] as $item) {
            $gross = Money::mul((string) $item['unitPrice'], (int) $item['quantity']);
            $discount = (string) $item['discountAmount'];
            $net = Money::sub($gross, $discount);
            $commission = Money::div(Money::mul($net, (string) $item['sellerCommissionRate']), '100');
            $grossTotal = Money::add($grossTotal, $gross);
            $discountTotal = Money::add($discountTotal, $discount);
            $commissionTotal = Money::add($commissionTotal, $commission);
            $earningsTotal = Money::add($earningsTotal, Money::sub($net, $commission));
        }

        return '<section class="totals"><table>'
            . $this->totalRow('Items gross', $grossTotal)
            . $this->totalRow('Discounts', $discountTotal)
            . $this->totalRow('Platform commission', $commissionTotal)
            . $this->totalRow('Seller earnings', $earningsTotal, true, 'grand-total')
            . '</table></section>' . $this->sellerPayoutSummary((array) ($order['payouts'] ?? []));
    }

    /**
     * @param list<array<string,mixed>> $payouts
     */
    private function sellerPayoutSummary(array $payouts): string
    {
        if ($payouts === []) {
            return '<p class="payout-note">No payout has been allocated to these order items yet.</p>';
        }

        $rows = '';
        foreach ($payouts as $payout) {
            $rows .= '<tr><td>' . $this->escape((string) $payout['payout_reference']) . '</td>'
                . '<td class="num">' . $this->money((string) $payout['amount']) . '</td>'
                . '<td>' . $this->escape(ucwords(str_replace('_', ' ', (string) $payout['status']))) . '</td>'
                . '<td>' . $this->escape($this->date((string) ($payout['processed_at'] ?? ''))) . '</td></tr>';
        }

        return '<h3 class="payout-heading">Payout allocation for these items</h3>'
            . '<table class="payout-table"><thead><tr><th>Payout reference</th><th class="num">Allocated</th><th>Status</th><th>Processed</th></tr></thead><tbody>'
            . $rows . '</tbody></table>';
    }

    /**
     * @param array<string,mixed> $order
     */
    private function balanceSection(array $order): string
    {
        return '<section class="payment-summary"><table>'
            . $this->totalRow('Payment status', ucwords(str_replace('_', ' ', (string) ($order['paymentStatus'] ?? 'pending'))), false, 'status-row', false)
            . $this->totalRow('Outstanding balance', $this->balanceDue($order), true, 'balance-row')
            . '</table></section>';
    }

    /**
     * @param array<string,mixed> $order
     */
    private function balanceDue(array $order, ?string $paidTotal = null): string
    {
        if ($paidTotal !== null) {
            return Money::max(Money::sub((string) ($order['grandTotal'] ?? '0.00'), $paidTotal), '0.00');
        }

        return in_array((string) ($order['paymentStatus'] ?? ''), ['paid', 'partially_refunded', 'refunded'], true)
            ? '0.00'
            : (string) ($order['grandTotal'] ?? '0.00');
    }

    public function salesWorkbook(array $rows, array $summary = []): string
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Sales Report');
        $sheet->mergeCells('A1:H1')->setCellValue('A1', 'RAGIZE SALES REPORT');
        $sheet->mergeCells('A2:H2')->setCellValue('A2', 'Generated: ' . gmdate('Y-m-d H:i:s') . ' UTC');
        $headers = ['Order', 'Placed At', 'Customer', 'Status', 'Payment', 'Currency', 'Items', 'Grand Total'];
        foreach ($headers as $index => $header) {
            $sheet->setCellValue([$index + 1, 4], $header);
        }
        $sheet->fromArray($headers, null, 'A4');

        $rowNumber = 5;
        foreach ($rows as $row) {
            $sheet->fromArray([
                $row['orderNumber'] ?? '',
                $row['placedAt'] ?? '',
                $row['customerName'] ?? '',
                $row['status'] ?? '',
                $row['paymentStatus'] ?? '',
                $row['currency'] ?? '',
                $row['itemCount'] ?? '',
                (float) ($row['grandTotal'] ?? 0),
            ], null, 'A' . $rowNumber);
            $sheet->getStyle('H' . $rowNumber)->getNumberFormat()->setFormatCode('#,##0.00');
            $rowNumber++;
        }

        $sheet->setAutoFilter('A4:H' . max(4, $rowNumber - 1));
        $sheet->freezePane('A5');
        foreach (range('A', 'H') as $column) {
            $sheet->getColumnDimension($column)->setAutoSize(true);
        }
        $sheet->getStyle('A1:H1')->getFont()->setBold(true)->setSize(16);
        $sheet->getStyle('A4:H4')->getFont()->setBold(true);
        $sheet->getStyle('A4:H4')->getFill()->setFillType('solid')->getStartColor()->setRGB('E8E2D7');

        $writer = new Xlsx($spreadsheet);
        ob_start();
        $writer->save('php://output');

        return (string) ob_get_clean();
    }

    public function reportPdf(string $title, array $rows, array $columns): string
    {
        $header = '';
        foreach ($columns as $column) {
            $header .= '<th>' . $this->escape((string) $column) . '</th>';
        }
        $body = '';
        foreach ($rows as $row) {
            $body .= '<tr>';
            foreach ($columns as $column) {
                $body .= '<td>' . $this->escape((string) ($row[$column] ?? '')) . '</td>';
            }
            $body .= '</tr>';
        }
        $html = '<main>' . $this->documentHeader($title, 'RAG-' . strtoupper(substr(preg_replace('/[^A-Za-z]/', '', $title) ?: 'DOC', 0, 3)) . '-' . gmdate('Ymd-His'), '')
            . '<table class="items-table"><thead><tr>' . $header . '</tr></thead><tbody>' . $body . '</tbody></table>'
            . $this->documentFooter('Generated: ' . gmdate('Y-m-d H:i:s') . ' UTC') . '</main>';

        return $this->renderPdf($this->page($html));
    }

    private function renderPdf(string $html): string
    {
        $options = new Options();
        $options->set('isRemoteEnabled', false);
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('isHtml5ParserEnabled', true);
        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html, 'UTF-8');
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    private function page(string $main): string
    {
        return '<!doctype html><html><head><meta charset="utf-8"><style>'
            . '@page{margin:17mm 13mm 20mm;@bottom-left{content:"RAGIZE  |  Official document";font-size:7pt;color:#738092;border-top:1px solid #dfe4ea;padding-top:3mm}@bottom-right{content:"Page " counter(page) " of " counter(pages);font-size:7pt;color:#738092;border-top:1px solid #dfe4ea;padding-top:3mm}}'
            . 'body{font-family:DejaVu Sans,sans-serif;color:#14263a;font-size:9pt;line-height:1.45;margin:0;background:#fff}'
            . 'main{width:100%}.brand{width:100%;border-bottom:3px solid #c99a35;padding:0 0 11px;margin:0 0 16px}.brand td{border:0;padding:0;vertical-align:middle}'
            . '.brand-logo{width:108px;height:auto;display:block}.brand-wordmark{color:#0b2947;font-size:9pt;font-weight:bold;letter-spacing:1.1px;margin-top:3px}'
            . '.brand-title{font-size:18pt;line-height:1.15;font-weight:bold;letter-spacing:1.1px;color:#0b2947;margin:0 0 3px;text-align:right}.brand-reference{text-align:right;color:#5a6877;font-size:8pt;line-height:1.55}.badge{display:inline-block;background:#eff4f8;border:1px solid #c5d2df;color:#163b5d;padding:3px 8px;text-transform:uppercase;font-size:7pt;font-weight:bold;letter-spacing:.4px}'
            . '.details-grid table{width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 16px}.details-grid td{width:50%;vertical-align:top;background:#f5f7f9;border:1px solid #e1e6eb;padding:10px 12px}.details-grid h3{margin:0 0 6px;padding:0 0 5px;border-bottom:1px solid #d6dfe7;color:#9a7425;font-size:7.5pt;text-transform:uppercase;letter-spacing:.8px}.details-grid p{margin:0;color:#263a4d;line-height:1.55;word-wrap:break-word}'
            . 'table{width:100%;border-collapse:collapse;margin:12px 0}.items-table{table-layout:fixed;margin:14px 0 13px}.items-table thead{display:table-header-group}.items-table tr{page-break-inside:avoid;page-break-after:auto}.items-table th{background:#0b2947;color:#fff;text-align:left;padding:8px 6px;border-bottom:2px solid #c99a35;font-size:7pt;text-transform:uppercase;letter-spacing:.25px}.items-table td{padding:8px 6px;border-bottom:1px solid #e1e6eb;vertical-align:top;font-size:8pt;word-wrap:break-word;overflow-wrap:break-word}.items-table tbody tr:nth-child(even){background:#f7f8fa}.items-table th.num,.items-table td.num{text-align:right}.items-table th.qty,.items-table td.qty{text-align:center}.items-table .empty-row{text-align:center;color:#738092;padding:16px}'
            . '.num{white-space:nowrap}.qty{white-space:nowrap}small{font-size:7pt;color:#6b7885}.totals,.payment-summary{width:100%;text-align:right;page-break-inside:avoid}.totals table,.payment-summary table{width:54%;margin:12px 0 10px auto}.totals td,.payment-summary td{padding:6px 8px;border-bottom:1px solid #e5e9ed;font-size:8.5pt}.totals td:first-child,.payment-summary td:first-child{text-align:left;color:#536273}.totals .grand-total td,.payment-summary .balance-row td{background:#0b2947;color:#fff;border-top:2px solid #c99a35;border-bottom:0;font-size:10pt;font-weight:bold;padding:9px 8px}.payment-summary .status-row td{background:#f5f7f9}.payment-summary .payment-row td{font-weight:bold}'
            . '.payment-confirmation{border-left:3px solid #c99a35;background:#f7f8fa;padding:10px 12px;margin:14px 0;color:#263a4d;line-height:1.6}.payment-confirmation strong{color:#0b2947;font-size:10pt}.checklist{border:1px solid #d7dfe7;border-top:2px solid #c99a35;background:#f7f8fa;padding:10px 12px;margin:18px 0}.checklist span{display:inline-block;width:32%;color:#263a4d}.signature-grid{margin:24px 0}.signature-grid td{width:50%;padding:12px 5px 5px;border:0;border-top:1px solid #aeb8c2;color:#536273}.payout-note{margin-top:14px;color:#627181;font-size:8pt}.payout-heading{margin:16px 0 5px;color:#9a7425;font-size:8pt;text-transform:uppercase;letter-spacing:.6px}.payout-table{font-size:8pt}.payout-table thead{display:table-header-group}.payout-table th{background:#0b2947;color:#fff;text-align:left;padding:7px;border-bottom:2px solid #c99a35}.payout-table td{padding:7px;border-bottom:1px solid #e1e6eb;word-wrap:break-word}'
            . '.footer{border-top:1px solid #dfe4ea;margin-top:22px;padding-top:9px;text-align:center;color:#627181;font-size:7.5pt;line-height:1.55}.footer strong{color:#0b2947}.no-break{page-break-inside:avoid}</style></head><body>'
            . $main . '</body></html>';
    }

    private function documentHeader(string $title, string $reference, string $orderNumber, ?string $status = null): string
    {
        $meta = 'Reference: ' . $this->escape($reference);
        if ($orderNumber !== '') {
            $meta .= '<br>Order: ' . $this->escape($orderNumber);
        }
        if ($status !== null) {
            $meta .= '<br><span class="badge">' . $this->escape(str_replace('_', ' ', $status)) . '</span>';
        }

        $logoPath = dirname(__DIR__, 2) . '/public/logo.png';
        $logo = file_get_contents($logoPath);
        if ($logo === false) {
            throw new \RuntimeException('The RAGIZE document logo could not be read.');
        }

        return '<header class="brand"><table><tr><td><img class="brand-logo" src="data:image/png;base64,' . base64_encode($logo)
            . '" alt="RAGIZE"><div class="brand-wordmark">RAGIZE MARKETPLACE</div></td><td>'
            . '<h1 class="brand-title">' . $this->escape($title) . '</h1><div class="brand-reference">' . $meta . '</div>'
            . '</td></tr></table></header>';
    }

    private function documentFooter(string $text): string
    {
        return '<footer class="footer"><strong>Thank you for choosing RAGIZE</strong><br>ragize.com · support@ragize.com<br>'
            . $this->escape($text) . '</footer>';
    }

    private function totalRow(
        string $label,
        string $amount,
        bool $emphasis = false,
        string $class = '',
        bool $monetary = true,
    ): string
    {
        $value = $monetary ? $this->money($amount) : $this->escape($amount);
        $rowClass = trim(($emphasis ? 'grand-total ' : '') . $class);

        return '<tr' . ($rowClass === '' ? '' : ' class="' . $this->escape($rowClass) . '"') . '><td>'
            . $this->escape($label) . '</td><td class="num">' . $value . '</td></tr>';
    }

    private function money(string $amount): string
    {
        return 'TZS ' . number_format((float) $amount, 2, '.', ',');
    }

    private function date(string $value): string
    {
        $timestamp = strtotime($value);

        return $timestamp === false ? '—' : gmdate('Y-m-d', $timestamp);
    }

    private function escape(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}
