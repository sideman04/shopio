<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Repositories\ProductRepository;
use Shopio\Support\Presenter;
use Shopio\Support\Str;

final class ProductDiscoveryService
{
    public function __construct(
        private readonly ProductRepository $products,
        private readonly Database $db,
        private readonly RedisCacheService $cache,
    ) {
    }

    /** @return array{items:list<array<string,mixed>>,total:int,page:int,per_page:int} */
    public function recommended(
        int $page,
        int $perPage,
        ?AuthenticatedUser $auth,
        ?string $anonymousToken,
        bool $personalized,
    ): array {
        $cacheKey = $this->cacheKey('recommended', [
            'page' => $page,
            'perPage' => $perPage,
            'identity' => $auth?->id ?? ($anonymousToken !== null ? hash('sha256', $anonymousToken) : 'guest'),
            'personalized' => $personalized,
        ]);
        $cached = $this->readCache($cacheKey);
        if ($cached !== null) return $cached;

        $limit = min(200, max(20, $perPage * 10));
        $catalog = $this->products->publicSearch(['sort' => 'newest'], 1, $limit);
        $rows = $catalog['rows'];

        $preferences = $personalized ? $this->preferences($auth, $anonymousToken) : [];
        $preferenceByCategory = [];
        foreach ($preferences as $preference) {
            $preferenceByCategory[(int) $preference['category_id']] = (float) $preference['preference_score'];
        }

        $sales = $this->salesCounts();
        $behavior = $this->behaviorCounts();
        $identitySeed = $auth?->id ?? ($anonymousToken !== null ? hexdec(substr(hash('sha256', $anonymousToken), 0, 8)) : 1);

        $scored = [];
        foreach ($rows as $row) {
            $productId = (int) $row['id'];
            $categoryId = (int) ($row['category_id'] ?? 0);
            $stock = (int) ($row['available_stock'] ?? 0);
            $rating = (float) ($row['rating'] ?? 0);
            $ageDays = $this->ageInDays((string) $row['created_at']);

            $categoryPreference = $preferenceByCategory[$categoryId] ?? 0.0;
            $categoryScore = $this->normalize($categoryPreference, 0.0, 30.0);
            $popularityScore = $this->normalize((float) ($sales[$productId] ?? 0), 0.0, 50.0);
            $freshnessScore = $this->normalize(90 - min(90, $ageDays), 0.0, 90.0);
            $behaviorScore = $this->normalize((float) ($behavior[$productId] ?? 0), 0.0, 100.0);
            $qualityScore = $this->normalize($rating, 0.0, 5.0);
            $availabilityScore = $stock > 0 ? 1.0 : 0.0;

            $score = ($categoryScore * 0.30)
                + ($popularityScore * 0.20)
                + ($freshnessScore * 0.15)
                + ($behaviorScore * 0.15)
                + ($qualityScore * 0.10)
                + ($availabilityScore * 0.10);

            $sessionTieBreaker = (($productId * 1103515245 + $identitySeed) & 0x3fffffff) / 0x40000000;
            $scored[] = ['row' => $row, 'score' => $score + ($sessionTieBreaker * 0.025), 'category_id' => $categoryId];
        }

        usort($scored, static fn(array $a, array $b): int => $b['score'] <=> $a['score']);
        $scored = $this->diversify($scored, min(200, count($scored)));

        $offset = ($page - 1) * $perPage;
        $pageRows = array_slice($scored, $offset, $perPage);

        $result = [
            'items' => array_map(static fn(array $item): array => Presenter::productSummary($item['row']), $pageRows),
            'total' => count($scored),
            'page' => $page,
            'per_page' => $perPage,
        ];
        $this->writeCache($cacheKey, $result);
        return $result;
    }

    /** @return array{items:list<array<string,mixed>>,total:int,page:int,per_page:int} */
    public function trending(int $page, int $perPage): array
    {
        return $this->cache->remember(
            'homepage',
            'trending:' . $page . ':' . $perPage,
            45,
            function () use ($page, $perPage): array {
                $catalog = $this->products->publicSearch(['sort' => 'popularity'], 1, min(200, $perPage * 10));
                $behavior = $this->behaviorCounts(14);
                $sales = $this->salesCounts(14);
                $scored = [];

                foreach ($catalog['rows'] as $row) {
                    $id = (int) $row['id'];
                    $stock = (int) ($row['available_stock'] ?? 0);
                    if ($stock <= 0) {
                        continue;
                    }
                    $score = ($behavior[$id] ?? 0) * 0.6
                        + ($sales[$id] ?? 0) * 2.0
                        + (float) ($row['review_count'] ?? 0) * 0.1;
                    $scored[] = ['row' => $row, 'score' => $score, 'category_id' => (int) ($row['category_id'] ?? 0)];
                }

                usort($scored, static fn (array $a, array $b): int => $b['score'] <=> $a['score']);
                $scored = $this->diversify($scored, count($scored));
                $offset = ($page - 1) * $perPage;
                $pageRows = array_slice($scored, $offset, $perPage);

                return [
                    'items' => array_map(static fn (array $item): array => Presenter::productSummary($item['row']), $pageRows),
                    'total' => count($scored),
                    'page' => $page,
                    'per_page' => $perPage,
                ];
            },
        );
    }

