<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Config\Config;
use Shopio\Exceptions\AuthenticationException;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Repositories\AuthTokenRepository;
use Shopio\Repositories\IdempotencyRepository;
use Shopio\Repositories\InventoryRepository;
use Shopio\Repositories\LoginAttemptRepository;
use Shopio\Repositories\RateLimitRepository;
use Shopio\Repositories\SessionRepository;
use Shopio\Services\AnnouncementService;
use Shopio\Services\AbandonedCartReminderService;
use Shopio\Services\EmailNotificationOutboxService;
use Shopio\Services\NewsletterCampaignService;
use Shopio\Services\NotificationCampaignService;
use Shopio\Services\PayoutService;
use Shopio\Services\SecurityMonitoringService;
use Shopio\Support\Str;

/**
 * Token-authenticated maintenance endpoint for scheduled jobs.
 *
 * Releasing expired stock reservations is required for inventory correctness (a
 * hold that expired must not permanently reduce availability). The remaining
 * tasks are housekeeping so the security tables do not grow without bound.
 *
 * The endpoint is guarded by a shared secret compared in constant time and is
 * never mounted behind the normal session auth.
 */
final class CronController extends Controller
{
    public function __construct(
        private readonly InventoryRepository $inventory,
        private readonly SessionRepository $sessions,
        private readonly AuthTokenRepository $tokens,
        private readonly RateLimitRepository $rateLimits,
        private readonly IdempotencyRepository $idempotency,
        private readonly LoginAttemptRepository $loginAttempts,
        private readonly NewsletterCampaignService $newsletterCampaigns,
        private readonly AnnouncementService $announcements,
        private readonly EmailNotificationOutboxService $emailNotifications,
        private readonly NotificationCampaignService $notificationCampaigns,
        private readonly SecurityMonitoringService $securityMonitoring,
        private readonly PayoutService $payouts,
        private readonly AbandonedCartReminderService $abandonedCartReminders,
    ) {
    }

    public function run(Request $request): Response
    {
        $this->assertToken($request);

        $now = gmdate('Y-m-d H:i:s');
        $released = 0;
        $securityDataPurged = $this->securityMonitoring->purgeExpiredEvents();

        foreach ($this->inventory->expiredReservations(500) as $reservation) {
            $this->inventory->release((int) $reservation['variant_id'], (int) $reservation['quantity']);
            $this->inventory->markReservation((int) $reservation['id'], 'expired');
            $released++;
        }

        $result = [
            'expiredReservationsReleased' => $released,
            'newsletterCampaigns' => $this->newsletterCampaigns->processBatch(25),
            'announcements' => $this->announcements->processBatch(
                Config::int('ANNOUNCEMENT_BATCH_SIZE', 5),
                Config::int('ANNOUNCEMENT_SEND_DELAY_MS', 1000),
            ),
            'scheduledPayoutsReleased' => $this->payouts->processScheduledPayouts(),
            'abandonedCartReminders' => $this->abandonedCartReminders->processBatch(
                Config::int('ABANDONED_CART_REMINDER_BATCH_SIZE', 25),
            ),
            'emailNotifications' => $this->emailNotifications->processBatch(
                Config::int('EMAIL_NOTIFICATION_BATCH_SIZE', 25),
            ),
            'notificationCampaigns' => $this->notificationCampaigns->processBatch(
                Config::int('IN_APP_NOTIFICATION_CAMPAIGN_LIMIT', 10),
                Config::int('IN_APP_NOTIFICATION_BATCH_SIZE', 100),
            ),
            'notificationsPurged' => $this->notificationCampaigns->purgeExpiredNotifications(),
            'sessionsPurged' => $this->sessions->deleteExpired($now),
            'tokensPurged' => $this->tokens->deleteExpired($now),
            'rateLimitsPurged' => $this->rateLimits->purgeExpired($now),
            'idempotencyKeysPurged' => $this->idempotency->purgeExpired($now),
            'loginAttemptsPurged' => $this->loginAttempts->purgeOlderThan(gmdate('Y-m-d H:i:s', time() - 30 * 86400)),
            'securityEventsPurged' => $securityDataPurged['events'],
            'securityEndpointMetricsPurged' => $securityDataPurged['metrics'],
        ];

        return $this->success($result, 'Maintenance completed', 200, [], $request);
    }

    private function assertToken(Request $request): void
    {
        $expected = Config::get('CRON_TOKEN', '') ?? '';
        $provided = $request->header('x-cron-token', '') ?? '';

        if ($expected === '' || $provided === '' || !Str::constantTimeEquals($provided, $expected)) {
            throw new AuthenticationException();
        }
    }
}
