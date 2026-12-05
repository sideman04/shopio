<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\ValidationException;
use Shopio\Support\Str;

final class BehaviorTrackingService
{
    private const ALLOWED_EVENTS = [
        'product_view', 'category_view', 'search', 'add_to_cart', 'remove_from_cart',
        'add_to_wishlist', 'remove_from_wishlist', 'purchase', 'product_click',
        'filter_selection', 'brand_interaction',
    ];

    private const WEIGHTS = [
        'purchase' => 10.0,
        'add_to_cart' => 7.0,
        'add_to_wishlist' => 5.0,
        'product_view' => 2.0,
        'category_view' => 1.0,
        'search' => 3.0,
        'product_click' => 2.0,
        'brand_interaction' => 2.0,
        'filter_selection' => 1.0,
        'remove_from_cart' => 0.0,
        'remove_from_wishlist' => 0.0,
    ];

    public function __construct(private readonly Database $db)
    {
    }

    /** @param list<array<string,mixed>> $events */
    public function record(array $events, ?AuthenticatedUser $auth, ?string $anonymousToken, bool $analyticsAllowed, bool $personalizationAllowed): int
    {
        if (!$analyticsAllowed && !$personalizationAllowed) return 0;
        if (count($events) > 50) {
            throw new ValidationException(['events' => ['A maximum of 50 events may be submitted at once.']]);
        }

        $anonymousHash = $auth === null && $anonymousToken !== null
            ? Str::hashToken($anonymousToken)
            : null;
        $inserted = 0;

        $this->db->transaction(function () use ($events, $auth, $anonymousHash, $personalizationAllowed, &$inserted): void {
            $statement = $this->db->pdo()->prepare(
                'INSERT INTO product_behavior_events
                    (user_id, anonymous_id, event_type, product_id, category_id, search_query, session_id, occurred_at)
                 VALUES
                    (:user_id, :anonymous_id, :event_type, :product_id, :category_id, :search_query, :session_id, :occurred_at)' 
            );

            foreach ($events as $event) {
                $type = $event['event_type'] ?? null;
                if (!is_string($type) || !in_array($type, self::ALLOWED_EVENTS, true)) continue;

                $productId = $this->positiveId($event['product_id'] ?? null);
                $categoryId = $this->positiveId($event['category_id'] ?? null);
                $search = $event['search_query'] ?? null;
                $search = is_string($search) ? trim(mb_substr($search, 0, 200)) : null;
                if ($search === '') $search = null;

                if ($categoryId === null && $productId !== null) {
                    $categoryId = $this->db->scalar('SELECT category_id FROM products WHERE id=:id AND deleted_at IS NULL', ['id' => $productId]);
                    $categoryId = $categoryId === null ? null : (int) $categoryId;
                }

                $timestamp = gmdate('Y-m-d H:i:s');
                $sessionId = $event['session_id'] ?? null;
                $sessionId = is_string($sessionId) && preg_match('/^[A-Za-z0-9_-]{8,43}$/', $sessionId) === 1
                    ? $sessionId
                    : null;

                $statement->execute([
                    'user_id' => $auth?->id,
                    'anonymous_id' => $auth === null ? $anonymousHash : null,
                    'event_type' => $type,
                    'product_id' => $productId,
                    'category_id' => $categoryId,
                    'search_query' => $search,
                    'session_id' => $sessionId,
                    'occurred_at' => $timestamp,
                ]);
                $inserted++;

                if ($personalizationAllowed && $categoryId !== null) {
                    $this->applyPreference($auth?->id, $anonymousHash, $categoryId, self::WEIGHTS[$type] ?? 0.0);
                }
            }
        });

        return $inserted;
    }

    public function clearPersonalization(?AuthenticatedUser $auth, ?string $anonymousToken): void
    {
        if ($auth !== null) {
            $this->db->execute('DELETE FROM customer_category_preferences WHERE user_id=:id', ['id' => $auth->id]);
            $this->db->execute('DELETE FROM product_behavior_events WHERE user_id=:id', ['id' => $auth->id]);
            return;
        }

        if ($anonymousToken !== null) {
            $anonymousHash = Str::hashToken($anonymousToken);
            $this->db->execute('DELETE FROM customer_category_preferences WHERE anonymous_id=:id', ['id' => $anonymousHash]);
            $this->db->execute('DELETE FROM product_behavior_events WHERE anonymous_id=:id', ['id' => $anonymousHash]);
        }
    }

    /** @return list<array<string,mixed>> */
    public function preferences(?AuthenticatedUser $auth, ?string $anonymousToken): array
    {
        if ($auth !== null) {
            return $this->db->select(
                'SELECT c.id, c.name, c.slug, p.preference_score, p.event_count
                 FROM customer_category_preferences p JOIN categories c ON c.id=p.category_id
                 WHERE p.user_id=:id ORDER BY p.preference_score DESC, p.updated_at DESC LIMIT 20',
                ['id' => $auth->id],
            );
        }

        if ($anonymousToken !== null) {
            $anonymousHash = Str::hashToken($anonymousToken);
            return $this->db->select(
                'SELECT c.id, c.name, c.slug, p.preference_score, p.event_count
                 FROM customer_category_preferences p JOIN categories c ON c.id=p.category_id
                 WHERE p.anonymous_id=:id ORDER BY p.preference_score DESC, p.updated_at DESC LIMIT 20',
                ['id' => $anonymousHash],
            );
        }

        return [];
    }

    private function positiveId(mixed $value): ?int
    {
        if (is_int($value) || (is_string($value) && ctype_digit($value))) {
            $id = (int) $value;
            return $id > 0 ? $id : null;
        }
        return null;
    }

    private function applyPreference(?int $userId, ?string $anonymousHash, int $categoryId, float $weight): void
    {
        if ($weight <= 0) return;
        $this->db->execute(
            'INSERT INTO customer_category_preferences
                (user_id, anonymous_id, category_id, preference_score, event_count)
             VALUES (:user_id, :anonymous_id, :category_id, :score, 1)
             ON DUPLICATE KEY UPDATE
                preference_score = preference_score * 0.92 + :score,
                event_count = event_count + 1,
                updated_at = CURRENT_TIMESTAMP',
            [
                'user_id' => $userId,
                'anonymous_id' => $anonymousHash,
                'category_id' => $categoryId,
                'score' => $weight,
            ],
        );
    }
}
