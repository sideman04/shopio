<?php

declare(strict_types=1);

namespace Shopio\Services;

use Dompdf\Dompdf;
use Dompdf\Options;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

final class DocumentService
{
    public function invoicePdf(array $order, string $scope = 'customer'): string
    {
        $reference = sprintf('RAG-INV-%s-%06d', gmdate('Y', strtotime((string) ($order['placedAt'] ?? 'now'))), (int) $order['id']);
        $html = $this->invoiceHtml($order, $reference, $scope);

        return $this->renderPdf($html);
    }

    public function packingSlipPdf(array $order, array $items, string $scope = 'seller'): string
    {
        $reference = sprintf('RAG-PCK-%s-%06d', gmdate('Y', strtotime((string) ($order['placedAt'] ?? 'now'))), (int) $order['id']);
        $rows = '';

        foreach ($items as $item) {
            $rows .= '<tr>'
                . '<td>' . $this->escape((string) $item['productName']) . '</td>'
                . '<td>' . $this->escape((string) $item['sku']) . '</td>'
                . '<td>' . $this->escape((string) $item['variantName']) . '</td>'
                . '<td class="qty">' . (int) $item['quantity'] . '</td>'
                . '</tr>';
        }

        $address = implode('<br>', array_filter([
            $order['shippingAddressLine'] ?? null,
            $order['shippingDistrict'] ?? null,
            trim((string) (($order['shippingCity'] ?? '') . ' ' . ($order['shippingRegion'] ?? ''))),
            $order['shippingPostalCode'] ?? null,
            $order['shippingCountryCode'] ?? null,
        ]));

        $html = '<main>'
            . $this->documentHeader('PACKING SLIP', $reference, (string) $order['orderNumber'])
            . '<section class="grid"><div><h3>Recipient</h3><p><strong>' . $this->escape((string) $order['customerName']) . '</strong><br>'
            . $address . '<br>' . $this->escape((string) $order['customerPhone']) . '</p></div>'
            . '<div><h3>Delivery instructions</h3><p>' . $this->escape((string) ($order['shippingInstructions'] ?? 'None')) . '</p></div></section>'
            . '<table><thead><tr><th>Product</th><th>SKU</th><th>Variation</th><th class="qty">Qty</th></tr></thead><tbody>' . $rows
            . '</tbody></table><section class="checklist"><div>□ Quantity checked</div><div>□ Address checked</div><div>□ Package secured</div></section>'
            . '<section class="grid signatures"><div>Packed by: ____________________</div><div>Checked by: ____________________</div></section>'
            . $this->documentFooter('Packing slip - RAGIZE')
            . '</main>';

        return $this->renderPdf($this->page($html));
    }

    public function invoiceHtml(array $order, string $reference, string $scope): string
    {
        $itemRows = '';
        foreach ($order['items'] as $item) {
            $lineTotal = (string) ($item['lineTotal'] ?? '0.00');
            $itemRows .= '<tr><td><strong>' . $this->escape((string) $item['productName']) . '</strong><br><small>'
                . $this->escape((string) $item['variantName']) . '</small></td><td>' . $this->escape((string) $item['sku'])
                . '</td><td class="num">' . (int) $item['quantity'] . '</td><td class="num">'
                . $this->money((string) $item['unitPrice'], (string) $order['currency'])
                . '</td><td class="num">' . $this->money((string) $item['discountAmount'], (string) $order['currency'])
                . '</td><td class="num">' . $this->money($lineTotal, (string) $order['currency']) . '</td></tr>';
        }

        $address = implode('<br>', array_filter([
            $order['shippingAddressLine'] ?? null,
            $order['shippingDistrict'] ?? null,
            trim((string) (($order['shippingCity'] ?? '') . ' ' . ($order['shippingRegion'] ?? ''))),
            $order['shippingPostalCode'] ?? null,
            $order['shippingCountryCode'] ?? null,
        ]));

        $html = '<main>'
            . $this->documentHeader('TAX INVOICE', $reference, (string) $order['orderNumber'], (string) $order['paymentStatus'])
            . '<section class="grid"><div><h3>Bill to</h3><p><strong>' . $this->escape((string) $order['customerName'])
            . '</strong><br>' . $address . '<br>' . $this->escape((string) $order['customerPhone'])
            . '<br>' . $this->escape((string) $order['customerEmail']) . '</p></div>'
            . '<div><h3>Document details</h3><p>Issue date: ' . $this->date((string) $order['placedAt'])
            . '<br>Order status: ' . $this->escape(ucwords(str_replace('_', ' ', (string) $order['status'])))
            . '<br>Scope: ' . $this->escape(ucfirst($scope)) . '</p></div></section>'
            . '<table><thead><tr><th>Product</th><th>SKU</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Discount</th><th class="num">Total</th></tr></thead><tbody>'
            . $itemRows . '</tbody></table>'
            . '<section class="totals"><div></div><table>'
            . $this->totalRow('Subtotal', (string) $order['itemsSubtotal'], (string) $order['currency'])
            . $this->totalRow('Discount', (string) $order['itemsDiscount'], (string) $order['currency'])
            . $this->totalRow('Shipping', (string) $order['shippingTotal'], (string) $order['currency'])
            . $this->totalRow('Tax/VAT', (string) $order['taxTotal'], (string) $order['currency'])
            . $this->totalRow('Grand total', (string) $order['grandTotal'], (string) $order['currency'], true)
            . '</table></section>'
            . $this->documentFooter('Authenticity reference: ' . $reference)
            . '</main>';

        return $this->page($html);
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
            . '<table><thead><tr>' . $header . '</tr></thead><tbody>' . $body . '</tbody></table>'
            . $this->documentFooter('Generated: ' . gmdate('Y-m-d H:i:s') . ' UTC') . '</main>';

        return $this->renderPdf($this->page($html));
    }

