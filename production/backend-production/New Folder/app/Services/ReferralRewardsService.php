<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\NotFoundException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Support\Str;

final class ReferralRewardsService
{
    public function __construct(
        private readonly Database $db,
        private readonly NotificationService $notifications,
        private readonly AuditService $audit,
    ) {
    }

    public function registerCustomer(int $userId, ?string $referralCode, bool $verificationPending): void
    {
        $this->db->transaction(function () use ($userId, $referralCode, $verificationPending): void {
            $rules = $this->rules();
            $this->ensureReferralCode($userId);
            $this->ensureRewardAccount($userId);

            $welcomePoints = (float) $rules['welcome_bonus_points'];
            if ((bool) $rules['enabled'] && $welcomePoints > 0) {
                $this->creditWelcomeBonus($userId, $welcomePoints);
            }

            $code = strtoupper(trim((string) $referralCode));
            if ($code === '') {
                return;
            }
            if (!(bool) $rules['referrals_enabled']) {
                throw new ValidationException(['referral_code' => ['Referrals are currently unavailable.']]);
            }

            $referrer = $this->db->selectOne(
                'SELECT rc.user_id,rc.code,u.status
                 FROM referral_codes rc JOIN users u ON u.id=rc.user_id
                 WHERE rc.code=:code AND rc.active=1 FOR UPDATE',
                ['code' => $code],
            );
            if ($referrer === null || (string) $referrer['status'] !== 'active') {
                throw new ValidationException(['referral_code' => ['This referral code is invalid or inactive.']]);
            }
            if ((int) $referrer['user_id'] === $userId) {
                throw new ValidationException(['referral_code' => ['You cannot refer yourself.']]);
            }

            $referrerAccount = $this->ensureRewardAccount((int) $referrer['user_id'], true);
            if ((bool) $referrerAccount['suspended']) {
                throw new ValidationException(['referral_code' => ['This referral code is not eligible.']]);
            }

            $maximum = $rules['maximum_referrals_per_customer'];
            if ($maximum !== null) {
                $referrals = $this->db->select(
                    'SELECT id FROM customer_referrals WHERE referrer_id=:referrer_id FOR UPDATE',
                    ['referrer_id' => (int) $referrer['user_id']],
                );
                if (count($referrals) >= (int) $maximum) {
                    throw new ValidationException(['referral_code' => ['This referral code has reached its referral limit.']]);
                }
            }

            $expiresAt = null;
            if ($rules['referral_expiration_days'] !== null) {
                $expiresAt = gmdate('Y-m-d H:i:s', time() + ((int) $rules['referral_expiration_days'] * 86400));
            }

            $this->db->execute(
                'INSERT INTO customer_referrals
                 (referrer_id,referred_id,referral_code,status,expires_at)
                 VALUES (:referrer_id,:referred_id,:referral_code,:status,:expires_at)',
                [
                    'referrer_id' => (int) $referrer['user_id'],
                    'referred_id' => $userId,
                    'referral_code' => (string) $referrer['code'],
                    'status' => $verificationPending ? 'pending' : 'registered',
                    'expires_at' => $expiresAt,
                ],
            );
            $this->notifications->notify(
                (int) $referrer['user_id'],
                'referrals',
                'A friend joined RAGIZE',
                'A customer registered using your referral code.',
                '/account/rewards',
            );
        });
    }

    public function markRegistrationVerified(int $userId): void
    {
        $this->db->execute(
            "UPDATE customer_referrals SET status='registered',updated_at=CURRENT_TIMESTAMP
             WHERE referred_id=:user_id AND status='pending'",
            ['user_id' => $userId],
        );
    }

    /** @return array<string,mixed> */
    public function customerOverview(int $userId): array
    {
        $rules = $this->rules();
        $code = $this->ensureReferralCode($userId);
        $referrals = $this->db->select(
            'SELECT cr.status,cr.reward_points,cr.created_at,cr.qualified_at,cr.rewarded_at,cr.expires_at,
                    u.full_name AS referred_customer
             FROM customer_referrals cr JOIN users u ON u.id=cr.referred_id
             WHERE cr.referrer_id=:user_id ORDER BY cr.created_at DESC,cr.id DESC LIMIT 100',
            ['user_id' => $userId],
        );

        return [
            'enabled' => (bool) $rules['referrals_enabled'],
            'code' => $code,
            'referrals' => $referrals,
        ];
    }