    /** @return array{items:list<array<string,mixed>>,total:int,page:int,per_page:int} */
    public function newArrivals(int $page, int $perPage): array
    {
        return $this->cache->remember(
            'homepage',
            'new-arrivals:' . $page . ':' . $perPage,
            45,
            function () use ($page, $perPage): array {
                $result = $this->products->publicSearch(['sort' => 'newest', 'in_stock' => '1'], $page, $perPage);

                return [
                    'items' => array_map([Presenter::class, 'productSummary'], $result['rows']),
                    'total' => $result['total'],
                    'page' => $page,
                    'per_page' => $perPage,
                ];
            },
        );
    }

    /** @return array{items:list<array<string,mixed>>,total:int,page:int,per_page:int} */
    public function bestSellers(int $page, int $perPage): array
    {
        $result = $this->trending($page, $perPage);
        return $result;
    }

    /** @return list<array<string,mixed>> */
    public function recentlyViewed(?AuthenticatedUser $auth, ?string $anonymousToken, int $limit): array
    {
        $params = ['limit' => $limit];
        if ($auth !== null) {
            $sql = 'SELECT p.id, p.category_id FROM product_behavior_events e
                    JOIN products p ON p.id=e.product_id JOIN seller_profiles s ON s.id=p.seller_id
                    WHERE e.user_id=:identity AND e.event_type=\'product_view\'
                      AND p.status=\'active\' AND p.deleted_at IS NULL AND s.status=\'active\'
                    GROUP BY p.id,p.category_id ORDER BY MAX(e.occurred_at) DESC LIMIT :limit';
            $params['identity'] = $auth->id;
        } elseif ($anonymousToken !== null) {
            $sql = 'SELECT p.id, p.category_id FROM product_behavior_events e
                    JOIN products p ON p.id=e.product_id JOIN seller_profiles s ON s.id=p.seller_id
                    WHERE e.anonymous_id=:identity AND e.event_type=\'product_view\'
                      AND p.status=\'active\' AND p.deleted_at IS NULL AND s.status=\'active\'
                    GROUP BY p.id,p.category_id ORDER BY MAX(e.occurred_at) DESC LIMIT :limit';
            $params['identity'] = Str::hashToken($anonymousToken);
        } else {
            return [];
        }

        $statement = $this->db->pdo()->prepare($sql);
        $statement->bindValue('limit', $limit, \PDO::PARAM_INT);
        foreach ($params as $key => $value) {
            if ($key !== 'limit') $statement->bindValue($key, $value);
        }
        $statement->execute();
        $ids = array_column($statement->fetchAll(), 'id');

        $rows = [];
        foreach ($ids as $id) {
            $row = $this->products->findPublicById((int) $id);
            if ($row !== null) $rows[] = Presenter::productSummary($row);
        }
        return $rows;
    }

    /** @return list<array<string,mixed>> */
    public function frequentlyBoughtTogether(int $productId, int $limit): array
    {
        $rows = $this->db->select(
            "SELECT p2.id AS product_id, COUNT(DISTINCT oi1.order_id) AS pair_count
             FROM order_items oi1
             JOIN order_items oi2 ON oi2.order_id=oi1.order_id AND oi2.id<>oi1.id
             JOIN product_variants v1 ON v1.id=oi1.variant_id
             JOIN product_variants v2 ON v2.id=oi2.variant_id
             JOIN products p1 ON p1.id=v1.product_id
             JOIN products p2 ON p2.id=v2.product_id
             JOIN seller_profiles s ON s.id=p2.seller_id
             JOIN orders o ON o.id=oi1.order_id
             WHERE p1.id=:product_id
               AND p2.id<>:product_id
               AND p2.status='active' AND p2.deleted_at IS NULL
               AND s.status='active' AND o.status NOT IN ('cancelled','refunded')
             GROUP BY p2.id
             ORDER BY pair_count DESC, p2.id DESC
             LIMIT :limit",
            ['product_id' => $productId, 'limit' => $limit],
        );

        $items = [];
        foreach ($rows as $row) {
            $product = $this->products->findPublicById((int) $row['product_id']);
            if ($product !== null) $items[] = Presenter::productSummary($product);
        }
        return $items;
    }

