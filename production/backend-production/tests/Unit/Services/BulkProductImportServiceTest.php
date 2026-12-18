<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use PHPUnit\Framework\TestCase;
use ReflectionClass;
use ReflectionMethod;
use Shopio\Exceptions\ValidationException;
use Shopio\Services\BulkProductImportService;
use Shopio\Validators\CatalogValidator;

final class BulkProductImportServiceTest extends TestCase
{
    public function test_template_marks_optional_sku_and_omits_weight(): void
    {
        $service = $this->serviceWithoutDependencies();
        $path = $this->temporaryFile();

        try {
            file_put_contents($path, $service->template());
            $spreadsheet = IOFactory::load($path);
            $products = $spreadsheet->getSheetByName('Products');
            self::assertNotNull($products);
            $headers = array_map('strtolower', $products->rangeToArray('A1:M1', null, true, true, false)[0]);

            self::assertContains('sku (optional)', $headers);
            self::assertNotContains('sku (required)', $headers);
            self::assertNotContains('weight', $headers);
            self::assertSame('Example product', $products->getCell('A2')->getValue());
            self::assertNotNull($spreadsheet->getSheetByName('Instructions'));
        } finally {
            @unlink($path);
        }
    }

    public function test_csv_parser_keeps_empty_sku_and_ignores_weight_column(): void
    {
        $path = $this->temporaryFile();
        file_put_contents(
            $path,
            "name (required),category (required),price (required),stock (required),image_urls (required),sku (optional),Weight\n"
                . "\"Dining table\",Furniture,25000,4,https://example.com/table.jpg,,900\n"
                . "Wood chair,Furniture,15000,2,https://example.com/chair.jpg,,750\n",
        );

        try {
            $rows = $this->readRows($path);
            self::assertCount(2, $rows);
            self::assertSame('Dining table', $rows[0]['name']);
            self::assertSame('', $rows[0]['sku']);
            self::assertSame('', $rows[1]['sku']);
            self::assertArrayNotHasKey('weight', $rows[0]);
            self::assertSame('https://example.com/table.jpg', $rows[0]['image_urls']);
        } finally {
            @unlink($path);
        }

    }

    public function test_csv_parser_preserves_source_row_numbers_after_blank_rows(): void
    {
        $path = $this->temporaryFile();
        file_put_contents(
            $path,
            "\xEF\xBB\xBFname (required),category (required),price (required),stock (required),image_urls (required)\n"
                . "Wood chair,Furniture,15000,2,https://example.com/chair.jpg\n"
                . ",,,,\n"
                . "Glass vase,Home decor,9000,1,https://example.com/vase.jpg\n",
        );

        try {
            $rows = $this->readRows($path);
            self::assertCount(2, $rows);
            self::assertSame(2, $rows[0]['_row_number']);
            self::assertSame(4, $rows[1]['_row_number']);
        } finally {
            @unlink($path);
        }
    }

    public function test_xlsx_parser_accepts_optional_sku_and_multiple_categories(): void
    {
        $path = $this->temporaryFile();
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->fromArray([
            ['name (required)', 'category (required)', 'price (required)', 'stock (required)', 'image_urls (required)', 'sku (optional)'],
            ['Wood chair', 'Furniture', 15000, 2, 'https://example.com/chair.jpg', ''],
            ['Glass vase', 'Home decor', 9000, 1, 'https://example.com/vase.jpg', 'VASE-1'],
        ]);
        (new Xlsx($spreadsheet))->save($path);

        try {
            $rows = $this->readRows($path);
            self::assertCount(2, $rows);
            self::assertSame('', $rows[0]['sku']);
            self::assertSame('VASE-1', $rows[1]['sku']);
            self::assertSame('Home decor', $rows[1]['category']);
        } finally {
            @unlink($path);
        }
    }

    public function test_parser_reports_missing_required_columns(): void
    {
        $path = $this->temporaryFile();
        file_put_contents($path, "name,category,price,stock\nProduct,Furniture,10,1\n");

        try {
            $this->expectException(ValidationException::class);
            $this->readRows($path);
        } finally {
            @unlink($path);
        }
    }

    public function test_shared_product_validator_accepts_products_with_or_without_sku(): void
    {
        $base = [
            'name' => 'Wood chair',
            'category_id' => 1,
            'variants' => [['price' => 15000, 'stock' => 2]],
            'images' => [['image_url' => 'https://example.com/chair.jpg']],
        ];

        $withoutSku = CatalogValidator::productCreate($base);
        $withSku = CatalogValidator::productCreate([
            ...$base,
            'variants' => [['sku' => 'CHAIR-01', 'price' => 15000, 'stock' => 2]],
        ]);

        self::assertCount(1, $withoutSku['variants']);
        self::assertCount(1, $withSku['variants']);
        self::assertSame('CHAIR-01', $withSku['variants'][0]['sku']);
    }

    private function serviceWithoutDependencies(): BulkProductImportService
    {
        $reflection = new ReflectionClass(BulkProductImportService::class);
        return $reflection->newInstanceWithoutConstructor();
    }

    /** @return list<array<string,mixed>> */
    private function readRows(string $path): array
    {
        $service = $this->serviceWithoutDependencies();
        $method = new ReflectionMethod($service, 'readRows');
        return $method->invoke($service, $path);
    }

    private function temporaryFile(): string
    {
        $path = tempnam(sys_get_temp_dir(), 'ragize-bulk-');
        self::assertIsString($path);
        return $path;
    }
}
