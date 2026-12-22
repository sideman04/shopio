<?php

declare(strict_types=1);

namespace Shopio\Repositories;

use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Services\RedisCacheService;

/**
 * Product categories (self-referencing tree).
 */
final class CategoryRepository extends Repository
{
    public function __construct(Database $db, private readonly ?RedisCacheService $cache = null)
    {
        parent::__construct($db);
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function publicList(?int $parentId = null): array
    {
        $sellerApproval = Config::bool('CATALOG_REQUIRE_APPROVED_SELLER', true)
            ? " AND s.verification_status = 'approved'"
            : '';
        $parentFilter = $parentId === null ? 'c.parent_id IS NULL' : 'c.parent_id = :parent_id';
        $params = $parentId === null ? [] : ['parent_id' => $parentId];

        return $this->db->select(
            "SELECT c.id, c.parent_id, c.name, c.slug, c.description, c.image_url, c.sort_order, c.status,
                    COALESCE(product_counts.product_count, 0) AS product_count
             FROM categories c
             LEFT JOIN (
                 SELECT p.category_id, COUNT(*) AS product_count
                 FROM products p
                 JOIN seller_profiles s ON s.id = p.seller_id
                 WHERE p.status = 'active' AND p.deleted_at IS NULL
                   AND s.status = 'active'{$sellerApproval}
                 GROUP BY p.category_id
             ) product_counts ON product_counts.category_id = c.id
             WHERE c.status = 'active' AND {$parentFilter}
             ORDER BY c.sort_order, c.name",
            $params,
        );
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function publicAll(): array
    {
        return $this->db->select(
            "SELECT id, parent_id, name, slug, description, image_url, sort_order, status
             FROM categories
             WHERE status = 'active'
             ORDER BY sort_order, name",
        );
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function allForAdmin(): array
    {
        return $this->db->select(
            "SELECT c.id, c.parent_id, c.name, c.slug, c.description, c.image_url, c.sort_order, c.status,
                    c.created_at, c.updated_at,
                    (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.deleted_at IS NULL) AS product_count
             FROM categories c
             ORDER BY c.sort_order, c.name",
        );
    }

    /**
     * @return array<string,mixed>|null
     */
    public function findById(int $id): ?array
    {
        return $this->db->selectOne(
            'SELECT id, parent_id, name, slug, description, image_url, sort_order, status, created_at, updated_at
             FROM categories WHERE id = :id LIMIT 1',
            ['id' => $id],
        );
    }

    /**
     * @return array<string,mixed>|null
     */
    public function findActiveByName(string $name): ?array
    {
        return $this->db->selectOne(
            "SELECT id, parent_id, name, slug, description, image_url, sort_order, status
             FROM categories WHERE name = :name AND status = 'active' LIMIT 1",
            ['name' => $name],
        );
    }

    public function findActiveBySlug(string $slug): ?array
    {
        return $this->db->selectOne(
            "SELECT id, parent_id, name, slug, description, image_url, sort_order, status
             FROM categories WHERE slug = :slug AND status = 'active' LIMIT 1",
            ['slug' => $slug],
        );
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function activeChildren(int $parentId): array
    {
        return $this->db->select(
            "SELECT id, parent_id, name, slug, description, image_url, sort_order, status
             FROM categories
             WHERE parent_id = :parent_id AND status = 'active'
             ORDER BY sort_order, name",
            ['parent_id' => $parentId],
        );
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function breadcrumb(int $categoryId): array
    {
        $rows = $this->db->select(
            "WITH RECURSIVE category_ancestors (id, parent_id) AS (
                 SELECT id, parent_id FROM categories WHERE id = :id AND status = 'active'
                 UNION
                 SELECT parent.id, parent.parent_id
                 FROM categories parent
                 JOIN category_ancestors child ON parent.id = child.parent_id
                 WHERE parent.status = 'active'
             )
             SELECT c.id, c.parent_id, c.name, c.slug, c.description, c.image_url, c.sort_order, c.status
             FROM category_ancestors ancestors
             JOIN categories c ON c.id = ancestors.id",
            ['id' => $categoryId],
        );

        $byId = [];
        foreach ($rows as $row) {
            $byId[(int) $row['id']] = $row;
        }

        $breadcrumb = [];
        $currentId = $categoryId;
        $seen = [];
        while (isset($byId[$currentId]) && !isset($seen[$currentId])) {
            $seen[$currentId] = true;
            $category = $byId[$currentId];
            array_unshift($breadcrumb, $category);
            $currentId = $category['parent_id'] === null ? 0 : (int) $category['parent_id'];
        }

        return $breadcrumb;
    }

    public function isDescendantOf(int $categoryId, int $possibleAncestorId): bool
    {
        return $this->db->scalar(
            "WITH RECURSIVE category_ancestors (id, parent_id) AS (
                 SELECT id, parent_id FROM categories WHERE id = :category_id
                 UNION
                 SELECT parent.id, parent.parent_id
                 FROM categories parent
                 JOIN category_ancestors child ON parent.id = child.parent_id
             )
             SELECT 1 FROM category_ancestors WHERE id = :ancestor_id LIMIT 1",
            ['category_id' => $categoryId, 'ancestor_id' => $possibleAncestorId],
        ) !== null;
    }

    public function resolvePath(string $path): ?array
    {
        $parts = array_values(array_filter(array_map('trim', explode('/', $path)), static fn (string $part): bool => $part !== ''));
        if ($parts === []) {
            return null;
        }

        $category = $this->findActiveBySlug((string) end($parts));
        if ($category === null) {
            return null;
        }

        $breadcrumb = $this->breadcrumb((int) $category['id']);
        if ($breadcrumb === [] || $breadcrumb[0]['parent_id'] !== null) {
            return null;
        }

        $resolvedPath = array_map(static fn (array $item): string => (string) $item['slug'], $breadcrumb);
        if (count($parts) > 1 && $resolvedPath !== $parts) {
            return null;
        }

        return $category;
    }

    public function matchesActivePath(int $categoryId, string $path): bool
    {
        $parts = explode('/', $path);
        if ($parts === [] || array_filter($parts, static fn (string $part): bool => preg_match('/^[1-9]\d*$/', $part) !== 1) !== []) {
            return false;
        }

        $ids = array_map('intval', $parts);
        $breadcrumb = $this->breadcrumb($categoryId);
        $actualIds = array_map(static fn (array $category): int => (int) $category['id'], $breadcrumb);

        return $actualIds === $ids && $ids !== [] && end($ids) === $categoryId;
    }

    public function slugExists(string $slug, ?int $exceptId = null): bool
    {
        $sql = 'SELECT 1 FROM categories WHERE slug = :slug';
        $params = ['slug' => $slug];

        if ($exceptId !== null) {
            $sql .= ' AND id <> :except';
            $params['except'] = $exceptId;
        }

        return $this->db->scalar($sql . ' LIMIT 1', $params) !== null;
    }

    public function exists(int $id): bool
    {
        return $this->db->scalar('SELECT 1 FROM categories WHERE id = :id LIMIT 1', ['id' => $id]) !== null;
    }

    public function create(array $data): int
    {
        $this->db->execute(
            'INSERT INTO categories (parent_id, name, slug, description, image_url, sort_order, status)
             VALUES (:parent_id, :name, :slug, :description, :image_url, :sort_order, :status)',
            [
                'parent_id' => $data['parent_id'] ?? null,
                'name' => $data['name'],
                'slug' => $data['slug'],
                'description' => $data['description'] ?? null,
                'image_url' => $data['image_url'] ?? null,
                'sort_order' => (int) ($data['sort_order'] ?? 0),
                'status' => $data['status'] ?? 'active',
            ],
        );
        $this->invalidatePublicCatalog();

        return $this->db->lastInsertId();
    }

    /**
     * @param array<string,mixed> $data
     */
    public function update(int $id, array $data): void
    {
        $allowed = ['parent_id', 'name', 'slug', 'description', 'image_url', 'sort_order', 'status'];
        $sets = [];
        $params = ['id' => $id];

        foreach ($allowed as $column) {
            if (!array_key_exists($column, $data)) {
                continue;
            }
            $sets[] = "{$column} = :{$column}";
            $params[$column] = $data[$column];
        }

        if ($sets === []) {
            return;
        }

        $this->db->execute('UPDATE categories SET ' . implode(', ', $sets) . ' WHERE id = :id', $params);
        $this->invalidatePublicCatalog();
    }

    public function delete(int $id): void
    {
        $this->db->execute('DELETE FROM categories WHERE id = :id', ['id' => $id]);
        $this->invalidatePublicCatalog();
    }

    private function invalidatePublicCatalog(): void
    {
        if ($this->cache === null) {
            return;
        }

        $this->db->afterCommit(function (): void {
            $this->cache?->clearNamespace('catalog');
            $this->cache?->clearNamespace('homepage');
        }, 'cache:public-catalog');
    }

    public function hasChildren(int $id): bool
    {
        return $this->db->scalar(
            "SELECT 1 FROM categories WHERE parent_id = :id AND status = 'active' LIMIT 1",
            ['id' => $id],
        ) !== null;
    }

    public function childIds(int $id): array
    {
        $rows = $this->db->select('SELECT id FROM categories WHERE parent_id = :id', ['id' => $id]);

        return array_map(static fn (array $row): int => (int) $row['id'], $rows);
    }
}
