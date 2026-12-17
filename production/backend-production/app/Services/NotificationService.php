<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Repositories\NotificationRepository;
use Shopio\Support\Logger;
use Throwable;

/**
 * In-app notifications.
 */
final class NotificationService
{
    public function __construct(private readonly NotificationRepository $notifications)
    {
    }

    /**
     * @param array<string,mixed>|null $data
     */
    public function notify(
        int $userId,
        string $type,
        string $title,
        string $message,
        ?string $targetUrl = null,
        ?array $data = null,
        ?string $eventKey = null,
    ): int {
        try {
            return $this->notifyOrFail($userId, $type, $title, $message, $targetUrl, $data, $eventKey);
        } catch (Throwable $error) {
            try {
                $this->notifications->log(
                    $eventKey,
                    $type,
                    $userId,
                    $this->categoryFor($type),
                    'failed',
                    mb_substr($error->getMessage(), 0, 500),
                );
            } catch (Throwable $loggingError) {
                Logger::instance()->critical('Notification failure could not be persisted', [
                    'event_key' => $eventKey,
                    'recipient_id' => $userId,
                    'type' => $type,
                    'error' => $loggingError->getMessage(),
                ]);
            }
            Logger::instance()->critical('In-app notification delivery failed', [
                'event_key' => $eventKey,
                'recipient_id' => $userId,
                'type' => $type,
                'error' => $error->getMessage(),
            ]);
            return 0;
        }
    }

    public function notifyOrFail(
        int $userId,
        string $type,
        string $title,
        string $message,
        ?string $targetUrl = null,
        ?array $data = null,
        ?string $eventKey = null,
    ): int {
        return $this->notifications->create(
            $userId,
            $type,
            $title,
            $message,
            $targetUrl,
            $data,
            $this->categoryFor($type),
            $eventKey,
        );
    }

    public function notifyRole(
        string $role,
        string $type,
        string $title,
        string $message,
        ?string $targetUrl,
        string $eventKey,
    ): int {
        $recipients = $this->notifications->activeUsersWithRole($role);
        $created = 0;
        foreach ($recipients as $userId) {
            if ($this->notify(
                $userId,
                $type,
                $title,
                $message,
                $targetUrl,
                null,
                $eventKey . ':user:' . $userId,
            ) > 0) {
                $created++;
            }
        }
        return $created;
    }

    /**
     * Deliver a product publication to currently-following customers in bounded
     * batches. A public-state check is repeated for each batch and each user
     * delivery is idempotent by product and recipient.
     */
    public function notifyProductFollowers(int $productId, int $batchSize = 100): int
    {
        $product = $this->notifications->publicProductForFollowers($productId);
        if ($product === null) {
            return 0;
        }

        $delivered = 0;
        $lastUserId = 0;
        $batchSize = max(1, min(250, $batchSize));

        do {
            $eligible = $this->notifications->publicProductForFollowers($productId);
            if ($eligible === null) {
                break;
            }
            $followers = $this->notifications->nextProductFollowerBatch(
                (int) $eligible['seller_id'],
                $lastUserId,
                $batchSize,
            );
            foreach ($followers as $follower) {
                $lastUserId = (int) $follower['id'];
                $eventKey = 'product-published:' . $productId . ':user:' . $lastUserId;
                try {
                    $id = $this->notifyOrFail(
                        $lastUserId,
                        'seller',
                        (string) $eligible['store_name'] . ' added a new product',
                        (string) $eligible['name'] . ' is now available.',
                        '/product/' . rawurlencode((string) $eligible['slug']),
                        [
                            'productId' => $productId,
                            'productName' => (string) $eligible['name'],
                            'sellerName' => (string) $eligible['store_name'],
                            'productImage' => $eligible['image_url'] ?? null,
                        ],
                        $eventKey,
                    );
                    if ($id > 0) {
                        $delivered++;
                    }
                } catch (Throwable $error) {
                    try {
                        $this->notifications->log(
                            $eventKey,
                            'product_published',
                            $lastUserId,
                            'seller_activities',
                            'failed',
                            mb_substr($error->getMessage(), 0, 500),
                        );
                    } catch (Throwable $loggingError) {
                        Logger::instance()->error('Unable to persist product notification failure log', [
                            'product_id' => $productId,
                            'recipient_id' => $lastUserId,
                            'error' => $loggingError->getMessage(),
                        ]);
                    }
                    Logger::instance()->error('Product follower notification delivery failed', [
                        'product_id' => $productId,
                        'recipient_id' => $lastUserId,
                        'error' => $error->getMessage(),
                    ]);
                }
            }
        } while (count($followers) === $batchSize);

        return $delivered;
    }

    /**
     * @return array{rows:list<array<string,mixed>>,total:int,unread:int}
     */
    public function paginate(
        int $userId,
        bool $onlyUnread,
        int $page,
        int $perPage,
        ?string $category = null,
        ?string $search = null,
        ?string $readStatus = null,
    ): array
    {
        return $this->notifications->paginateForUser(
            $userId,
            $onlyUnread,
            $page,
            $perPage,
            $category,
            $search,
            $readStatus,
        );
    }

    public function markRead(int $id, int $userId): bool
    {
        return $this->notifications->markRead($id, $userId);
    }

    public function markAllRead(int $userId): int
    {
        return $this->notifications->markAllRead($userId);
    }

    public function unreadCount(int $userId): int
    {
        return $this->notifications->unreadCount($userId);
    }

    /** @return array<string,bool> */
    public function preferences(int $userId): array
    {
        return $this->notifications->preferencesForUser($userId);
    }

    /** @param array<string,bool> $preferences
     *  @return array<string,bool>
     */
    public function updatePreferences(int $userId, array $preferences): array
    {
        return $this->notifications->updatePreferences($userId, $preferences);
    }

    public function delete(int $id, int $userId): bool
    {
        return $this->notifications->deleteForUser($id, $userId);
    }

    public function clearRead(int $userId): int
    {
        return $this->notifications->clearReadForUser($userId);
    }

    public function logFailure(?string $eventKey, string $eventType, ?int $recipientId, string $category, string $details): void
    {
        $this->notifications->log($eventKey, $eventType, $recipientId, $category, 'failed', $details);
    }

    private function categoryFor(string $type): string
    {
        return match (strtolower($type)) {
            'order', 'orders', 'return' => 'orders',
            'payment', 'payments', 'payout', 'withdrawal', 'refund' => 'payments',
            'message', 'messages' => 'messages',
            'reward', 'rewards' => 'rewards',
            'referral', 'referrals' => 'referrals',
            'inventory' => 'inventory_alerts',
            'product', 'seller', 'review', 'follower', 'following' => 'seller_activities',
            'announcement' => 'announcements',
            'security', 'account_security' => 'security',
            default => 'general',
        };
    }
}
