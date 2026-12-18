<?php

declare(strict_types=1);

namespace Shopio\Services;

use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\ValidationException;
use Shopio\Support\Str;
use Shopio\Http\Request;
use Shopio\Validators\CatalogValidator;

final class BulkProductImportService
{
    public function __construct(
        private readonly Database $db,
        private readonly ProductService $products,
    )
    {
    }

    /**
     * Create up to 20 products independently while preserving partial-success reporting.
     *
     * @param array<string,mixed> $body
     * @return array<string,mixed>
     */
    public function createBatch(AuthenticatedUser $auth, array $body, Request $request): array
    {
        $sellerId = $auth->sellerId;
        if ($sellerId === null) {
            throw new \Shopio\Exceptions\AuthorizationException('An approved seller account is required.');
        }

        $items = $body['products'] ?? null;
        if (!is_array($items) || count($items) === 0) {
            throw new ValidationException(['products' => ['At least one product is required.']]);
        }
        if (count($items) > 20) {
            throw new ValidationException(['products' => ['Submit no more than 20 products at once.']]);
        }

        $results = [];
        $successful = 0;
        $rejected = 0;
        $seenSkus = [];

        foreach (array_values($items) as $index => $rawItem) {
            $reference = trim((string) (($rawItem['clientReference'] ?? $rawItem['client_reference'] ?? '')));
            $reference = $reference !== '' ? $reference : 'product-' . ($index + 1);

            if (!is_array($rawItem)) {
                $rejected++;
                $results[] = ['reference' => $reference, 'status' => 'rejected', 'errors' => ['Product data is invalid.']];
                continue;
            }

            try {
                $data = CatalogValidator::productCreate($rawItem);
                foreach ($data['variants'] ?? [] as $variant) {
                    $sku = trim((string) ($variant['sku'] ?? ''));
                    if ($sku !== '' && isset($seenSkus[$sku])) {
                        throw new ValidationException(['variants' => ['Duplicate SKU "' . $sku . '" in this batch.']]);
                    }
                    if ($sku !== '') {
                        $seenSkus[$sku] = true;
                    }
                }

                $product = $this->products->create($auth, $data, $request);
                $product = $this->products->submitForReview($auth, (int) $product['id'], $request);
                $successful++;
                $results[] = [
                    'reference' => $reference,
                    'status' => 'pending_moderation',
                    'productId' => (int) $product['id'],
                    'product' => $product,
                ];
            } catch (\Shopio\Exceptions\ValidationException $error) {
                $rejected++;
                $results[] = [
                    'reference' => $reference,
                    'status' => 'rejected',
                    'errors' => $error->errors(),
                ];
            } catch (\Throwable $error) {
                $rejected++;
                $results[] = [
                    'reference' => $reference,
                    'status' => 'failed',
                    'errors' => ['The product could not be created.'],
                ];
                \Shopio\Support\Logger::instance()->error('Bulk product create failed', [
                    'seller_id' => $sellerId,
                    'reference' => $reference,
                    'error' => $error->getMessage(),
                ]);
            }
        }

        return [
            'batchSize' => count($items),
            'successful' => $successful,
            'rejected' => $rejected,
            'results' => $results,
        ];
    }

