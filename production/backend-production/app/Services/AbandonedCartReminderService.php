<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Config\Config;
use Shopio\Repositories\CartRepository;
use Shopio\Repositories\SettingsRepository;

final class AbandonedCartReminderService
{
    public function __construct(
        private readonly CartRepository $carts,
        private readonly SettingsRepository $settings,
        private readonly EmailNotificationOutboxService $outbox,
    ) {
    }

    /**
     * Enqueues reminders for verified users with active carts unchanged for 24 hours.
     *
     * @return array{examined:int,queued:int,alreadyQueued:int,skipped:int,stale:int}
     */
    public function processBatch(int $limit = 25): array
    {
        $emptyResult = ['examined' => 0, 'queued' => 0, 'alreadyQueued' => 0, 'skipped' => 0, 'stale' => 0];
        if (!AbandonedCartReminderPolicy::isEnabled($this->settings->get('emails.abandoned_cart', false))) {
            return $emptyResult;
        }

        $candidates = $this->carts->abandonedReminderCandidates(max(1, min(100, $limit)));
        $result = $emptyResult;
        $result['examined'] = count($candidates);

        foreach ($candidates as $cart) {
            $snapshotHash = AbandonedCartReminderPolicy::snapshotHash($cart['items']);
            if ($snapshotHash === null || filter_var($cart['email'], FILTER_VALIDATE_EMAIL) === false) {
                $result['skipped']++;
                continue;
            }

            if (!$this->carts->reminderSnapshotIsCurrent(
                $cart['cart_id'],
                $cart['activity_version'],
                $cart['email'],
            )) {
                $result['stale']++;
                continue;
            }

            $cartUrl = rtrim(Config::get('FRONTEND_URL', 'https://ragize.com') ?? 'https://ragize.com', '/') . '/cart';
            $text = "You still have items in your cart.\n\n"
                . "If you would like to continue, visit your cart: {$cartUrl}\n\n"
                . "If you have already checked out, you can ignore this message.";
            $html = '<p>You still have items in your cart.</p>'
                . '<p>If you would like to continue, <a href="'
                . htmlspecialchars($cartUrl, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')
                . '">visit your cart</a>.</p>'
                . '<p>If you have already checked out, you can ignore this message.</p>';

            $enqueued = $this->outbox->enqueue(
                AbandonedCartReminderPolicy::eventKey(
                    $cart['cart_id'],
                    $cart['activity_version'],
                    $snapshotHash,
                ),
                'abandoned_cart_reminder',
                $cart['email'],
                null,
                'Items waiting in your cart',
                $text,
                $html,
            );

            if ($enqueued) {
                $result['queued']++;
            } else {
                $result['alreadyQueued']++;
            }
        }

        return $result;
    }
}