    public function qualifyFromOrder(int $userId, int $orderId): array
    {
        return $this->db->transaction(function () use ($userId, $orderId): array {
            $referral = $this->db->selectOne(
                'SELECT * FROM customer_referrals WHERE referred_id=:user_id FOR UPDATE',
                ['user_id' => $userId],
            );
            if ($referral === null || (string) $referral['status'] !== 'registered') {
                return ['status' => $referral['status'] ?? null, 'rewarded' => false];
            }

            $rules = $this->rules();
            if (!(bool) $rules['enabled'] || !(bool) $rules['referrals_enabled']) {
                return ['status' => 'registered', 'rewarded' => false];
            }
            if ($referral['expires_at'] !== null && strtotime((string) $referral['expires_at']) < time()) {
                $this->db->execute("UPDATE customer_referrals SET status='expired' WHERE id=:id", ['id' => (int) $referral['id']]);
                return ['status' => 'expired', 'rewarded' => false];
            }

            $order = $this->db->selectOne(
                'SELECT o.id,o.user_id,o.status,o.payment_status,u.status AS user_status,u.email_verified_at,u.created_at AS user_created_at
                 FROM orders o JOIN users u ON u.id=o.user_id
                 WHERE o.id=:order_id AND o.user_id=:user_id FOR UPDATE',
                ['order_id' => $orderId, 'user_id' => $userId],
            );
            if ($order === null || (string) $order['status'] !== (string) $rules['qualifying_order_status']
                || (string) $order['payment_status'] !== 'paid'
                || (string) $order['user_status'] !== 'active') {
                return ['status' => 'registered', 'rewarded' => false];
            }
            $orderTotal = (float) ($this->db->scalar('SELECT grand_total FROM v_order_totals WHERE order_id=:order_id', ['order_id' => $orderId]) ?? 0);
            if ($orderTotal < (float) $rules['minimum_qualifying_purchase']) {
                return ['status' => 'registered', 'rewarded' => false];
            }

            $eligibility = $rules['referral_eligibility_rules'];
            if (($eligibility['require_verified_email'] ?? true) && $order['email_verified_at'] === null) {
                return ['status' => 'registered', 'rewarded' => false];
            }
            $minimumAccountAgeDays = max(0, (int) ($rules['fraud_prevention_rules']['minimum_account_age_days'] ?? 0));
            if ($minimumAccountAgeDays > 0
                && time() - (strtotime((string) $order['user_created_at']) ?: time()) < $minimumAccountAgeDays * 86400) {
                return ['status' => 'registered', 'rewarded' => false];
            }
            if (($eligibility['first_order_only'] ?? true)
                && (int) $this->db->scalar(
                    "SELECT COUNT(*) FROM orders
                     WHERE user_id=:user_id AND id<>:order_id AND payment_status='paid'
                       AND status NOT IN ('cancelled','refunded')",
                    ['user_id' => $userId, 'order_id' => $orderId],
                ) > 0) {
                $this->rejectReferral((int) $referral['id'], 'A prior qualifying purchase was found.');
                return ['status' => 'rejected', 'rewarded' => false];
            }

            if ((int) $this->db->scalar(
                "SELECT COUNT(*) FROM refunds WHERE order_id=:order_id AND status IN ('requested','approved','processing','succeeded')",
                ['order_id' => $orderId],
            ) > 0) {
                return ['status' => 'registered', 'rewarded' => false];
            }

            $points = (float) $rules['referral_reward_points'];
            if ($points <= 0) {
                return ['status' => 'registered', 'rewarded' => false];
            }

            $this->db->execute(
                "UPDATE customer_referrals SET status='qualifying_purchase_completed',qualified_order_id=:order_id,
                 qualified_at=UTC_TIMESTAMP(),reward_points=:points,updated_at=CURRENT_TIMESTAMP WHERE id=:id",
                ['order_id' => $orderId, 'points' => $points, 'id' => (int) $referral['id']],
            );

            $account = $this->ensureRewardAccount((int) $referral['referrer_id'], true);
            if ($rules['reward_approval_mode'] === 'manual') {
                $pending = (float) $account['pending_points'] + $points;
                $this->db->execute('UPDATE reward_accounts SET pending_points=:pending,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', [
                    'pending' => $pending,
                    'user_id' => (int) $referral['referrer_id'],
                ]);
                $this->insertLedger(
                    (int) $referral['referrer_id'], 'referral_pending', $points,
                    (float) $account['available_points'], 'referral', (int) $referral['id'],
                    'Referral reward pending approval',
                );
            } else {
                $this->creditReferral((int) $referral['referrer_id'], (int) $referral['id'], $points);
                $this->db->execute(
                    "UPDATE customer_referrals SET status='rewarded',rewarded_at=UTC_TIMESTAMP(),updated_at=CURRENT_TIMESTAMP WHERE id=:id",
                    ['id' => (int) $referral['id']],
                );
            }

            $this->notifications->notify(
                (int) $referral['referrer_id'],
                'referrals',
                'Referral purchase qualified',
                $rules['reward_approval_mode'] === 'manual'
                    ? 'Your referral completed a qualifying purchase. The reward is awaiting review.'
                    : $this->decimal($points) . ' referral points were added to your wallet.',
                '/account/rewards',
            );
            $this->notifications->notify(
                $userId,
                'referrals',
                'Qualifying purchase completed',
                'Your qualifying order completed the referral requirement.',
                '/account/rewards',
            );

            return ['status' => $rules['reward_approval_mode'] === 'manual' ? 'qualifying_purchase_completed' : 'rewarded', 'rewarded' => true];
        });
    }

    public function invalidateOrder(int $orderId, string $reason): void
    {
        $this->db->transaction(function () use ($orderId, $reason): void {
            $referral = $this->db->selectOne(
                'SELECT * FROM customer_referrals WHERE qualified_order_id=:order_id FOR UPDATE',
                ['order_id' => $orderId],
            );
            if ($referral === null || !in_array((string) $referral['status'], ['qualifying_purchase_completed', 'rewarded'], true)) return;

            $account = $this->ensureRewardAccount((int) $referral['referrer_id'], true);
            $points = (float) $referral['reward_points'];
            $status = (string) $referral['status'];
            if ($status === 'qualifying_purchase_completed') {
                $release = min($points, (float) $account['pending_points']);
                if ($release > 0) {
                    $this->db->execute(
                        'UPDATE reward_accounts SET pending_points=pending_points-:points,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id',
                        ['points' => $release, 'user_id' => (int) $referral['referrer_id']],
                    );
                    $this->insertLedger((int) $referral['referrer_id'], 'referral_reversal', -$release, (float) $account['available_points'], 'referral', (int) $referral['id'], $reason);
                }
            } else {
                $clawback = min($points, (float) $account['available_points']);
                if ($clawback > 0) {
                    $available = (float) $account['available_points'] - $clawback;
                    $this->db->execute(
                        'UPDATE reward_accounts SET available_points=:available,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id',
                        ['available' => $available, 'user_id' => (int) $referral['referrer_id']],
                    );
                    $this->insertLedger((int) $referral['referrer_id'], 'referral_reversal', -$clawback, $available, 'referral', (int) $referral['id'], $reason);
                }
            }
            $this->db->execute(
                "UPDATE customer_referrals SET status='rejected',rejected_reason=:reason,updated_at=CURRENT_TIMESTAMP WHERE id=:id",
                ['reason' => $reason, 'id' => (int) $referral['id']],
            );
            $this->notifications->notify((int) $referral['referrer_id'], 'rewards', 'Referral reward reversed', $reason, '/account/rewards');
        });
    }