    private function renderPdf(string $html): string
    {
        $options = new Options();
        $options->set('isRemoteEnabled', false);
        $options->set('defaultFont', 'DejaVu Sans');
        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html, 'UTF-8');
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    private function page(string $main): string
    {
        return '<!doctype html><html><head><meta charset="utf-8"><style>'
            . '@page { margin: 18mm 14mm 18mm; } body { font-family: DejaVu Sans, sans-serif; color:#25251f; font-size:11px; margin:0; } '
            . 'main { min-height:250mm; } .brand { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #25251f; padding-bottom:12px; } '
            . '.brand h1{font-size:24px;margin:0;letter-spacing:2px}.brand h2{font-size:17px;margin:2px 0}.brand-meta{text-align:right}.badge{display:inline-block;border:1px solid #9b8b68;padding:3px 8px;border-radius:12px;text-transform:uppercase;font-size:9px}'
            . '.grid{display:flex;gap:28px;margin:18px 0}.grid>div{width:50%}.grid h3{font-size:9px;text-transform:uppercase;letter-spacing:1px;border-bottom:1px solid #ddd; padding-bottom:5px}.grid p{line-height:1.65}'
            . 'table{width:100%;border-collapse:collapse;margin:16px 0}th{background:#f1eee6;text-align:left;padding:8px;border-bottom:1px solid #bbb;font-size:9px;text-transform:uppercase}td{padding:8px;border-bottom:1px solid #e4e1da;vertical-align:top}th.num,td.num{text-align:right}.qty{text-align:center}'
            . '.totals{display:flex}.totals>div{width:58%}.totals table{width:42%;margin:0}.totals td{border:0}.totals tr:last-child td{border-top:2px solid #25251f;font-weight:bold;font-size:13px}'
            . '.checklist{display:flex;gap:28px;border:1px solid #d6d2c8;padding:10px;margin-top:18px}.signatures{margin-top:28px}.signatures div{border-top:1px solid #aaa;padding-top:8px}'
            . '.footer{border-top:1px solid #d6d2c8;margin-top:24px;padding-top:8px;text-align:center;color:#777;font-size:9px} small{color:#777}</style></head><body>'
            . $main . '</body></html>';
    }

    private function documentHeader(string $title, string $reference, string $orderNumber, ?string $status = null): string
    {
        $meta = '<strong>' . $this->escape($title) . '</strong><br>Reference: ' . $this->escape($reference);
        if ($orderNumber !== '') {
            $meta .= '<br>Order: ' . $this->escape($orderNumber);
        }
        if ($status !== null) {
            $meta .= '<br><span class="badge">' . $this->escape(str_replace('_', ' ', $status)) . '</span>';
        }

        return '<header class="brand"><div><h1>RAGIZE</h1><h2>' . $this->escape($title) . '</h2></div><div class="brand-meta">' . $meta . '</div></header>';
    }

    private function documentFooter(string $text): string
    {
        return '<footer class="footer">Thank you for shopping with RAGIZE · ragize.com · support@ragize.com<br>' . $this->escape($text) . '</footer>';
    }

    private function totalRow(string $label, string $amount, string $currency, bool $emphasis = false): string
    {
        return '<tr><td>' . $this->escape($label) . '</td><td class="num">' . $this->money($amount, $currency) . '</td></tr>';
    }

    private function money(string $amount, string $currency): string
    {
        return $this->escape(strtoupper($currency)) . ' ' . number_format((float) $amount, 2, '.', ',');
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
