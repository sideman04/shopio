<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Database\Database;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\DocumentService;
use Shopio\Services\OrderService;

final class DocumentController extends Controller
{
    public function __construct(
        private readonly OrderService $orders,
        private readonly DocumentService $documents,
        private readonly Database $db,
    ) {
    }

    public function customerInvoice(Request $request, array $params): Response
    {
        $order = $this->orders->detailForUser($this->auth($request), $this->intParam($params, 'id'));

        return $this->file(
            $this->documents->invoicePdf($order, 'customer'),
            'application/pdf',
            $this->filename('invoice', (string) $order['orderNumber']),
            $request->query('download') !== '1',
        );
    }

    public function customerPackingSlip(Request $request, array $params): Response
    {
        $order = $this->orders->detailForUser($this->auth($request), $this->intParam($params, 'id'));

        return $this->file(
            $this->documents->packingSlipPdf($order, $order['items'], 'customer'),
            'application/pdf',
            $this->filename('packing-slip', (string) $order['orderNumber']),
            $request->query('download') !== '1',
        );
    }

    public function sellerInvoice(Request $request, array $params): Response
    {
        $order = $this->orders->detailForSeller($this->auth($request), $this->intParam($params, 'id'));

        return $this->file(
            $this->documents->invoicePdf($order, 'seller'),
            'application/pdf',
            $this->filename('sales-invoice', (string) $order['orderNumber']),
            $request->query('download') !== '1',
        );
    }

    public function sellerPackingSlip(Request $request, array $params): Response
    {
        $order = $this->orders->detailForSeller($this->auth($request), $this->intParam($params, 'id'));

        return $this->file(
            $this->documents->packingSlipPdf($order, $order['items'], 'seller'),
            'application/pdf',
            $this->filename('packing-slip', (string) $order['orderNumber']),
            $request->query('download') !== '1',
        );
    }

    public function adminInvoice(Request $request, array $params): Response
    {
        $order = $this->orders->detailForAdmin($this->intParam($params, 'id'));

        return $this->file(
            $this->documents->invoicePdf($order, 'admin'),
            'application/pdf',
            $this->filename('platform-invoice', (string) $order['orderNumber']),
            $request->query('download') !== '1',
        );
    }

    public function sellerPayoutStatement(Request $request, array $params): Response
    {
        $auth = $this->auth($request);
        $sellerId = $auth->sellerId;
        if ($sellerId === null) {
            throw new \Shopio\Exceptions\AuthorizationException('An approved seller account is required.');
        }

        $statement = $this->db->pdo()->prepare(
            'SELECT payout_reference, amount, currency, payout_method, destination_label, status, requested_at, processed_at, provider_reference, admin_note
             FROM seller_payouts WHERE id=:id AND seller_id=:seller_id'
        );
        $statement->execute(['id' => $this->intParam($params, 'id'), 'seller_id' => $sellerId]);
        $payout = $statement->fetch();
        if (!is_array($payout)) {
            throw new \Shopio\Exceptions\NotFoundException('The requested payout statement does not exist.');
        }

        $row = [[
            'Reference' => (string) $payout['payout_reference'],
            'Amount' => strtoupper((string) $payout['currency']) . ' ' . number_format((float) $payout['amount'], 2, '.', ','),
            'Method' => (string) ($payout['payout_method'] ?? '—'),
            'Destination' => (string) ($payout['destination_label'] ?? '—'),
            'Status' => (string) $payout['status'],
            'Requested' => (string) $payout['requested_at'],
            'Processed' => (string) ($payout['processed_at'] ?? 'Not yet processed'),
        ]];

        return $this->file(
            $this->documents->reportPdf('Seller Payout Statement', $row, ['Reference', 'Amount', 'Method', 'Destination', 'Status', 'Requested', 'Processed']),
            'application/pdf',
            'ragize-payout-' . preg_replace('/[^A-Za-z0-9_-]+/', '-', (string) $payout['payout_reference']) . '.pdf',
            false,
        );
    }

    public function sellerSalesReport(Request $request): Response
    {
        $auth = $this->auth($request);
        $sellerId = $auth->sellerId;
        if ($sellerId === null) {
            throw new \Shopio\Exceptions\AuthorizationException('An approved seller account is required.');
        }

        $rows = $this->sellerSalesRows($sellerId, $request);
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if ($format === 'pdf') {
            $pdfRows = array_map(static fn(array $row): array => [
                'Order' => (string) $row['orderNumber'],
                'Placed' => (string) $row['placedAt'],
                'Status' => (string) $row['status'],
                'Payment' => (string) $row['paymentStatus'],
                'Currency' => (string) $row['currency'],
                'Total' => (string) $row['grandTotal'],
            ], $rows);

            return $this->file(
                $this->documents->reportPdf('Seller Sales Report', $pdfRows, ['Order', 'Placed', 'Status', 'Payment', 'Currency', 'Total']),
                'application/pdf',
                'ragize-seller-sales-' . gmdate('Y-m-d') . '.pdf',
                false,
            );
        }

        return $this->file(
            $this->documents->salesWorkbook($rows),
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'ragize-seller-sales-' . gmdate('Y-m-d') . '.xlsx',
            false,
        );
    }

