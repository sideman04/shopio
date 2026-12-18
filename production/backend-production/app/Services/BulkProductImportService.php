<?php

declare(strict_types=1);

namespace Shopio\Services;

use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Support\Logger;
use Shopio\Validators\CatalogValidator;

final class BulkProductImportService
{
    private const MAX_FILE_BYTES = 10 * 1024 * 1024;
    private const MAX_PRODUCTS = 20;

    public function __construct(
        private readonly Database $db,
        private readonly ProductService $products,
    ) {
    }

    /**
     * Create products independently so a failure in one row does not roll back
     * another product that was already created.
     *
     * @param array<string,mixed> $body
     * @return array<string,mixed>
     */
    public function createBatch(AuthenticatedUser $auth, array $body, Request $request): array
    {
        $sellerId = $auth->sellerId;
        if ($sellerId === null) {
            throw new AuthorizationException('An approved seller account is required.');
        }

        $items = $body['products'] ?? null;
        if (!is_array($items) || $items === []) {
            throw new ValidationException(['products' => ['At least one product is required.']]);
        }
        if (count($items) > self::MAX_PRODUCTS) {
            throw new ValidationException(['products' => ['Submit no more than 20 products at once.']]);
        }

        $results = [];
        $successful = 0;
        $rejected = 0;
        $seenSkus = [];

        foreach (array_values($items) as $index => $rawItem) {
            $reference = is_array($rawItem)
                ? trim((string) ($rawItem['clientReference'] ?? $rawItem['client_reference'] ?? ''))
                : '';
            $reference = $reference !== '' ? $reference : 'product-' . ($index + 1);

            if (!is_array($rawItem)) {
                $rejected++;
                $results[] = ['reference' => $reference, 'status' => 'rejected', 'errors' => ['Product data is invalid.']];
                continue;
            }

            try {
                // Weight is not a field in the seller product form. Ignore it on
                // bulk requests even though the shared variant validator supports it.
                if (is_array($rawItem['variants'] ?? null)) {
                    foreach ($rawItem['variants'] as $variantIndex => $variant) {
                        if (is_array($variant)) {
                            unset($rawItem['variants'][$variantIndex]['weight_grams']);
                        }
                    }
                }

                $data = CatalogValidator::productCreate($rawItem);
                $this->validateProductFormRequirements($data);

                foreach ($data['variants'] as $variant) {
                    $sku = trim((string) ($variant['sku'] ?? ''));
                    if ($sku !== '' && isset($seenSkus[$sku])) {
                        throw new ValidationException(['sku' => ['This SKU is used more than once in this upload.']]);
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
            } catch (ValidationException $error) {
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
                    'errors' => ['product' => ['The product could not be created. Please try again or contact support.']],
                ];
                Logger::instance()->error('Bulk product create failed', [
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
        $productsSheet = $spreadsheet->getActiveSheet();
        $productsSheet->setTitle('Products');

        $headers = [
            'name (required)',
            'category (required)',
            'price (required)',
            'stock (required)',
            'image_urls (required)',
            'brand (optional)',
            'condition_type (optional)',
            'sku (optional)',
            'compare_at_price (optional)',
            'low_stock_threshold (optional)',
            'short_description (optional)',
            'description (optional)',
            'attributes (optional)',
        ];
        $productsSheet->fromArray($headers, null, 'A1');
        $productsSheet->fromArray([
            'Example product',
            'Furniture',
            10000,
            5,
            'https://example.com/product-image.jpg',
            'Example brand',
            'new',
            '',
            12000,
            5,
            'A short product summary',
            'Add a full product description here.',
            'Colour: Navy|Sand; Size: Single|Double',
        ], null, 'A2');
        $productsSheet->getStyle('A1:M1')->applyFromArray([
            'font' => ['bold' => true, 'color' => ['rgb' => 'FFFFFF']],
            'fill' => ['fillType' => 'solid', 'startColor' => ['rgb' => '202B31']],
        ]);
        $productsSheet->setAutoFilter('A1:M2');
        $productsSheet->freezePane('A2');
        foreach (range('A', 'M') as $column) {
            $productsSheet->getColumnDimension($column)->setAutoSize(true);
        }

        $instructions = $spreadsheet->createSheet();
        $instructions->setTitle('Instructions');
        $instructions->fromArray([
            ['RAGIZE PRODUCT UPLOAD'],
            ['Use the Products sheet for up to 20 products. Keep the column headers unchanged.'],
            ['Required: name (at least 3 characters), active category name, price of at least 1 TZS, stock quantity, and one or more image URLs.'],
            ['Optional: brand, condition_type (new, used or refurbished), SKU, compare_at_price, low_stock_threshold, short_description, description and attributes.'],
            ['Leave SKU blank to use the same automatic SKU behavior as single-product creation.'],
            ['Separate multiple image URLs with a semicolon (;). Each URL must be a valid http(s) URL.'],
            ['Enter attributes as Name: Value1|Value2; Other name: Value1|Value2. Variants share the entered price and stock is divided across them.'],
            ['The short description is limited to 200 characters. A compare-at price must be greater than the product price.'],
            ['Files must be .xlsx or .csv and no larger than 10 MB. Uploading a file with errors will not submit any products.'],
        ]);
        $instructions->getStyle('A1')->getFont()->setBold(true)->setSize(16);
        $instructions->getColumnDimension('A')->setWidth(110);
        foreach (range(2, 9) as $row) {
            $instructions->getRowDimension($row)->setRowHeight(30);
            $instructions->getStyle("A{$row}")->getAlignment()->setWrapText(true);
        }

        $spreadsheet->setActiveSheetIndex(0);
        $writer = new Xlsx($spreadsheet);
        ob_start();
        $writer->save('php://output');
        $content = ob_get_clean();
        if (!is_string($content)) {
            throw new \RuntimeException('Unable to generate the product template.');
        }

        return $content;
    }

    /**
     * @param array<string,mixed>|null $file
     * @return array<string,mixed>
     */
    public function preview(AuthenticatedUser $auth, ?array $file): array
    {
        $sellerId = $auth->sellerId;
        if ($sellerId === null) {
            throw new AuthorizationException('An approved seller account is required.');
        }

        $validatedFile = $this->validateUpload($file);
        $rows = $this->readRows($validatedFile['tmp_name']);
        if ($rows === []) {
            throw new ValidationException(['file' => ['The file contains no product rows. Add at least one product below the header row.']]);
        }
        if (count($rows) > self::MAX_PRODUCTS) {
            throw new ValidationException(['file' => ['Upload no more than 20 products at a time. Split larger files into smaller uploads.']]);
        }

        $preview = [];
        $validCount = 0;
        $seenSkus = [];
        $seenRows = [];

        foreach ($rows as $index => $row) {
            $rowNumber = (int) ($row['_row_number'] ?? ($index + 2));
            $errors = [];
            $addError = static function (string $field, string $message, string $suggestion) use (&$errors): void {
                $errors[] = ['field' => $field, 'message' => $message, 'suggestion' => $suggestion];
            };

            $name = trim((string) ($row['name'] ?? ''));
            $categoryName = trim((string) ($row['category'] ?? ''));
            $priceInput = trim((string) ($row['price'] ?? ''));
            $stockInput = trim((string) ($row['stock'] ?? ''));
            $sku = trim((string) ($row['sku'] ?? ''));
            $condition = trim((string) ($row['condition_type'] ?? '')) ?: 'new';
            $shortDescription = trim((string) ($row['short_description'] ?? ''));
            $description = trim((string) ($row['description'] ?? ''));
            $brand = trim((string) ($row['brand'] ?? ''));
            $imageUrls = array_values(array_filter(
                array_map('trim', explode(';', (string) ($row['image_urls'] ?? ''))),
                static fn (string $url): bool => $url !== '',
            ));

            $duplicateData = $row;
            unset($duplicateData['_row_number']);
            $duplicateKey = hash('sha256', json_encode($duplicateData, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?: '');
            if (isset($seenRows[$duplicateKey])) {
                $addError('row', 'This row duplicates another product in the file.', 'Remove the duplicate row or change its product information.');
            } else {
                $seenRows[$duplicateKey] = true;
            }

            $category = null;
            if ($categoryName !== '') {
                $category = $this->db->selectOne(
                    "SELECT id, name FROM categories WHERE name = :name AND status = 'active' LIMIT 1",
                    ['name' => $categoryName],
                );
            }
            if ($name === '') {
                $addError('name', 'Product name is required.', 'Enter the same product name you would use on the single-product form.');
            } elseif (mb_strlen($name) < 3 || mb_strlen($name) > 200) {
                $addError('name', 'Product name must be between 3 and 200 characters.', 'Use a name between 3 and 200 characters.');
            }
            if ($categoryName === '') {
                $addError('category', 'Category is required.', 'Enter the exact name of an active category.');
            } elseif ($category === null) {
                $addError('category', 'The category was not found or is inactive.', 'Choose an active category name from the seller product form.');
            }

            $priceValid = is_numeric($priceInput) && (float) $priceInput >= 1 && (float) $priceInput <= 99999999999;
            if (!$priceValid) {
                $addError('price', 'Price must be at least 1 TZS.', 'Enter a price of 1 TZS or more without a currency symbol.');
            }
            $stockValid = preg_match('/^\d+$/', $stockInput) === 1 && (float) $stockInput <= 100000000;
            if (!$stockValid) {
                $addError('stock', 'Stock must be a whole number from 0 to 100,000,000.', 'Enter a non-negative whole number.');
            }
            if ($sku !== '' && (mb_strlen($sku) > 100 || preg_match('/^[A-Za-z0-9._-]+$/', $sku) !== 1)) {
                $addError('sku', 'SKU may contain only letters, numbers, dots, underscores and hyphens (up to 100 characters).', 'Leave SKU blank or enter a valid SKU.');
            }
            if ($shortDescription !== '' && mb_strlen($shortDescription) > 200) {
                $addError('short_description', 'Short description must be 200 characters or fewer.', 'Shorten the summary to 200 characters or less.');
            }
            if (mb_strlen($description) > 20000) {
                $addError('description', 'Description must be 20,000 characters or fewer.', 'Shorten the description before uploading.');
            }
            if ($brand !== '' && mb_strlen($brand) > 120) {
                $addError('brand', 'Brand must be 120 characters or fewer.', 'Shorten the brand name or leave it blank.');
            }
            if (!in_array($condition, ['new', 'used', 'refurbished'], true)) {
                $addError('condition_type', 'Condition must be new, used or refurbished.', 'Choose new, used or refurbished.');
            }
            if ($imageUrls === []) {
                $addError('image_urls', 'At least one product image URL is required.', 'Add one or more valid image URLs separated with semicolons.');
            } elseif (count($imageUrls) > 20) {
                $addError('image_urls', 'A product can have no more than 20 images.', 'Remove extra image URLs.');
            }

            $compareAtInput = trim((string) ($row['compare_at_price'] ?? ''));
            $compareAt = null;
            if ($compareAtInput !== '') {
                if (!is_numeric($compareAtInput) || !$priceValid || (float) $compareAtInput <= (float) $priceInput) {
                    $addError('compare_at_price', 'Compare-at price must be greater than the product price.', 'Enter a higher amount or leave this optional field blank.');
                } else {
                    $compareAt = (float) $compareAtInput;
                }
            }

            $thresholdInput = trim((string) ($row['low_stock_threshold'] ?? ''));
            $threshold = 5;
            if ($thresholdInput !== '') {
                if (preg_match('/^\d+$/', $thresholdInput) !== 1 || (float) $thresholdInput > 100000000) {
                    $addError('low_stock_threshold', 'Low-stock threshold must be a whole number from 0 to 100,000,000.', 'Enter a non-negative whole number or leave it blank for the default.');
                } else {
                    $threshold = (int) $thresholdInput;
                }
            }

            $optionTypes = [];
            try {
                $optionTypes = $this->parseAttributes((string) ($row['attributes'] ?? ''));
            } catch (ValidationException $error) {
                foreach ($error->errors() as $messages) {
                    foreach ($messages as $message) {
                        $addError('attributes', $message, 'Use Name: Value1|Value2; Other name: Value1|Value2, or leave this field blank.');
                    }
                }
            }

            $combinations = [[]];
            $tooManyVariants = false;
            foreach ($optionTypes as $option) {
                $expanded = [];
                foreach ($combinations as $combination) {
                    foreach ($option['values'] as $value) {
                        $expanded[] = $combination + [$option['name'] => $value];
                        if (count($expanded) > 50) {
                            $tooManyVariants = true;
                            break 2;
                        }
                    }
                }
                $combinations = $expanded;
            }
            if ($tooManyVariants) {
                $addError('attributes', 'This product would create more than 50 variants.', 'Reduce the number of attribute value combinations.');
                $combinations = [[]];
            }

            $product = [
                'name' => $name,
                'category_id' => $category === null ? null : (int) $category['id'],
                'brand' => $brand !== '' ? $brand : null,
                'short_description' => $shortDescription !== '' ? $shortDescription : null,
                'description' => $description !== '' ? $description : null,
                'condition_type' => $condition,
                'variants' => [],
                'images' => [],
            ];
            $basePrice = $priceValid ? (float) $priceInput : 0;
            $totalStock = $stockValid ? (int) $stockInput : 0;
            $perVariantStock = count($combinations) > 0 ? intdiv($totalStock, count($combinations)) : 0;
            $remainder = count($combinations) > 0 ? $totalStock % count($combinations) : 0;
            foreach ($combinations as $variantIndex => $options) {
                $variantSku = $sku;
                if ($variantSku !== '' && count($combinations) > 1) {
                    $variantSku .= '-' . ($variantIndex + 1);
                }
                $variant = [
                    'variant_name' => implode(' / ', array_values($options)) ?: 'Default',
                    'price' => $basePrice,
                    'compare_at_price' => $compareAt,
                    'stock' => $perVariantStock + ($variantIndex < $remainder ? 1 : 0),
                    'low_stock_threshold' => $threshold,
                    'is_default' => $variantIndex === 0,
                    'is_active' => true,
                    'options' => $options,
                ];
                if ($variantSku !== '') {
                    $variant['sku'] = $variantSku;
                }
                $product['variants'][] = $variant;
            }
            foreach ($imageUrls as $imageIndex => $imageUrl) {
                $product['images'][] = [
                    'image_url' => $imageUrl,
                    'alt_text' => $name,
                    'sort_order' => $imageIndex,
                    'is_primary' => $imageIndex === 0,
                ];
            }

            try {
                $product = CatalogValidator::productCreate($product);
            } catch (ValidationException $error) {
                foreach ($error->errors() as $field => $messages) {
                    foreach ($messages as $message) {
                        $addError((string) $field, $message, 'Update this value to match the single-product form requirements.');
                    }
                }
            }

            foreach ($product['variants'] as $variant) {
                $variantSku = trim((string) ($variant['sku'] ?? ''));
                if ($variantSku === '') {
                    continue;
                }
                if (isset($seenSkus[$variantSku])) {
                    $addError('sku', 'This SKU is used more than once in the upload.', 'Use a unique SKU for each product or leave it blank.');
                } elseif ($this->db->scalar('SELECT COUNT(*) FROM product_variants WHERE sku = :sku', ['sku' => $variantSku]) > 0) {
                    $addError('sku', 'This SKU is already in use.', 'Enter a different SKU or leave it blank.');
                }
                $seenSkus[$variantSku] = true;
            }

            $isValid = $errors === [];
            if ($isValid) {
                $validCount++;
            }
            $rowPreview = [
                'row' => $rowNumber,
                'data' => [
                    'name' => $name,
                    'category' => $category === null ? $categoryName : (string) $category['name'],
                    'price' => $priceInput,
                    'stock' => $stockInput,
                    'sku' => $sku !== '' ? $sku : null,
                ],
                'valid' => $isValid,
                'errors' => $errors,
            ];
            $preview[] = $rowPreview + ['product' => $product];
        }

        $storedName = preg_replace('/[^A-Za-z0-9._-]+/', '_', basename($validatedFile['name'])) ?: 'products-upload';
        $storedPreview = array_map(static function (array $item): array {
            unset($item['product']);
            return $item;
        }, $preview);
        $summary = json_encode(['preview' => $preview], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if (!is_string($summary)) {
            throw new \RuntimeException('Unable to save the product upload preview.');
        }
        $this->db->execute(
            'INSERT INTO bulk_product_imports (seller_id,filename,status,total_rows,valid_rows,invalid_rows,error_summary)
             VALUES (:seller_id,:filename,\'preview\',:total_rows,:valid_rows,:invalid_rows,:summary)',
            [
                'seller_id' => $sellerId,
                'filename' => substr($storedName, 0, 255),
                'total_rows' => count($preview),
                'valid_rows' => $validCount,
                'invalid_rows' => count($preview) - $validCount,
                'summary' => $summary,
            ],
        );

        return [
            'importId' => (int) $this->db->lastInsertId(),
            'totalRows' => count($preview),
            'validRows' => $validCount,
            'invalidRows' => count($preview) - $validCount,
            'preview' => $storedPreview,
        ];
    }

    /** @return array<string,mixed> */
    public function confirm(AuthenticatedUser $auth, int $importId, Request $request): array
    {
        $sellerId = $auth->sellerId;
        if ($sellerId === null) {
            throw new AuthorizationException('An approved seller account is required.');
        }
        $import = $this->db->selectOne(
            'SELECT * FROM bulk_product_imports WHERE id = :id AND seller_id = :seller_id LIMIT 1',
            ['id' => $importId, 'seller_id' => $sellerId],
        );
        if ($import === null) {
            throw new \Shopio\Exceptions\NotFoundException('The requested bulk import does not exist.');
        }

        $summary = json_decode((string) ($import['error_summary'] ?? ''), true);
        if (!is_array($summary)) {
            throw new ValidationException(['file' => ['The saved product preview is unavailable. Upload the file again.']]);
        }
        if (($import['status'] ?? '') === 'completed' && is_array($summary['results'] ?? null)) {
            return $summary['results'];
        }
        if (($import['status'] ?? '') !== 'preview') {
            throw new ConflictException('This upload has already been submitted or is being processed.');
        }
        if ((int) ($import['invalid_rows'] ?? 0) > 0) {
            throw new ValidationException(['file' => ['Correct all product rows with errors and upload the file again before submitting.']]);
        }
        $preview = $summary['preview'] ?? null;
        if (!is_array($preview) || $preview === []) {
            throw new ValidationException(['file' => ['The saved product preview is empty. Upload the file again.']]);
        }

        $claimed = $this->db->execute(
            "UPDATE bulk_product_imports SET status = 'processing' WHERE id = :id AND seller_id = :seller_id AND status = 'preview'",
            ['id' => $importId, 'seller_id' => $sellerId],
        );
        if ($claimed->rowCount() !== 1) {
            throw new ConflictException('This upload has already been submitted or is being processed.');
        }

        $products = [];
        foreach ($preview as $index => $item) {
            if (!is_array($item) || !is_array($item['product'] ?? null)) {
                throw new ValidationException(['file' => ['A saved product row is invalid. Upload the file again.']]);
            }
            $product = $item['product'];
            $product['clientReference'] = 'row-' . (int) ($item['row'] ?? ($index + 2));
            $products[] = $product;
        }

        $batch = $this->createBatch($auth, ['products' => $products], $request);
        $results = [];
        foreach ($batch['results'] as $index => $result) {
            $previewItem = $preview[$index] ?? [];
            $results[] = [
                'row' => (int) ($previewItem['row'] ?? ($index + 2)),
                'name' => (string) ($previewItem['data']['name'] ?? 'Product'),
                'status' => $result['status'],
                'productId' => $result['productId'] ?? null,
                'productStatus' => $result['product']['status'] ?? null,
                'errors' => $result['errors'] ?? [],
            ];
        }

        $resultSummary = [
            'importId' => $importId,
            'totalRows' => count($results),
            'successful' => (int) $batch['successful'],
            'failed' => (int) $batch['rejected'],
            'results' => $results,
        ];
        $finalSummary = json_encode(['preview' => $preview, 'results' => $resultSummary], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if (!is_string($finalSummary)) {
            throw new \RuntimeException('Unable to save product upload results.');
        }
        $this->db->execute(
            "UPDATE bulk_product_imports SET status = 'completed', imported_rows = :imported, error_summary = :summary WHERE id = :id AND seller_id = :seller_id AND status = 'processing'",
            [
                'imported' => (int) $batch['successful'],
                'summary' => $finalSummary,
                'id' => $importId,
                'seller_id' => $sellerId,
            ],
        );

        return $resultSummary;
    }

    /**
     * @return list<array<string,mixed>>
     */
    private function readRows(string $path): array
    {
        try {
            $spreadsheet = IOFactory::load($path);
        } catch (\PhpOffice\PhpSpreadsheet\Exception $error) {
            throw new ValidationException(['file' => ['The file could not be read as a valid CSV or XLSX spreadsheet. Check the file and try again.']]);
        }
        $worksheet = $spreadsheet->getSheetByName('Products') ?? $spreadsheet->getActiveSheet();
        $rows = $worksheet->toArray(null, false, false, true);
        $headerRow = $rows[1] ?? [];
        $headers = [];
        foreach ($headerRow as $column => $value) {
            $header = strtolower(trim((string) $value));
            $header = ltrim($header, "\xEF\xBB\xBF");
            $header = preg_replace('/\s*\((?:required|optional)\)\s*$/i', '', $header) ?? $header;
            $header = preg_replace('/[\s-]+/', '_', $header) ?? $header;
            if ($header === '') {
                continue;
            }
            if (isset($headers[$header])) {
                throw new ValidationException(['columns' => ['The file contains a duplicate "' . $header . '" column. Keep each product field in one column.']]);
            }
            $headers[$header] = $column;
        }

        $requiredHeaders = ['name', 'category', 'price', 'stock', 'image_urls'];
        $missing = array_values(array_diff($requiredHeaders, array_keys($headers)));
        if ($missing !== []) {
            throw new ValidationException([
                'columns' => ['Required column(s) missing: ' . implode(', ', $missing) . '. Download the product template and keep its column names unchanged.'],
            ]);
        }

        $knownHeaders = [
            'name', 'category', 'price', 'stock', 'image_urls', 'brand',
            'condition_type', 'sku', 'compare_at_price', 'low_stock_threshold',
            'short_description', 'description', 'attributes',
        ];
        $unrecognized = array_values(array_diff(array_keys($headers), [...$knownHeaders, 'weight', 'weight_grams']));
        if ($unrecognized !== []) {
            throw new ValidationException([
                'columns' => ['Unrecognized column(s): ' . implode(', ', $unrecognized) . '. Use the downloaded template column names.'],
            ]);
        }
        $productRows = [];
        foreach ($rows as $rowIndex => $cells) {
            if ($rowIndex === 1) {
                continue;
            }
            $record = [];
            foreach ($knownHeaders as $header) {
                $column = $headers[$header] ?? null;
                $record[$header] = $column === null ? '' : trim((string) ($cells[$column] ?? ''));
            }
            if (implode('', $record) === '') {
                continue;
            }
            $record['_row_number'] = (int) $rowIndex;
            $productRows[] = $record;
            if (count($productRows) > self::MAX_PRODUCTS) {
                throw new ValidationException(['file' => ['Upload no more than 20 products at a time. Split larger files into smaller uploads.']]);
            }
        }

        return $productRows;
    }

    /** @return list<array{name:string,values:list<string>}> */
    private function parseAttributes(string $value): array
    {
        if (trim($value) === '') {
            return [];
        }

        $options = [];
        foreach (explode(';', $value) as $definition) {
            $parts = preg_split('/\s*:\s*|\s*=\s*/', trim($definition), 2);
            if (!is_array($parts) || count($parts) !== 2) {
                throw new ValidationException(['attributes' => ['Each attribute must use the format Name: Value1|Value2.']]);
            }
            $name = trim($parts[0]);
            $values = array_values(array_filter(
                array_map('trim', explode('|', $parts[1])),
                static fn (string $item): bool => $item !== '',
            ));
            if ($name === '' || $values === []) {
                throw new ValidationException(['attributes' => ['Each attribute needs a name and at least one value.']]);
            }
            $options[] = ['name' => $name, 'values' => $values];
        }

        $validated = CatalogValidator::optionTypes(['option_types' => $options]);
        return $validated['option_types'];
    }

    /** @param array<string,mixed> $product */
    private function validateProductFormRequirements(array $product): void
    {
        $categoryId = $product['category_id'] ?? null;
        if ($categoryId === null || $categoryId === '') {
            throw new ValidationException(['category_id' => ['Choose a category.']]);
        }
        if ((int) $this->db->scalar(
            "SELECT COUNT(*) FROM categories WHERE id = :id AND status = 'active'",
            ['id' => (int) $categoryId],
        ) === 0) {
            throw new ValidationException(['category_id' => ['The selected category does not exist or is inactive.']]);
        }

        if (empty($product['images'])) {
            throw new ValidationException(['images' => ['Add at least one product image.']]);
        }
        if (empty($product['variants'])) {
            throw new ValidationException(['variants' => ['At least one product variant is required.']]);
        }
        if (mb_strlen((string) ($product['short_description'] ?? '')) > 200) {
            throw new ValidationException(['short_description' => ['Short description must be 200 characters or fewer.']]);
        }

        foreach ($product['variants'] as $index => $variant) {
            if (!is_array($variant)) {
                throw new ValidationException(["variants.{$index}" => ['Variant data is invalid.']]);
            }
            if ((float) ($variant['price'] ?? 0) < 1) {
                throw new ValidationException(["variants.{$index}.price" => ['Price must be at least 1 TZS.']]);
            }
            if (!array_key_exists('stock', $variant)) {
                throw new ValidationException(["variants.{$index}.stock" => ['Stock quantity is required.']]);
            }
            if (
                isset($variant['compare_at_price'])
                && (float) $variant['compare_at_price'] <= (float) $variant['price']
            ) {
                throw new ValidationException(["variants.{$index}.compare_at_price" => ['Compare-at price must be higher than the price.']]);
            }
        }
    }

    /**
     * @param array<string,mixed>|null $file
     * @return array{tmp_name:string,name:string}
     */
    private function validateUpload(?array $file): array
    {
        $uploadError = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($file === null || $uploadError !== UPLOAD_ERR_OK) {
            $message = match ($uploadError) {
                UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'The uploaded file is larger than the server limit.',
                UPLOAD_ERR_PARTIAL => 'The file upload was interrupted. Try uploading it again.',
                UPLOAD_ERR_NO_FILE => 'Choose a CSV or XLSX file to upload.',
                default => 'The file upload failed. Try again.',
            };
            throw new ValidationException(['file' => [$message]]);
        }

        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0) {
            throw new ValidationException(['file' => ['The selected file is empty. Add product rows and try again.']]);
        }
        if ($size > self::MAX_FILE_BYTES) {
            throw new ValidationException(['file' => ['The file must be no larger than 10 MB.']]);
        }

        $tmp = (string) ($file['tmp_name'] ?? '');
        $name = basename((string) ($file['name'] ?? ''));
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if (!in_array($extension, ['csv', 'xlsx'], true) || $tmp === '' || !is_file($tmp) || !is_readable($tmp)) {
            throw new ValidationException(['file' => ['Choose a readable .csv or .xlsx spreadsheet.']]);
        }

        $mime = mime_content_type($tmp) ?: '';
        $allowedMimes = $extension === 'xlsx'
            ? ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/x-zip-compressed', 'application/octet-stream']
            : ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel', 'application/octet-stream'];
        if (!in_array($mime, $allowedMimes, true)) {
            throw new ValidationException(['file' => ['The file contents do not match a supported CSV or XLSX spreadsheet.']]);
        }

        try {
            $readerType = IOFactory::identify($tmp);
        } catch (\PhpOffice\PhpSpreadsheet\Reader\Exception $error) {
            throw new ValidationException(['file' => ['The file could not be identified as a valid CSV or XLSX spreadsheet.']]);
        }
        if (($extension === 'xlsx' && $readerType !== 'Xlsx') || ($extension === 'csv' && $readerType !== 'Csv')) {
            throw new ValidationException(['file' => ['The file extension does not match the spreadsheet format.']]);
        }

        return ['tmp_name' => $tmp, 'name' => $name !== '' ? $name : 'products-upload.' . $extension];
    }
}