    public function reevaluateAfterRefund(int $orderId): void
    {
        $userId = $this->db->scalar('SELECT user_id FROM orders WHERE id=:order_id', ['order_id' => $orderId]);
        if ($userId !== null) {
            $this->qualifyFromOrder((int) $userId, $orderId);
        }
    }

    /** @return array<string,mixed> */
    public function createConversion(int $userId, float $points, string $payoutMethod, array $payoutDetails): array
    {
        return $this->db->transaction(function () use ($userId, $points, $payoutMethod, $payoutDetails): array {
            $rules = $this->rules();
            if (!(bool) $rules['conversion_enabled']) {
                throw new ConflictException('Points conversion is currently unavailable.');
            }
            if (!is_finite($points) || $points <= 0 || $points < (float) $rules['minimum_conversion_points']) {
                throw new ValidationException(['points' => ['The conversion points are below the configured minimum.']]);
            }
            if (abs($points - round($points, 4)) > 0.0000001) {
                throw new ValidationException(['points' => ['Points may have no more than four decimal places.']]);
            }
            if (!in_array($payoutMethod, $rules['payout_methods'], true)) {
                throw new ValidationException(['payout_method' => ['Choose a supported payout method.']]);
            }
            if (strlen((string) json_encode($payoutDetails)) > 5000) {
                throw new ValidationException(['payout_details' => ['Payout details are too large.']]);
            }

            $amount = round(($points / (float) $rules['conversion_points']) * (float) $rules['conversion_amount'], 2);
            if ($amount < (float) $rules['minimum_withdrawal_amount'] || $amount > (float) $rules['maximum_withdrawal_amount']) {
                throw new ValidationException(['points' => ['The calculated withdrawal amount is outside the configured limits.']]);
            }

            $account = $this->ensureRewardAccount($userId, true);
            if ((bool) $account['suspended']) {
                throw new ConflictException('This reward account is suspended.');
            }
            if ((float) $account['available_points'] < $points) {
                throw new ConflictException('There are not enough available points for this conversion.');
            }

            $available = (float) $account['available_points'] - $points;
            $redeemed = (float) $account['redeemed_points'] + $points;
            $this->db->execute(
                'UPDATE reward_accounts SET available_points=:available,redeemed_points=:redeemed,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id',
                ['available' => $available, 'redeemed' => $redeemed, 'user_id' => $userId],
            );

            $reference = 'RWD-CNV-' . strtoupper(Str::randomToken(12));
            $status = $rules['withdrawal_approval_mode'] === 'automatic' ? 'approved' : 'pending';
            $this->db->execute(
                'INSERT INTO reward_conversions
                 (reference,user_id,points,amount,conversion_points,conversion_amount,payout_method,payout_details,status,reviewed_at)
                 VALUES (:reference,:user_id,:points,:amount,:conversion_points,:conversion_amount,:payout_method,:payout_details,:status,:reviewed_at)',
                [
                    'reference' => $reference,
                    'user_id' => $userId,
                    'points' => $points,
                    'amount' => $amount,
                    'conversion_points' => $rules['conversion_points'],
                    'conversion_amount' => $rules['conversion_amount'],
                    'payout_method' => $payoutMethod,
                    'payout_details' => json_encode($payoutDetails, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'status' => $status,
                    'reviewed_at' => $status === 'approved' ? gmdate('Y-m-d H:i:s') : null,
                ],
            );
            $conversionId = (int) $this->db->scalar('SELECT id FROM reward_conversions WHERE reference=:reference', ['reference' => $reference]);
            $this->insertLedger($userId, 'conversion_pending', -$points, $available, 'conversion', $conversionId, 'Points conversion requested');
            $this->notifications->notify($userId, 'rewards', 'Conversion requested', 'Your points-to-money request was submitted.', '/account/rewards');

            return ['reference' => $reference, 'points' => $this->decimal($points), 'amount' => $this->money($amount), 'status' => $status];
        });
    }

    /** @return list<array<string,mixed>> */
    public function customerConversions(int $userId): array
    {
        return $this->db->select(
            'SELECT reference,points,amount,payout_method,status,admin_note,created_at,reviewed_at,completed_at
             FROM reward_conversions WHERE user_id=:user_id ORDER BY created_at DESC,id DESC LIMIT 100',
            ['user_id' => $userId],
        );
    }

    /** @return array{rows:list<array<string,mixed>>,total:int} */
    public function adminReferrals(array $filters, int $page, int $perPage): array
    {
        [$where, $params] = $this->referralFilters($filters);
        $total = (int) $this->db->scalar(
            'SELECT COUNT(*) FROM customer_referrals cr JOIN users ru ON ru.id=cr.referrer_id JOIN users nu ON nu.id=cr.referred_id ' . $where,
            $params,
        );
        $offset = ($page - 1) * $perPage;
        $rows = $this->db->select(
            'SELECT cr.id,cr.referral_code,cr.status,cr.reward_points,cr.created_at,cr.qualified_at,cr.rewarded_at,cr.expires_at,
                    cr.referrer_id,ru.full_name AS referrer_name,ru.email AS referrer_email,
                    cr.referred_id,nu.full_name AS referred_name,nu.email AS referred_email
             FROM customer_referrals cr JOIN users ru ON ru.id=cr.referrer_id JOIN users nu ON nu.id=cr.referred_id ' . $where .
            ' ORDER BY cr.created_at DESC,cr.id DESC LIMIT ' . (int) $perPage . ' OFFSET ' . (int) $offset,
            $params,
        );

        return ['rows' => $rows, 'total' => $total];
    }

    /** @return array<string,mixed> */
    public function referralDetail(int $id): array
    {
        $row = $this->db->selectOne(
            'SELECT cr.*,ru.full_name AS referrer_name,ru.email AS referrer_email,
                    nu.full_name AS referred_name,nu.email AS referred_email
             FROM customer_referrals cr JOIN users ru ON ru.id=cr.referrer_id JOIN users nu ON nu.id=cr.referred_id
             WHERE cr.id=:id',
            ['id' => $id],
        );
        if ($row === null) {
            throw new NotFoundException('The referral does not exist.');
        }

        return $row;
    }

    public function reviewReferral(int $id, string $decision, string $note, AuthenticatedUser $actor, Request $request): array
    {
        $this->assertAdmin($actor);
        if (!in_array($decision, ['approve', 'reject', 'suspend'], true)) {
            throw new ValidationException(['decision' => ['Choose approve, reject or suspend.']]);
        }

        return $this->db->transaction(function () use ($id, $decision, $note, $actor, $request): array {
            $referral = $this->db->selectOne('SELECT * FROM customer_referrals WHERE id=:id FOR UPDATE', ['id' => $id]);
            if ($referral === null) {
                throw new NotFoundException('The referral does not exist.');
            }
            $account = $this->ensureRewardAccount((int) $referral['referrer_id'], true);
            $status = (string) $referral['status'];
            $points = (float) $referral['reward_points'];

            if ($decision === 'approve') {
                if ($status === 'rewarded') return ['id' => $id, 'status' => $status];
                if ($status !== 'qualifying_purchase_completed' || (float) $account['pending_points'] < $points) {
                    throw new ConflictException('This referral is not awaiting reward approval.');
                }
                $available = (float) $account['available_points'] + $points;
                $pending = (float) $account['pending_points'] - $points;
                $lifetime = (float) $account['lifetime_earned_points'] + $points;
                $this->db->execute(
                    'UPDATE reward_accounts SET available_points=:available,pending_points=:pending,lifetime_earned_points=:lifetime,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id',
                    ['available' => $available, 'pending' => $pending, 'lifetime' => $lifetime, 'user_id' => (int) $referral['referrer_id']],
                );
                $this->insertLedger((int) $referral['referrer_id'], 'referral_bonus', $points, $available, 'referral', $id, 'Approved referral reward');
                $status = 'rewarded';
                $this->notifications->notify((int) $referral['referrer_id'], 'rewards', 'Referral reward approved', $this->decimal($points) . ' points were added to your wallet.', '/account/rewards');
            } elseif ($decision === 'reject') {
                if ($status === 'rejected') return ['id' => $id, 'status' => $status];
                if ($status !== 'qualifying_purchase_completed' || (float) $account['pending_points'] < $points) {
                    throw new ConflictException('Only a pending referral reward can be rejected.');
                }
                $pending = (float) $account['pending_points'] - $points;
                $this->db->execute('UPDATE reward_accounts SET pending_points=:pending,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', ['pending' => $pending, 'user_id' => (int) $referral['referrer_id']]);
                $this->insertLedger((int) $referral['referrer_id'], 'referral_reversal', -$points, (float) $account['available_points'], 'referral', $id, $note !== '' ? $note : 'Referral reward rejected');
                $status = 'rejected';
                $this->notifications->notify((int) $referral['referrer_id'], 'rewards', 'Referral reward rejected', $note !== '' ? $note : 'Your referral reward was not approved.', '/account/rewards');
            } else {
                if ($status === 'suspended') return ['id' => $id, 'status' => $status];
                if ($status === 'qualifying_purchase_completed' && (float) $account['pending_points'] >= $points) {
                    $this->db->execute('UPDATE reward_accounts SET pending_points=pending_points-:points,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', ['points' => $points, 'user_id' => (int) $referral['referrer_id']]);
                    $this->insertLedger((int) $referral['referrer_id'], 'referral_reversal', -$points, (float) $account['available_points'], 'referral', $id, 'Suspended pending referral reward');
                } elseif ($status === 'rewarded') {
                    $clawback = min($points, (float) $account['available_points']);
                    if ($clawback > 0) {
                        $available = (float) $account['available_points'] - $clawback;
                        $this->db->execute('UPDATE reward_accounts SET available_points=:available,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', ['available' => $available, 'user_id' => (int) $referral['referrer_id']]);
                        $this->insertLedger((int) $referral['referrer_id'], 'referral_reversal', -$clawback, $available, 'referral', $id, 'Suspended referral reward');
                    }
                }
                $status = 'suspended';
            }

            $this->db->execute(
                'UPDATE customer_referrals SET status=:status,rejected_reason=:note,reviewed_by=:reviewed_by,reviewed_at=UTC_TIMESTAMP(),updated_at=CURRENT_TIMESTAMP WHERE id=:id',
                ['status' => $status, 'note' => $note !== '' ? $note : null, 'reviewed_by' => $actor->id, 'id' => $id],
            );
            $this->audit->record($actor, 'rewards.referral_' . $decision, 'customer_referral', $id, $request, ['status' => $status, 'note' => $note]);
            return ['id' => $id, 'status' => $status];
        });
    }

    /** @return array{rows:list<array<string,mixed>>,total:int} */
    public function adminConversions(array $filters, int $page, int $perPage): array
    {
        $whereParts = [];
        $params = [];
        if (!empty($filters['status'])) {
            $whereParts[] = 'rc.status=:status';
            $params['status'] = (string) $filters['status'];
        }
        if (!empty($filters['search'])) {
            $search = '%' . trim((string) $filters['search']) . '%';
            $whereParts[] = '(rc.reference LIKE :search_reference OR u.full_name LIKE :search_name OR u.email LIKE :search_email)';
            $params += ['search_reference' => $search, 'search_name' => $search, 'search_email' => $search];
        }
        $where = $whereParts === [] ? '' : ' WHERE ' . implode(' AND ', $whereParts);
        $total = (int) $this->db->scalar('SELECT COUNT(*) FROM reward_conversions rc JOIN users u ON u.id=rc.user_id' . $where, $params);
        $offset = ($page - 1) * $perPage;
        $rows = $this->db->select(
            'SELECT rc.id,rc.reference,rc.user_id,u.full_name,u.email,rc.points,rc.amount,rc.payout_method,rc.payout_details,
                    rc.status,rc.admin_note,rc.created_at,rc.reviewed_at,rc.completed_at
             FROM reward_conversions rc JOIN users u ON u.id=rc.user_id' . $where .
            ' ORDER BY rc.created_at DESC,rc.id DESC LIMIT ' . (int) $perPage . ' OFFSET ' . (int) $offset,
            $params,
        );
        return ['rows' => $rows, 'total' => $total];
    }

    public function decideConversion(int $id, string $decision, string $note, AuthenticatedUser $actor, Request $request): array
    {
        $this->assertAdmin($actor);
        if (!in_array($decision, ['approve', 'reject', 'complete'], true)) {
            throw new ValidationException(['decision' => ['Choose approve, reject or complete.']]);
        }

        return $this->db->transaction(function () use ($id, $decision, $note, $actor, $request): array {
            $conversion = $this->db->selectOne('SELECT * FROM reward_conversions WHERE id=:id FOR UPDATE', ['id' => $id]);
            if ($conversion === null) throw new NotFoundException('The conversion request does not exist.');
            $status = (string) $conversion['status'];
            if ($decision === 'approve') {
                if ($status === 'approved' || $status === 'completed') return ['id' => $id, 'status' => $status];
                if ($status !== 'pending') throw new ConflictException('This conversion cannot be approved.');
                $status = 'approved';
            } elseif ($decision === 'complete') {
                if ($status === 'completed') return ['id' => $id, 'status' => $status];
                if ($status !== 'approved') throw new ConflictException('Only an approved conversion can be completed.');
                $status = 'completed';
            } else {
                if ($status === 'rejected') return ['id' => $id, 'status' => $status];
                if (!in_array($status, ['pending', 'approved'], true)) throw new ConflictException('This conversion can no longer be rejected.');
                $account = $this->ensureRewardAccount((int) $conversion['user_id'], true);
                $points = (float) $conversion['points'];
                $available = (float) $account['available_points'] + $points;
                $redeemed = max(0, (float) $account['redeemed_points'] - $points);
                $this->db->execute('UPDATE reward_accounts SET available_points=:available,redeemed_points=:redeemed,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', [
                    'available' => $available,
                    'redeemed' => $redeemed,
                    'user_id' => (int) $conversion['user_id'],
                ]);
                $this->insertLedger((int) $conversion['user_id'], 'conversion_reversal', $points, $available, 'conversion', $id, $note !== '' ? $note : 'Conversion rejected; points returned');
                $status = 'rejected';
                $this->notifications->notify((int) $conversion['user_id'], 'rewards', 'Conversion request rejected', $note !== '' ? $note : 'Your conversion request was rejected and points were returned.', '/account/rewards');
            }

            $this->db->execute(
                'UPDATE reward_conversions SET status=:status,admin_note=:note,reviewed_by=:reviewed_by,
                 reviewed_at=COALESCE(reviewed_at,UTC_TIMESTAMP()),completed_at=:completed_at,updated_at=CURRENT_TIMESTAMP WHERE id=:id',
                [
                    'status' => $status,
                    'note' => $note !== '' ? $note : null,
                    'reviewed_by' => $actor->id,
                    'completed_at' => $status === 'completed' ? gmdate('Y-m-d H:i:s') : null,
                    'id' => $id,
                ],
            );
            if ($decision !== 'reject') {
                $this->notifications->notify(
                    (int) $conversion['user_id'],
                    'rewards',
                    $status === 'completed' ? 'Conversion completed' : 'Conversion approved',
                    $status === 'completed' ? 'Your payout has been marked as completed.' : 'Your points-to-money request was approved.',
                    '/account/rewards',
                );
            }
            $this->audit->record($actor, 'rewards.conversion_' . $decision, 'reward_conversion', $id, $request, ['status' => $status, 'note' => $note]);
            return ['id' => $id, 'status' => $status];
        });
    }

    /** @return array<string,mixed> */
    public function adminSettings(): array
    {
        return $this->rules();
    }

    /** @return array<string,mixed> */
    public function updateSettings(array $changes, AuthenticatedUser $actor, Request $request): array
    {
        $this->assertAdmin($actor);
        $columns = [
            'enabled' => 'bool', 'referrals_enabled' => 'bool', 'referral_reward_points' => 'decimal',
            'welcome_bonus_points' => 'decimal', 'minimum_qualifying_purchase' => 'money',
            'qualifying_order_status' => 'order_status', 'maximum_referrals_per_customer' => 'nullable_int',
            'referral_eligibility_rules' => 'json', 'reward_approval_mode' => 'reward_mode',
            'referral_expiration_days' => 'nullable_int', 'fraud_prevention_rules' => 'json',
            'conversion_enabled' => 'bool', 'conversion_points' => 'positive_decimal',
            'conversion_amount' => 'positive_money', 'minimum_conversion_points' => 'positive_decimal',
            'minimum_withdrawal_amount' => 'money', 'maximum_withdrawal_amount' => 'money',
            'payout_methods' => 'payout_methods', 'withdrawal_approval_mode' => 'withdrawal_mode',
            'withdrawal_processing_days' => 'int', 'purchase_spend_per_point' => 'positive_money',
            'points_per_purchase_unit' => 'positive_decimal', 'redemption_points_for_value' => 'positive_decimal',
            'reward_value_per_redemption' => 'positive_money', 'minimum_purchase' => 'money',
            'maximum_redemption_value' => 'money',
        ];
        $validated = [];
        foreach ($changes as $key => $value) {
            if (!isset($columns[$key])) continue;
            $validated[$key] = $this->validateSetting($key, $value, $columns[$key]);
        }
        if ($validated === []) throw new ValidationException(['settings' => ['At least one valid setting is required.']]);

        $current = $this->rules();
        $minimum = (float) ($validated['minimum_withdrawal_amount'] ?? $current['minimum_withdrawal_amount']);
        $maximum = (float) ($validated['maximum_withdrawal_amount'] ?? $current['maximum_withdrawal_amount']);
        if ($minimum > $maximum) throw new ValidationException(['maximum_withdrawal_amount' => ['Must be greater than or equal to the minimum withdrawal amount.']]);

        $setters = [];
        $params = [];
        foreach ($validated as $key => $value) {
            $setters[] = $key . '=:' . $key;
            $params[$key] = is_array($value) ? json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) : $value;
        }
        $this->db->transaction(function () use ($setters, $params, $actor, $request, $validated): void {
            $this->db->execute('UPDATE reward_rules SET ' . implode(',', $setters) . ',updated_at=CURRENT_TIMESTAMP WHERE id=1', $params);
            $this->audit->record($actor, 'rewards.settings_updated', 'reward_rules', 1, $request, ['fields' => array_keys($validated)]);
        });
        return $this->rules();
    }

