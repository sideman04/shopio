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
    public function publicList(): array
    {
                $sellerApproval = Config::bool('CATALOG_REQUIRE_APPROVED_SELLER', true)
                        ? " AND s.verification_status = 'approved'"
                        : '';

        return $this->db->select(
            "SELECT c.id, c.parent_id, c.name, c.slug, c.description, c.image_url, c.sort_order, c.status,
                    (SELECT COUNT(*) FROM products p
                                            JOIN seller_profiles s ON s.id = p.seller_id
                                            WHERE p.category_id = c.id AND p.status = 'active' AND p.deleted_at IS NULL
                                                AND s.status = 'active'{$sellerApproval}) AS product_count
             FROM categories c
             WHERE c.status = 'active'
             ORDER BY c.sort_order, c.name",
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
        $breadcrumb = [];
        $currentId = $categoryId;
        $guard = 0;

        while ($currentId > 0 && $guard < 100) {
            $guard++;
            $category = $this->findById($currentId);
            if ($category === null) {
                break;
            }
            array_unshift($breadcrumb, $category);
            $currentId = $category['parent_id'] !== null ? (int) $category['parent_id'] : 0;
        }

        return $breadcrumb;
    }

    public function isDescendantOf(int $categoryId, int $possibleAncestorId): bool
    {
        $current = $this->findById($categoryId);
        $guard = 0;

        while ($current !== null && $guard < 100) {
            $guard++;
            $parentId = $current['parent_id'] !== null ? (int) $current['parent_id'] : null;
            if ($parentId === $possibleAncestorId) {
                return true;
            }
            if ($parentId === null) {
                break;
            }
            $current = $this->findById($parentId);
        }

        return false;
    }

    public function resolvePath(string $path): ?array
    {
        $parts = array_values(array_filter(array_map('trim', explode('/', $path)), static fn (string $part): bool => $part !== ''));
        if ($parts === []) {
            return null;
        }

        $parentId = null;
        $resolved = null;
        foreach ($parts as $part) {
            $row = $this->db->selectOne(
                "SELECT id, parent_id, name, slug, description, image_url, sort_order, status
                 FROM categories
                 WHERE slug = :slug AND status = 'active'
                   AND " . ($parentId === null ? 'parent_id IS NULL' : 'parent_id = :parent_id') . '
                 LIMIT 1',
                $parentId === null ? ['slug' => $part] : ['slug' => $part, 'parent_id' => $parentId],
            );
            if ($row === null) {
                return null;
            }
            $resolved = $row;
            $parentId = (int) $row['id'];
        }

        return $resolved;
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
        return $this->db->scalar('SELECT 1 FROM categories WHERE parent_id = :id LIMIT 1', ['id' => $id]) !== null;
    }

    public function childIds(int $id): array
    {
        $rows = $this->db->select('SELECT id FROM categories WHERE parent_id = :id', ['id' => $id]);

        return array_map(static fn (array $row): int => (int) $row['id'], $rows);
    }
}
