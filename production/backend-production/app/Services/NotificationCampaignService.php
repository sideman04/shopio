<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Repositories\NotificationCampaignRepository;
use Shopio\Support\Logger;
use Throwable;

final class NotificationCampaignService
{
    public function __construct(
        private readonly NotificationCampaignRepository $campaigns,
        private readonly NotificationService $notifications,
    ) {
    }

    /**
     * @param list<int> $userIds
     * @return array<string,mixed>
     */
    public function create(
        int $createdBy,
        string $title,
        string $message,
        ?string $targetUrl,
        string $targetType,
        ?string $scheduledAt,
        array $userIds,
        string $requestKey,
    ): array {
        $campaign = $this->campaigns->create(
            $createdBy,
            $title,
            $message,
            $targetUrl,
            $targetType,
            $scheduledAt,
            $userIds,
            $requestKey,
        );
        if ($scheduledAt === null && $campaign['status'] === 'publishing') {
            $this->processCampaign((int) $campaign['id'], 100);
            return $this->campaigns->detail((int) $campaign['id']);
        }
        return $campaign;
    }

    /** @param list<int> $userIds */
    public function estimate(string $targetType, array $userIds): int
    {
        return $this->campaigns->estimate($targetType, $userIds);
    }

    /** @return list<array<string,mixed>> */
    public function list(int $page, int $perPage): array
    {
        return $this->campaigns->list($page, $perPage);
    }

    public function count(): int
    {
        return $this->campaigns->count();
    }

    /** @return array<string,mixed> */
    public function detail(int $id): array
    {
        return $this->campaigns->detail($id);
    }

    public function cancel(int $id): bool
    {
        return $this->campaigns->cancel($id);
    }

    /** @return array<string,int> */
    public function statistics(): array
    {
        return $this->campaigns->statistics();
    }

    /** @return list<array<string,mixed>> */
    public function processingLogs(int $page, int $perPage): array
    {
        return $this->campaigns->processingLogs($page, $perPage);
    }

    public function processingLogCount(): int
    {
        return $this->campaigns->processingLogCount();
    }

    /** @return list<array<string,mixed>> */
    public function deliveryLogs(?int $campaignId, int $page, int $perPage): array
    {
        return $this->campaigns->deliveryLogs($campaignId, $page, $perPage);
    }

    /** @return list<array<string,mixed>> */
    public function categories(): array
    {
        return $this->campaigns->categories();
    }

    public function updateCategory(string $key, bool $enabled, int $retentionDays): void
    {
        $this->campaigns->updateCategory($key, $enabled, $retentionDays);
    }

    /**
     * Continue due and interrupted deliveries. Each recipient is claimed
     * independently and notification creation is idempotent, so retries after
     * a worker interruption do not duplicate inbox entries.
     *
     * @return array{campaigns:int,processed:int,failed:int}
     */
    public function processBatch(int $campaignLimit = 10, int $batchSize = 100): array
    {
        $processed = 0;
        $failed = 0;
        $campaignIds = $this->campaigns->dueCampaignIds($campaignLimit);
        foreach ($campaignIds as $campaignId) {
            $result = $this->processCampaign($campaignId, $batchSize);
            $processed += $result['processed'];
            $failed += $result['failed'];
        }
        return ['campaigns' => count($campaignIds), 'processed' => $processed, 'failed' => $failed];
    }

    public function purgeExpiredNotifications(): int
    {
        return $this->campaigns->purgeExpiredNotifications();
    }

    /** @return array{processed:int,failed:int} */
    private function processCampaign(int $campaignId, int $batchSize): array
    {
        $batch = $this->campaigns->claimBatch($campaignId, $batchSize);
        if ($batch['campaign'] === []) {
            return ['processed' => 0, 'failed' => 0];
        }

        $sent = 0;
        $skipped = 0;
        $failed = 0;
        $firstError = null;
        foreach ($batch['recipients'] as $recipient) {
            $userId = (int) $recipient['user_id'];
            $eventKey = 'notification-campaign:' . $campaignId . ':user:' . $userId;
            try {
                $notificationId = $this->notifications->notifyOrFail(
                    $userId,
                    'announcement',
                    (string) $batch['campaign']['title'],
                    (string) $batch['campaign']['message'],
                    $batch['campaign']['target_url'] === null ? null : (string) $batch['campaign']['target_url'],
                    ['campaignId' => $campaignId],
                    $eventKey,
                );
                if ($notificationId === 0) {
                    $this->campaigns->updateRecipient((int) $recipient['id'], 'skipped');
                    $skipped++;
                } else {
                    $this->campaigns->updateRecipient((int) $recipient['id'], 'sent', $notificationId);
                    $sent++;
                }
            } catch (Throwable $error) {
                $this->campaigns->updateRecipient((int) $recipient['id'], 'failed', null, $error->getMessage());
                $failed++;
                $firstError ??= $error->getMessage();
                Logger::instance()->error('Notification campaign recipient delivery failed', [
                    'campaign_id' => $campaignId,
                    'recipient_id' => $userId,
                    'attempt' => (int) $recipient['attempts'] + 1,
                    'error' => $error->getMessage(),
                ]);
            }
        }

        if ($batch['recipients'] !== []) {
            $this->campaigns->logBatch(
                $campaignId,
                count($batch['recipients']),
                $sent,
                $skipped,
                $failed,
                $failed > 0 ? 'completed_with_errors' : 'completed',
                $firstError,
            );
        }
        $this->campaigns->finalize($campaignId);
        return ['processed' => count($batch['recipients']), 'failed' => $failed];
    }
}
