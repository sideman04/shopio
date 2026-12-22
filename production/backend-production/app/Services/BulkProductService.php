<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Support\Logger;
use Shopio\Validators\CatalogValidator;

final class BulkProductService
{
    private const MAX_PRODUCTS = 20;

    public function __construct(
        private readonly Database $db,
        private readonly ProductService $products,
    ) {
    }

    /**
     * @param array<string,mixed> $body
     * @return array<string,mixed>
     */
    public function createBatch(AuthenticatedUser $auth, array $body, Request $request): array
    {
        if ($auth->sellerId === null) {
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
        $seenReferences = [];

        foreach (array_values($items) as $index => $rawItem) {
            $referenceValue = is_array($rawItem)
                ? ($rawItem['clientReference'] ?? $rawItem['client_reference'] ?? '')
                : '';
            $reference = is_string($referenceValue) ? trim($referenceValue) : '';
            $reference = $reference !== '' ? $reference : 'product-' . ($index + 1);
            if (preg_match('/^[A-Za-z0-9._-]{1,120}$/', $reference) !== 1) {
                throw new ValidationException(['products' => ['Product references contain unsupported characters.']]);
            }
            if (isset($seenReferences[$reference])) {
                throw new ValidationException(['products' => ['Product references must be unique within a batch.']]);
            }
            $seenReferences[$reference] = true;

            if (!is_array($rawItem)) {
                $rejected++;
                $results[] = ['reference' => $reference, 'status' => 'rejected', 'productId' => null, 'errors' => ['Product data is invalid.']];
                continue;
            }

            try {
                if (is_array($rawItem['variants'] ?? null)) {
                    foreach ($rawItem['variants'] as $variantIndex => $variant) {
                        if (is_array($variant)) {
                            unset($rawItem['variants'][$variantIndex]['weight_grams']);
                        }
                    }
                }

                $categoryPath = trim((string) ($rawItem['category_path'] ?? ''));
                if (($rawItem['category_id'] ?? null) === null || $rawItem['category_id'] === '') {
                    if ($categoryPath !== '') {
                        $resolvedCategoryId = $this->resolveCategoryPath($categoryPath);
                        if ($resolvedCategoryId === null) {
                            throw new ValidationException([
                                'category_path' => ['The category path does not exist or contains an inactive category.'],
                            ]);
                        }
                        $rawItem['category_id'] = $resolvedCategoryId;
                    }
                }

                $data = CatalogValidator::productCreate($rawItem);
                $this->validateProductRequirements($data);

                foreach ($data['variants'] as $variant) {
                    $sku = trim((string) ($variant['sku'] ?? ''));
                    if ($sku !== '' && isset($seenSkus[$sku])) {
                        throw new ValidationException(['sku' => ['This SKU is used more than once in this batch.']]);
                    }
                    if ($sku !== '') {
                        $seenSkus[$sku] = true;
                    }
                }

                $product = $this->db->transaction(function () use ($auth, $data, $request): array {
                    $created = $this->products->create($auth, $data, $request);
                    return $this->products->submitForReview($auth, (int) $created['id'], $request);
                }, 1);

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
                    'productId' => null,
                    'errors' => $error->errors(),
                ];
            } catch (\Throwable $error) {
                $rejected++;
                $results[] = [
                    'reference' => $reference,
                    'status' => 'failed',
                    'productId' => null,
                    'errors' => ['product' => ['The product could not be created. Please try again or contact support.']],
                ];
                Logger::instance()->error('Bulk product create failed', [
                    'seller_id' => $auth->sellerId,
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

    /** @param array<string,mixed> $product */
    private function resolveCategoryPath(string $path): ?int
    {
        $parts = array_values(array_filter(array_map('trim', explode('/', $path)), static fn (string $part): bool => $part !== ''));
        if ($parts === []) {
            return null;
        }

        $parentId = null;
        $resolvedId = null;
        foreach ($parts as $slug) {
            $row = $this->db->selectOne(
                "SELECT id FROM categories
                 WHERE slug = :slug AND status = 'active'
                   AND " . ($parentId === null ? 'parent_id IS NULL' : 'parent_id = :parent_id') . '
                 LIMIT 1',
                $parentId === null ? ['slug' => $slug] : ['slug' => $slug, 'parent_id' => $parentId],
            );
            if ($row === null) {
                return null;
            }
            $resolvedId = (int) $row['id'];
            $parentId = $resolvedId;
        }

        return $resolvedId;
    }

    /** @param array<string,mixed> $product */
    private function validateProductRequirements(array $product): void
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
}