    /** @return array<string,mixed> */
    public function statistics(): array
    {
        $referrals = $this->db->selectOne(
            "SELECT COUNT(*) total, SUM(status='registered') registered,
                    SUM(status='qualifying_purchase_completed') awaiting_approval,
                    SUM(status='rewarded') rewarded,SUM(status='rejected') rejected,SUM(status='suspended') suspended
             FROM customer_referrals",
        ) ?? [];
        $conversions = $this->db->selectOne(
            "SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN status IN ('pending','approved') THEN amount ELSE 0 END),0) outstanding_amount,
                    COALESCE(SUM(CASE WHEN status='completed' THEN amount ELSE 0 END),0) completed_amount,
                    COALESCE(SUM(CASE WHEN status='completed' THEN points ELSE 0 END),0) completed_points
             FROM reward_conversions",
        ) ?? [];
        return ['referrals' => $referrals, 'conversions' => $conversions];
    }

    public function exportCsv(string $type): string
    {
        $stream = fopen('php://temp', 'r+');
        if ($stream === false) throw new \RuntimeException('Unable to prepare the report.');

        if ($type === 'referrals') {
            fputcsv($stream, ['Referral ID', 'Code', 'Status', 'Reward points', 'Referrer', 'Referrer email', 'Referred customer', 'Referred email', 'Created at'], ',', '"', '\\');
            foreach ($this->adminReferrals([], 1, 50000)['rows'] as $row) {
                fputcsv($stream, $this->csvRow([
                    $row['id'], $row['referral_code'], $row['status'], $row['reward_points'],
                    $row['referrer_name'], $row['referrer_email'], $row['referred_name'], $row['referred_email'], $row['created_at'],
                ]), ',', '"', '\\');
            }
        } elseif ($type === 'conversions') {
            fputcsv($stream, ['Reference', 'Status', 'Customer', 'Customer email', 'Points', 'Amount TZS', 'Payout method', 'Created at'], ',', '"', '\\');
            foreach ($this->adminConversions([], 1, 50000)['rows'] as $row) {
                fputcsv($stream, $this->csvRow([
                    $row['reference'], $row['status'], $row['full_name'], $row['email'],
                    $row['points'], $row['amount'], $row['payout_method'], $row['created_at'],
                ]), ',', '"', '\\');
            }
        } else {
            fclose($stream);
            throw new ValidationException(['type' => ['Choose referrals or conversions.']]);
        }

        rewind($stream);
        $csv = stream_get_contents($stream);
        fclose($stream);
        return is_string($csv) ? $csv : '';
    }