    public function similar(int $productId, int $limit): array
    {
        $product = $this->products->findPublicById($productId);
        if ($product === null) return [];

        $result = $this->products->publicSearch([
            'category_id' => (int) $product['category_id'],
            'sort' => 'popularity',
        ], 1, $limit + 10);
        $items = [];
        foreach ($result['rows'] as $row) {
            if ((int) $row['id'] === $productId) continue;
            $items[] = Presenter::productSummary($row);
            if (count($items) >= $limit) break;
        }
        return $items;
    }

    /** @return array<string,float> */
    private function salesCounts(int $days = 365): array
    {
        $sql = 'SELECT oi.variant_id, oi.quantity FROM order_items oi JOIN orders o ON o.id=oi.order_id
                WHERE o.placed_at >= UTC_TIMESTAMP() - INTERVAL :days DAY';
        $statement = $this->db->pdo()->prepare($sql);
        $statement->execute(['days' => $days]);
        $variantProduct = $this->db->select('SELECT id, product_id FROM product_variants');
        $productByVariant = [];
        foreach ($variantProduct as $variant) $productByVariant[(int) $variant['id']] = (int) $variant['product_id'];

        $counts = [];
        foreach ($statement->fetchAll() as $row) {
            $productId = $productByVariant[(int) ($row['variant_id'] ?? 0)] ?? null;
            if ($productId !== null) $counts[$productId] = ($counts[$productId] ?? 0) + (int) $row['quantity'];
        }
        return $counts;
    }

    /** @return array<string,float> */
    private function behaviorCounts(int $days = 30): array
    {
        $rows = $this->db->select(
            'SELECT product_id, COUNT(*) AS event_count FROM product_behavior_events
             WHERE product_id IS NOT NULL AND occurred_at >= UTC_TIMESTAMP() - INTERVAL :days DAY
             GROUP BY product_id',
            ['days' => $days],
        );
        $counts = [];
        foreach ($rows as $row) $counts[(int) $row['product_id']] = (float) $row['event_count'];
        return $counts;
    }

    /** @return list<array<string,mixed>> */
    private function preferences(?AuthenticatedUser $auth, ?string $anonymousToken): array
    {
        if ($auth !== null) {
            return $this->db->select(
                'SELECT category_id, preference_score FROM customer_category_preferences
                 WHERE user_id=:identity ORDER BY preference_score DESC LIMIT 20',
                ['identity' => $auth->id],
            );
        }
        if ($anonymousToken !== null) {
            return $this->db->select(
                'SELECT category_id, preference_score FROM customer_category_preferences
                 WHERE anonymous_id=:identity ORDER BY preference_score DESC LIMIT 20',
                ['identity' => Str::hashToken($anonymousToken)],
            );
        }
        return [];
    }

    /** @return array<string,mixed>|null */
    private function readCache(string $cacheKey): ?array
    {
        $row = $this->db->selectOne(
            'SELECT payload FROM recommendation_cache WHERE cache_key=:cache_key AND expires_at>UTC_TIMESTAMP() LIMIT 1',
            ['cache_key' => $cacheKey],
        );
        if ($row === null) return null;
        $payload = json_decode((string) $row['payload'], true);
        return is_array($payload) ? $payload : null;
    }

    /** @param array<string,mixed> $payload */
    private function writeCache(string $cacheKey, array $payload): void
    {
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) return;
        $this->db->execute(
            'INSERT INTO recommendation_cache (cache_key,payload,expires_at)
             VALUES (:cache_key,:payload,UTC_TIMESTAMP()+INTERVAL 5 MINUTE)
             ON DUPLICATE KEY UPDATE payload=VALUES(payload),expires_at=VALUES(expires_at),updated_at=CURRENT_TIMESTAMP',
            ['cache_key' => $cacheKey, 'payload' => $json],
        );
    }

    /** @param array<string,mixed> $parts */
    private function cacheKey(string $prefix, array $parts): string
    {
        return hash('sha256', $prefix . ':' . json_encode($parts, JSON_UNESCAPED_UNICODE));
    }

    private function normalize(float $value, float $minimum, float $maximum): float
    {
        if ($maximum <= $minimum) return 0.0;
        return max(0.0, min(1.0, ($value - $minimum) / ($maximum - $minimum)));
    }

    private function ageInDays(string $createdAt): float
    {
        $timestamp = strtotime($createdAt);
        if ($timestamp === false) return 365.0;
        return max(0.0, (time() - $timestamp) / 86400);
    }

    /** @param list<array<string,mixed>> $scored @return list<array<string,mixed>> */
    private function diversify(array $scored, int $limit): array
    {
        $result = [];
        $categoryCount = [];
        foreach ($scored as $item) {
            if (count($result) >= $limit) break;
            $categoryId = (int) $item['category_id'];
            $count = $categoryCount[$categoryId] ?? 0;
            if (count($result) >= 8 && $count >= 4) continue;
            $result[] = $item;
            $categoryCount[$categoryId] = $count + 1;
        }
        return $result;
    }
}