    public function adminFinancialReport(Request $request): Response
    {
        $rows = $this->adminOrderRows($request);
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if ($format === 'pdf') {
            $pdfRows = array_map(static fn(array $row): array => [
                'Order' => (string) $row['orderNumber'],
                'Customer' => (string) $row['customerName'],
                'Status' => (string) $row['status'],
                'Payment' => (string) $row['paymentStatus'],
                'Currency' => (string) $row['currency'],
                'Total' => (string) $row['grandTotal'],
            ], $rows);

            return $this->file(
                $this->documents->reportPdf('Financial Performance Report', $pdfRows, ['Order', 'Customer', 'Status', 'Payment', 'Currency', 'Total']),
                'application/pdf',
                'ragize-financial-' . gmdate('Y-m-d') . '.pdf',
                false,
            );
        }

        return $this->file(
            $this->documents->salesWorkbook($rows),
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'ragize-financial-' . gmdate('Y-m-d') . '.xlsx',
            false,
        );
    }

    /** @return list<array<string,mixed>> */
    private function sellerSalesRows(int $sellerId, Request $request): array
    {
        $from = $this->dateFilter($request->query('from'));
        $to = $this->dateFilter($request->query('to'));
        $status = trim((string) $request->query('status', ''));
        $paymentStatus = trim((string) $request->query('payment_status', ''));

        $sql = 'SELECT o.order_number AS orderNumber, o.placed_at AS placedAt, o.customer_name AS customerName,
                       o.status, o.payment_status AS paymentStatus, o.currency,
                       COUNT(DISTINCT oi.id) AS itemCount,
                       SUM(oi.unit_price * oi.quantity - oi.discount_amount) AS grandTotal
                FROM orders o JOIN order_items oi ON oi.order_id=o.id
                WHERE oi.seller_id=:seller_id';
        $params = ['seller_id' => $sellerId];
        if ($from !== null) { $sql .= ' AND o.placed_at>=:from_date'; $params['from_date'] = $from . ' 00:00:00'; }
        if ($to !== null) { $sql .= ' AND o.placed_at<=:to_date'; $params['to_date'] = $to . ' 23:59:59'; }
        if ($status !== '') { $sql .= ' AND o.status=:status'; $params['status'] = $status; }
        if ($paymentStatus !== '') { $sql .= ' AND o.payment_status=:payment_status'; $params['payment_status'] = $paymentStatus; }
        $sql .= ' GROUP BY o.id,o.order_number,o.placed_at,o.customer_name,o.status,o.payment_status,o.currency ORDER BY o.placed_at DESC LIMIT 5000';

        $statement = $this->db->pdo()->prepare($sql);
        $statement->execute($params);

        return $statement->fetchAll();
    }

    /** @return list<array<string,mixed>> */
    private function adminOrderRows(Request $request): array
    {
        $from = $this->dateFilter($request->query('from'));
        $to = $this->dateFilter($request->query('to'));
        $status = trim((string) $request->query('status', ''));
        $paymentStatus = trim((string) $request->query('payment_status', ''));

        $sql = 'SELECT o.order_number AS orderNumber, o.placed_at AS placedAt, o.customer_name AS customerName,
                       o.status, o.payment_status AS paymentStatus, o.currency,
                       COUNT(DISTINCT oi.id) AS itemCount,
                       COALESCE((SELECT SUM(unit_price * quantity - discount_amount) FROM order_items WHERE order_id=o.id),0)
                       + COALESCE((SELECT SUM(CASE WHEN adjustment_type IN (\'shipping\',\'tax\',\'fee\') THEN amount ELSE 0 END) FROM order_adjustments WHERE order_id=o.id),0)
                       - COALESCE((SELECT SUM(CASE WHEN adjustment_type=\'discount\' THEN amount ELSE 0 END) FROM order_adjustments WHERE order_id=o.id),0) AS grandTotal
                FROM orders o LEFT JOIN order_items oi ON oi.order_id=o.id WHERE 1=1';
        $params = [];
        if ($from !== null) { $sql .= ' AND o.placed_at>=:from_date'; $params['from_date'] = $from . ' 00:00:00'; }
        if ($to !== null) { $sql .= ' AND o.placed_at<=:to_date'; $params['to_date'] = $to . ' 23:59:59'; }
        if ($status !== '') { $sql .= ' AND o.status=:status'; $params['status'] = $status; }
        if ($paymentStatus !== '') { $sql .= ' AND o.payment_status=:payment_status'; $params['payment_status'] = $paymentStatus; }
        $sql .= ' GROUP BY o.id,o.order_number,o.placed_at,o.customer_name,o.status,o.payment_status,o.currency ORDER BY o.placed_at DESC LIMIT 5000';

        $statement = $this->db->pdo()->prepare($sql);
        $statement->execute($params);

        return $statement->fetchAll();
    }

    private function dateFilter(mixed $value): ?string
    {
        if (!is_string($value) || $value === '') return null;
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $value);

        return $date && $date->format('Y-m-d') === $value ? $value : null;
    }

    private function filename(string $kind, string $orderNumber): string
    {
        $safe = preg_replace('/[^A-Za-z0-9_-]+/', '-', $orderNumber) ?: 'order';

        return 'ragize-' . $kind . '-' . $safe . '.pdf';
    }
}