    /** @return array<string,mixed> */
    public function rules(): array
    {
        $row = $this->db->selectOne('SELECT * FROM reward_rules WHERE id=1 LIMIT 1') ?? [];
        $decode = static function (mixed $value, array $fallback): array {
            if (is_array($value)) return $value;
            if (!is_string($value) || $value === '') return $fallback;
            $decoded = json_decode($value, true);
            return is_array($decoded) ? $decoded : $fallback;
        };
        return [
            'enabled' => (bool) ($row['enabled'] ?? true),
            'referrals_enabled' => (bool) ($row['referrals_enabled'] ?? true),
            'referral_reward_points' => $this->decimal((float) ($row['referral_reward_points'] ?? 100)),
            'welcome_bonus_points' => $this->decimal((float) ($row['welcome_bonus_points'] ?? 0)),
            'minimum_qualifying_purchase' => $this->money((float) ($row['minimum_qualifying_purchase'] ?? 0)),
            'qualifying_order_status' => (string) ($row['qualifying_order_status'] ?? 'delivered'),
            'maximum_referrals_per_customer' => isset($row['maximum_referrals_per_customer']) ? (int) $row['maximum_referrals_per_customer'] : null,
            'referral_eligibility_rules' => $decode($row['referral_eligibility_rules'] ?? null, ['first_order_only' => true, 'require_verified_email' => true]),
            'reward_approval_mode' => (string) ($row['reward_approval_mode'] ?? 'automatic'),
            'referral_expiration_days' => isset($row['referral_expiration_days']) ? (int) $row['referral_expiration_days'] : null,
            'fraud_prevention_rules' => $decode($row['fraud_prevention_rules'] ?? null, ['reject_self_referrals' => true, 'one_attribution_per_customer' => true]),
            'conversion_enabled' => (bool) ($row['conversion_enabled'] ?? false),
            'conversion_points' => $this->decimal((float) ($row['conversion_points'] ?? 100)),
            'conversion_amount' => $this->money((float) ($row['conversion_amount'] ?? 1000)),
            'minimum_conversion_points' => $this->decimal((float) ($row['minimum_conversion_points'] ?? 100)),
            'minimum_withdrawal_amount' => $this->money((float) ($row['minimum_withdrawal_amount'] ?? 1000)),
            'maximum_withdrawal_amount' => $this->money((float) ($row['maximum_withdrawal_amount'] ?? 1000000)),
            'payout_methods' => $decode($row['payout_methods'] ?? null, ['mobile_money', 'bank_transfer']),
            'withdrawal_approval_mode' => (string) ($row['withdrawal_approval_mode'] ?? 'manual'),
            'withdrawal_processing_days' => (int) ($row['withdrawal_processing_days'] ?? 5),
            'purchase_spend_per_point' => $this->money((float) ($row['purchase_spend_per_point'] ?? 1000)),
            'points_per_purchase_unit' => $this->decimal((float) ($row['points_per_purchase_unit'] ?? 1)),
            'redemption_points_for_value' => $this->decimal((float) ($row['redemption_points_for_value'] ?? 100)),
            'reward_value_per_redemption' => $this->money((float) ($row['reward_value_per_redemption'] ?? 1000)),
            'minimum_purchase' => $this->money((float) ($row['minimum_purchase'] ?? 0)),
            'maximum_redemption_value' => $this->money((float) ($row['maximum_redemption_value'] ?? 50000)),
        ];
    }