    public function template(): string
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Products');
        $sheet->fromArray(['name','category','brand','sku','price','compare_at_price','stock','short_description','condition_type','status'], null, 'A1');
        $sheet->fromArray(['Example Product','Furniture','Example Brand','SKU-001',10000,12000,5,'Short description','new','draft'], null, 'A2');
        $sheet->setAutoFilter('A1:K2');
        $sheet->freezePane('A2');
        foreach (range('A', 'K') as $column) $sheet->getColumnDimension($column)->setAutoSize(true);
        $writer = new Xlsx($spreadsheet);
        ob_start();
        $writer->save('php://output');
        return (string) ob_get_clean();
    }

    /** @param array<string,mixed>|null $file @return array<string,mixed> */
    public function preview(AuthenticatedUser $auth, ?array $file): array
    {
        $sellerId = $auth->sellerId;
        if ($sellerId === null) throw new \Shopio\Exceptions\AuthorizationException('An approved seller account is required.');
        $validated = $this->validateUpload($file);
        $rows = $this->readRows($validated['tmp_name']);
        $preview = [];
        $valid = 0;
        $seenSkus = [];

        foreach ($rows as $index => $row) {
            $errors = [];
            $name = trim((string) ($row['name'] ?? ''));
            $categoryName = trim((string) ($row['category'] ?? ''));
            $sku = trim((string) ($row['sku'] ?? ''));
            $price = is_numeric($row['price'] ?? null) ? (float) $row['price'] : -1;
            $stock = is_numeric($row['stock'] ?? null) ? (int) $row['stock'] : -1;
            $condition = trim((string) ($row['condition_type'] ?? 'new'));

            if (mb_strlen($name) < 3) $errors[] = 'Name must contain at least 3 characters.';
            if ($categoryName === '') $errors[] = 'Category is required.';
            elseif ($this->db->scalar("SELECT COUNT(*) FROM categories WHERE name=:name AND status='active'", ['name' => $categoryName]) === 0) $errors[] = 'Category does not exist or is inactive.';
            if ($sku === '') $errors[] = 'SKU is required.';
            elseif (isset($seenSkus[$sku]) || $this->db->scalar('SELECT COUNT(*) FROM product_variants WHERE sku=:sku', ['sku' => $sku]) > 0) $errors[] = 'Duplicate SKU.';
            if ($price < 0) $errors[] = 'Price must be zero or greater.';
            if ($stock < 0) $errors[] = 'Stock must be zero or greater.';
            if (!in_array($condition, ['new','used','refurbished'], true)) $errors[] = 'Invalid condition type.';

            if ($sku !== '') $seenSkus[$sku] = true;
            if ($errors === []) $valid++;
            $preview[] = ['row' => $index + 2, 'data' => $row, 'valid' => $errors === [], 'errors' => $errors];
        }

        $directory = dirname(__DIR__, 2) . '/storage/uploads/bulk';
        if (!is_dir($directory)) mkdir($directory, 0770, true);
        $storedName = 'bulk-' . $sellerId . '-' . gmdate('YmdHis') . '-' . Str::randomToken(8) . '.xlsx';
        $storedPath = $directory . '/' . $storedName;
        copy($validated['tmp_name'], $storedPath);

        $this->db->execute(
            'INSERT INTO bulk_product_imports (seller_id,filename,status,total_rows,valid_rows,invalid_rows,error_summary)
             VALUES (:seller_id,:filename,\'preview\',:total_rows,:valid_rows,:invalid_rows,:summary)',
            [
                'seller_id' => $sellerId,
                'filename' => $storedName,
                'total_rows' => count($preview),
                'valid_rows' => $valid,
                'invalid_rows' => count($preview) - $valid,
                'summary' => json_encode($preview, JSON_UNESCAPED_UNICODE),
            ],
        );

        return [
            'importId' => (int) $this->db->lastInsertId(),
            'totalRows' => count($preview),
            'validRows' => $valid,
            'invalidRows' => count($preview) - $valid,
            'preview' => $preview,
        ];
    }

    /** @return array<string,mixed> */
    public function confirm(AuthenticatedUser $auth, int $importId): array
    {
        $sellerId = $auth->sellerId;
        if ($sellerId === null) throw new \Shopio\Exceptions\AuthorizationException('An approved seller account is required.');
        $import = $this->db->selectOne('SELECT * FROM bulk_product_imports WHERE id=:id AND seller_id=:seller_id LIMIT 1', ['id' => $importId, 'seller_id' => $sellerId]);
        if ($import === null) throw new \Shopio\Exceptions\NotFoundException('The requested bulk import does not exist.');
        $preview = json_decode((string) ($import['error_summary'] ?? '{}'), true);
        if (!is_array($preview)) throw new ValidationException(['file' => ['The saved import preview is invalid.']]);

        $imported = 0;
        $this->db->transaction(function () use ($sellerId, $import, $preview, &$imported): void {
            foreach ($preview as $item) {
                if (!($item['valid'] ?? false)) continue;
                $row = $item['data'] ?? [];
                $name = trim((string) $row['name']);
                $categoryName = trim((string) $row['category']);
                $categoryId = (int) $this->db->scalar("SELECT id FROM categories WHERE name=:name AND status='active' LIMIT 1", ['name' => $categoryName]);
                $sku = trim((string) $row['sku']);
                if ($this->db->scalar('SELECT COUNT(*) FROM product_variants WHERE sku=:sku', ['sku' => $sku]) > 0) continue;

                $slugBase = strtolower(preg_replace('/[^a-z0-9]+/i', '-', $name) ?: 'product');
                $slug = trim($slugBase, '-') . '-' . strtolower(Str::randomToken(6));
                $this->db->execute(
                    'INSERT INTO products (seller_id,category_id,name,slug,short_description,description,brand,condition_type,status,currency)
                     VALUES (:seller_id,:category_id,:name,:slug,:short_description,NULL,:brand,:condition_type,\'pending_review\',\'TZS\')',
                    [
                        'seller_id' => $sellerId,
                        'category_id' => $categoryId ?: null,
                        'name' => $name,
                        'slug' => $slug,
                        'short_description' => trim((string) ($row['short_description'] ?? '')) ?: null,
                        'brand' => trim((string) ($row['brand'] ?? '')) ?: null,
                        'condition_type' => in_array($row['condition_type'] ?? 'new', ['new','used','refurbished'], true) ? $row['condition_type'] : 'new',
                    ],
                );
                $productId = (int) $this->db->lastInsertId();
                $this->db->execute(
                    'INSERT INTO product_variants (product_id,sku,variant_name,price,compare_at_price,is_default,is_active)
                     VALUES (:product_id,:sku,\'Default\',:price,:compare_at_price,1,1)',
                    [
                        'product_id' => $productId,
                        'sku' => $sku,
                        'price' => (float) $row['price'],
                        'compare_at_price' => is_numeric($row['compare_at_price'] ?? null) ? (float) $row['compare_at_price'] : null,
                    ],
                );
                $variantId = (int) $this->db->lastInsertId();
                $this->db->execute('UPDATE inventory SET quantity_on_hand=:stock WHERE variant_id=:variant_id', [
                    'stock' => (int) $row['stock'],
                    'variant_id' => $variantId,
                ]);
                $imported++;
            }
            $this->db->execute("UPDATE bulk_product_imports SET status='completed',imported_rows=:imported WHERE id=:id", ['imported' => $imported, 'id' => (int) $import['id']]);
        });

        return ['importId' => $importId, 'importedRows' => $imported];
    }

    /** @return list<array<string,mixed>> */
    private function readRows(string $path): array
    {
        $spreadsheet = IOFactory::load($path);
        $worksheet = $spreadsheet->getActiveSheet();
        $highestRow = $worksheet->getHighestDataRow();
        $headers = [];
        foreach ($worksheet->toArray(null, true, true, true) as $rowIndex => $row) {
            if ($rowIndex === 1) {
                foreach ($row as $column => $value) $headers[$column] = strtolower(trim((string) $value));
                continue;
            }
            $record = [];
            foreach ($row as $column => $value) {
                $header = $headers[$column] ?? '';
                if ($header !== '') $record[$header] = $value;
            }
            if (implode('', array_map('strval', $record)) !== '') $thisRows[] = $record;
        }
        return $thisRows ?? [];
    }

    /** @return array<string,mixed> */
    private function validateUpload(?array $file): array
    {
        if ($file === null || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            throw new ValidationException(['file' => ['A valid XLSX file is required.']]);
        }
        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0 || $size > 10 * 1024 * 1024) throw new ValidationException(['file' => ['The XLSX file must be between 1 byte and 10 MB.']]);
        $tmp = (string) ($file['tmp_name'] ?? '');
        $mime = @mime_content_type($tmp) ?: '';
        if (!in_array($mime, ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/zip','application/octet-stream'], true)) {
            throw new ValidationException(['file' => ['The uploaded file must be an XLSX spreadsheet.']]);
        }
        return ['tmp_name' => $tmp, 'name' => (string) ($file['name'] ?? 'products.xlsx')];
    }
}