    private function ensureReferralCode(int $userId): string
    {
        $existing = $this->db->selectOne('SELECT code FROM referral_codes WHERE user_id=:user_id LIMIT 1', ['user_id' => $userId]);
        if ($existing !== null) return (string) $existing['code'];

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $code = 'RZ' . strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', Str::randomToken(12)) ?: '', 0, 10));
            $this->db->execute('INSERT IGNORE INTO referral_codes (user_id,code) VALUES (:user_id,:code)', ['user_id' => $userId, 'code' => $code]);
            $existing = $this->db->selectOne('SELECT code FROM referral_codes WHERE user_id=:user_id LIMIT 1', ['user_id' => $userId]);
            if ($existing !== null) return (string) $existing['code'];
        }
        throw new ConflictException('Unable to allocate a unique referral code.');
    }

    /** @return array<string,mixed> */
    private function ensureRewardAccount(int $userId, bool $lock = false): array
    {
        $this->db->execute('INSERT IGNORE INTO reward_accounts (user_id) VALUES (:user_id)', ['user_id' => $userId]);
        return $this->db->selectOne(
            'SELECT * FROM reward_accounts WHERE user_id=:user_id' . ($lock ? ' FOR UPDATE' : ''),
            ['user_id' => $userId],
        ) ?? [];
    }

    private function creditWelcomeBonus(int $userId, float $points): void
    {
        $account = $this->ensureRewardAccount($userId, true);
        $existing = $this->db->selectOne(
            "SELECT id FROM reward_transactions WHERE user_id=:user_id AND type='promotional_bonus' AND source_type='welcome' AND source_id=:source_id",
            ['user_id' => $userId, 'source_id' => $userId],
        );
        if ($existing !== null) return;
        $available = (float) $account['available_points'] + $points;
        $lifetime = (float) $account['lifetime_earned_points'] + $points;
        $this->db->execute('UPDATE reward_accounts SET available_points=:available,lifetime_earned_points=:lifetime,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', [
            'available' => $available,
            'lifetime' => $lifetime,
            'user_id' => $userId,
        ]);
        $this->insertLedger($userId, 'promotional_bonus', $points, $available, 'welcome', $userId, 'New customer welcome bonus');
        $this->notifications->notify($userId, 'rewards', 'Welcome bonus added', $this->decimal($points) . ' points were added to your wallet.', '/account/rewards');
    }

    private function creditReferral(int $userId, int $referralId, float $points): void
    {
        $account = $this->ensureRewardAccount($userId, true);
        $existing = $this->db->selectOne(
            "SELECT id FROM reward_transactions WHERE user_id=:user_id AND type='referral_bonus' AND source_type='referral' AND source_id=:source_id",
            ['user_id' => $userId, 'source_id' => $referralId],
        );
        if ($existing !== null) return;
        $available = (float) $account['available_points'] + $points;
        $lifetime = (float) $account['lifetime_earned_points'] + $points;
        $this->db->execute('UPDATE reward_accounts SET available_points=:available,lifetime_earned_points=:lifetime,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', [
            'available' => $available,
            'lifetime' => $lifetime,
            'user_id' => $userId,
        ]);
        $this->insertLedger($userId, 'referral_bonus', $points, $available, 'referral', $referralId, 'Referral reward');
    }

    private function insertLedger(int $userId, string $type, float $points, float $balance, string $sourceType, int $sourceId, string $reason): void
    {
        $this->db->execute(
            'INSERT INTO reward_transactions
             (reference,user_id,type,points,balance_after,source_type,source_id,source_reference,reason)
             VALUES (:reference,:user_id,:type,:points,:balance_after,:source_type,:source_id,:source_reference,:reason)',
            [
                'reference' => 'RWD-TXN-' . strtoupper(Str::randomToken(12)),
                'user_id' => $userId,
                'type' => $type,
                'points' => $points,
                'balance_after' => $balance,
                'source_type' => $sourceType,
                'source_id' => $sourceId,
                'source_reference' => $sourceType . ':' . $sourceId,
                'reason' => $reason,
            ],
        );
    }

    private function rejectReferral(int $id, string $reason): void
    {
        $this->db->execute(
            "UPDATE customer_referrals SET status='rejected',rejected_reason=:reason,updated_at=CURRENT_TIMESTAMP WHERE id=:id",
            ['reason' => $reason, 'id' => $id],
        );
    }

    /** @param list<mixed> $values
     *  @return list<mixed>
     */
    private function csvRow(array $values): array
    {
        return array_map(static function (mixed $value): mixed {
            if (!is_string($value) || !preg_match('/^[\s]*[=+@-]/', $value)) return $value;
            return "'" . $value;
        }, $values);
    }

    private function assertAdmin(AuthenticatedUser $actor): void
    {
        if (!$actor->isAdmin()) {
            throw new \Shopio\Exceptions\AuthorizationException('Administrator access is required.');
        }
    }

    /** @return array{0:string,1:array<string,mixed>} */
    private function referralFilters(array $filters): array
    {
        $whereParts = [];
        $params = [];
        if (!empty($filters['status'])) {
            $whereParts[] = 'cr.status=:status';
            $params['status'] = (string) $filters['status'];
        }
        if (!empty($filters['search'])) {
            $search = '%' . trim((string) $filters['search']) . '%';
            $whereParts[] = '(cr.referral_code LIKE :search_code OR ru.full_name LIKE :search_referrer_name OR ru.email LIKE :search_referrer_email OR nu.full_name LIKE :search_referred_name OR nu.email LIKE :search_referred_email)';
            $params += [
                'search_code' => $search,
                'search_referrer_name' => $search,
                'search_referrer_email' => $search,
                'search_referred_name' => $search,
                'search_referred_email' => $search,
            ];
        }
        return [$whereParts === [] ? '' : ' WHERE ' . implode(' AND ', $whereParts), $params];
    }

    private function validateSetting(string $key, mixed $value, string $type): mixed
    {
        if ($type === 'bool') {
            if (!in_array($value, [true, false, 0, 1, '0', '1'], true)) throw new ValidationException([$key => ['Must be true or false.']]);
            return (int) (bool) $value;
        }
        if ($type === 'json' || $type === 'payout_methods') {
            if (is_string($value)) {
                $decoded = json_decode($value, true);
                if (!is_array($decoded)) throw new ValidationException([$key => ['Must be valid JSON.']]);
                $value = $decoded;
            }
            if (!is_array($value)) throw new ValidationException([$key => ['Must be an object or list.']]);
            if ($type === 'payout_methods') {
                $methods = array_values(array_unique(array_filter(array_map(static fn ($method): string => strtolower(trim((string) $method)), $value))));
                if (count($methods) > 20 || array_filter($methods, static fn (string $method): bool => !preg_match('/^[a-z0-9_-]{2,60}$/', $method))) {
                    throw new ValidationException([$key => ['Payout methods must be valid method identifiers.']]);
                }
                return $methods;
            }
            if (strlen((string) json_encode($value)) > 4000) throw new ValidationException([$key => ['Configuration is too large.']]);
            return $value;
        }
        if ($type === 'nullable_int' && ($value === null || $value === '')) return null;
        if ($type === 'order_status' && in_array($value, ['confirmed', 'processing', 'partially_shipped', 'shipped', 'delivered'], true)) return $value;
        if ($type === 'reward_mode' && in_array($value, ['automatic', 'manual'], true)) return $value;
        if ($type === 'withdrawal_mode' && in_array($value, ['manual', 'automatic'], true)) return $value;
        if (in_array($type, ['decimal', 'money', 'positive_decimal', 'positive_money'], true)) {
            if (!is_numeric($value) || !is_finite((float) $value) || (float) $value < 0
                || (str_starts_with($type, 'positive_') && (float) $value <= 0)) {
                throw new ValidationException([$key => ['Must be a valid non-negative number.']]);
            }
            return (float) $value;
        }
        if (in_array($type, ['nullable_int', 'int'], true)) {
            if (filter_var($value, FILTER_VALIDATE_INT) === false || (int) $value < ($type === 'nullable_int' ? 1 : 0)) {
                throw new ValidationException([$key => ['Must be a valid positive integer.']]);
            }
            return (int) $value;
        }
        throw new ValidationException([$key => ['The setting value is invalid.']]);
    }

    private function decimal(float $value): string
    {
        return number_format($value, 4, '.', '');
    }

    private function money(float $value): string
    {
        return number_format($value, 2, '.', '');
    }
}