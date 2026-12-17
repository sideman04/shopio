<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\ValidationException;
use Shopio\Support\Str;

final class RewardsService
{
    public function __construct(private readonly Database $db)
    {
    }

    /** @return array<string,mixed> */
    public function wallet(int $userId): array
    {
        $account = $this->ensureAccount($userId);
        $rules = $this->rules();
        $tier = $this->tierForPoints((float) $account['qualifying_purchase_points']);
        $history = $this->db->select(
            'SELECT reference,type,points,balance_after,source_type,source_reference,reason,expires_at,created_at
             FROM reward_transactions WHERE user_id=:user_id ORDER BY created_at DESC,id DESC LIMIT 100',
            ['user_id' => $userId],
        );

        $available = (float) $account['available_points'];
        $valuePerHundred = (float) $rules['reward_value_per_redemption'];
        $pointsPerValue = (float) $rules['redemption_points_for_value'];
        $rewardValue = $pointsPerValue > 0 ? ($available / $pointsPerValue) * $valuePerHundred : 0.0;
        $conversionPoints = (float) $rules['conversion_points'];
        $cashEquivalentBalance = $conversionPoints > 0
            ? ($available / $conversionPoints) * (float) $rules['conversion_amount']
            : 0.0;

        return [
            'availablePoints' => $this->decimal($available),
            'pendingPoints' => $this->decimal((float) $account['pending_points']),
            'lifetimeEarnedPoints' => $this->decimal((float) $account['lifetime_earned_points']),
            'redeemedPoints' => $this->decimal((float) $account['redeemed_points']),
            'rewardValue' => $this->money($rewardValue),
            'cashEquivalentBalance' => $this->money($cashEquivalentBalance),
            'tier' => $tier,
            'suspended' => (bool) $account['suspended'],
            'rules' => $rules,
            'transactions' => $history,
            'campaigns' => $this->activeCampaigns(),
        ];
    }

    /** @return array<string,mixed> */
    public function quote(int $userId, float $orderTotal): array
    {
        $account = $this->ensureAccount($userId);
        $rules = $this->rules();
        if (!(bool) $rules['enabled']) {
            return ['eligible' => false, 'maximumPoints' => '0.0000', 'maximumDiscount' => '0.00', 'reason' => 'Rewards are unavailable.'];
        }
        if ((bool) $account['suspended']) {
            return ['eligible' => false, 'maximumPoints' => '0.0000', 'maximumDiscount' => '0.00', 'reason' => 'This reward account is suspended.'];
        }

        $minimum = (float) $rules['minimum_purchase'];
        if ($orderTotal < $minimum) {
            return ['eligible' => false, 'maximumPoints' => '0.0000', 'maximumDiscount' => '0.00', 'reason' => 'Minimum purchase is not met.'];
        }

        $pointsPerValue = (float) $rules['redemption_points_for_value'];
        $valuePerPoints = (float) $rules['reward_value_per_redemption'];
        $maximumByPoints = (float) $account['available_points'];
        $maximumByOrder = $valuePerPoints > 0 ? ($orderTotal / $valuePerPoints) * $pointsPerValue : 0.0;
        $maximumByLimit = (float) $rules['maximum_redemption_value'];
        $maximumValue = min($orderTotal, $maximumByLimit, ($maximumByPoints / $pointsPerValue) * $valuePerPoints);
        $maximumPoints = $pointsPerValue > 0 ? floor(($maximumValue / $valuePerPoints) * $pointsPerValue + 0.0000001) : 0.0;
        $discount = $pointsPerValue > 0 ? ($maximumPoints / $pointsPerValue) * $valuePerPoints : 0.0;

        return [
            'eligible' => $maximumPoints >= 1,
            'maximumPoints' => $this->decimal($maximumPoints),
            'maximumDiscount' => $this->money(min($orderTotal, $discount)),
        ];
    }

    public function reserveForOrder(int $userId, int $orderId, float $points, float $orderTotal): array
    {
        return $this->db->transaction(function () use ($userId, $orderId, $points, $orderTotal): array {
            $existing = $this->db->selectOne('SELECT id,status,points,discount_amount FROM reward_redemptions WHERE order_id=:order_id LIMIT 1', ['order_id' => $orderId]);
            if ($existing !== null) {
                return [
                    'reference' => (string) $this->db->scalar('SELECT reference FROM reward_redemptions WHERE id=:id', ['id' => (int) $existing['id']]),
                    'points' => $this->decimal((float) $existing['points']),
                    'discountAmount' => $this->money((float) $existing['discount_amount']),
                    'status' => (string) $existing['status'],
                ];
            }
            if ($points <= 0) return ['reference' => null, 'points' => '0.0000', 'discountAmount' => '0.00', 'status' => 'cancelled'];

            $quote = $this->quote($userId, $orderTotal);
            if (!$quote['eligible'] || $points > (float) $quote['maximumPoints']) {
                throw new ValidationException(['points' => ['The requested reward points are not redeemable.']]);
            }

            $account = $this->ensureAccount($userId, true);
            if ((float) $account['available_points'] < $points) {
                throw new ConflictException('Reward points changed while checkout was in progress.');
            }

            $rules = $this->rules();
            $discount = ($points / (float) $rules['redemption_points_for_value']) * (float) $rules['reward_value_per_redemption'];
            $discount = min($orderTotal, $discount);
            $reference = 'RWD-RDM-' . strtoupper(Str::randomToken(12));

            $this->db->execute(
                'UPDATE reward_accounts SET available_points=available_points-:points, redeemed_points=redeemed_points+:points, updated_at=CURRENT_TIMESTAMP
                 WHERE user_id=:user_id AND available_points>=:check_points',
                ['points' => $points, 'check_points' => $points, 'user_id' => $userId],
            );

            $this->db->execute(
                'INSERT INTO reward_redemptions (reference,user_id,order_id,points,discount_amount,status)
                 VALUES (:reference,:user_id,:order_id,:points,:discount_amount,\'reserved\')',
                ['reference' => $reference, 'user_id' => $userId, 'order_id' => $orderId, 'points' => $points, 'discount_amount' => $discount],
            );

            $locked = $this->ensureAccount($userId, true);
            $this->db->execute(
                'INSERT INTO reward_transactions
                 (reference,user_id,type,points,balance_after,source_type,source_id,source_reference,reason)
                 VALUES (:reference,:user_id,\'redeemed\',:points,:balance_after,\'order\',:order_id,:source_reference,\'Checkout redemption\')',
                [
                    'reference' => 'RWD-TXN-' . strtoupper(Str::randomToken(12)),
                    'user_id' => $userId,
                    'points' => -$points,
                    'balance_after' => (float) $locked['available_points'],
                    'order_id' => $orderId,
                    'source_reference' => $reference,
                ],
            );

            return ['reference' => $reference, 'points' => $this->decimal($points), 'discountAmount' => $this->money($discount), 'status' => 'reserved'];
        });
    }

    public function awardPurchase(int $userId, int $orderId, float $eligibleTotal): array
    {
        $rules = $this->rules();
        if (!(bool) $rules['enabled']) return ['points' => '0.0000', 'reference' => null];

        $sourceReference = 'RWD-ORDER-' . $orderId;
        $existing = $this->db->selectOne(
            'SELECT reference,points,balance_after FROM reward_transactions
             WHERE user_id=:user_id AND source_type=:source_type AND source_id=:source_id AND type=:type LIMIT 1',
            ['user_id' => $userId, 'source_type' => 'order', 'source_id' => $orderId, 'type' => 'earned'],
        );
        if ($existing !== null) return ['points' => $this->decimal((float) $existing['points']), 'reference' => (string) $existing['reference']];

        return $this->db->transaction(function () use ($userId, $orderId, $eligibleTotal, $rules, $sourceReference): array {
            $tier = $this->tierForPoints((float) $this->ensureAccount($userId, true)['qualifying_purchase_points']);
            $base = ($eligibleTotal / (float) $rules['purchase_spend_per_point']) * (float) $rules['points_per_purchase_unit'];
            $bonus = $base * ((float) $tier['bonus_percent'] / 100);
            $points = floor(($base + $bonus) * 10000 + 0.000001) / 10000;
            if ($points <= 0) return ['points' => '0.0000', 'reference' => null];

            $account = $this->ensureAccount($userId, true);
            $available = (float) $account['available_points'] + $points;
            $lifetime = (float) $account['lifetime_earned_points'] + $points;
            $qualifying = (float) $account['qualifying_purchase_points'] + $points;

            $this->db->execute(
                'UPDATE reward_accounts SET available_points=:available,lifetime_earned_points=:lifetime,
                 qualifying_purchase_points=:qualifying,tier_code=:tier,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id',
                ['available' => $available, 'lifetime' => $lifetime, 'qualifying' => $qualifying, 'tier' => $this->tierForPoints($qualifying)['code'], 'user_id' => $userId],
            );

            $reference = 'RWD-EARN-' . strtoupper(Str::randomToken(12));
            $this->db->execute(
                'INSERT INTO reward_transactions
                 (reference,user_id,type,points,balance_after,source_type,source_id,source_reference,reason)
                 VALUES (:reference,:user_id,\'earned\',:points,:balance_after,\'order\',:order_id,:source_reference,\'Completed purchase\')',
                ['reference' => $reference, 'user_id' => $userId, 'points' => $points, 'balance_after' => $available, 'order_id' => $orderId, 'source_reference' => $sourceReference],
            );

            return ['points' => $this->decimal($points), 'reference' => $reference];
        });
    }

    public function reversePurchase(int $userId, int $orderId, string $reason): void
    {
        $existing = $this->db->selectOne(
            'SELECT points,reference FROM reward_transactions
             WHERE user_id=:user_id AND source_type=\'order\' AND source_id=:order_id AND type=\'earned\' LIMIT 1',
            ['user_id' => $userId, 'order_id' => $orderId],
        );
        if ($existing !== null) {
            $this->db->transaction(function () use ($userId, $orderId, $existing, $reason): void {
                $reversed = $this->db->selectOne(
                    'SELECT id FROM reward_transactions WHERE user_id=:user_id AND source_type=\'order\' AND source_id=:order_id AND type=\'reversed\' LIMIT 1',
                    ['user_id' => $userId, 'order_id' => $orderId],
                );
                if ($reversed !== null) return;
                $points = (float) $existing['points'];
                $account = $this->ensureAccount($userId, true);
                $available = max(0, (float) $account['available_points'] - $points);
                $this->db->execute('UPDATE reward_accounts SET available_points=:available,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', ['available' => $available, 'user_id' => $userId]);
                $this->db->execute(
                    'INSERT INTO reward_transactions (reference,user_id,type,points,balance_after,source_type,source_id,source_reference,reason)
                     VALUES (:reference,:user_id,\'reversed\',:points,:balance_after,\'order\',:order_id,:source_reference,:reason)',
                    ['reference' => 'RWD-REV-' . strtoupper(Str::randomToken(12)), 'user_id' => $userId, 'points' => -$points, 'balance_after' => $available, 'order_id' => $orderId, 'source_reference' => (string) $existing['reference'], 'reason' => $reason],
                );
            });
        }

        $this->db->execute(
            "UPDATE reward_redemptions SET status='reversed',updated_at=CURRENT_TIMESTAMP WHERE order_id=:order_id AND status IN ('reserved','applied')",
            ['order_id' => $orderId],
        );
    }

    public function adminAdjust(AuthenticatedUser $auth, int $userId, float $points, string $reason): array
    {
        if (!$auth->isAdmin()) throw new AuthorizationException('Administrator access is required.');
        if (abs($points) < 0.0001) throw new ValidationException(['points' => ['Adjustment must not be zero.']]);
        if (trim($reason) === '') throw new ValidationException(['reason' => ['A reason is required.']]);

        return $this->db->transaction(function () use ($auth, $userId, $points, $reason): array {
            $account = $this->ensureAccount($userId, true);
            $available = (float) $account['available_points'] + $points;
            if ($available < 0) throw new ValidationException(['points' => ['Adjustment would make the balance negative.']]);
            $this->db->execute('UPDATE reward_accounts SET available_points=:available,updated_at=CURRENT_TIMESTAMP WHERE user_id=:user_id', ['available' => $available, 'user_id' => $userId]);
            $reference = 'RWD-ADM-' . strtoupper(Str::randomToken(12));
            $this->db->execute(
                'INSERT INTO reward_transactions (reference,user_id,type,points,balance_after,source_type,source_id,source_reference,reason)
                 VALUES (:reference,:user_id,\'admin_adjustment\',:points,:balance_after,\'admin\',:admin_id,:source_reference,:reason)',
                ['reference' => $reference, 'user_id' => $userId, 'points' => $points, 'balance_after' => $available, 'admin_id' => $auth->id, 'source_reference' => 'manual-adjustment', 'reason' => $reason],
            );
            return ['reference' => $reference, 'availablePoints' => $this->decimal($available)];
        });
    }

    /** @return array<string,mixed> */
    private function ensureAccount(int $userId, bool $lock = false): array
    {
        $existing = $lock
            ? $this->db->selectOne('SELECT * FROM reward_accounts WHERE user_id=:user_id FOR UPDATE', ['user_id' => $userId])
            : $this->db->selectOne('SELECT * FROM reward_accounts WHERE user_id=:user_id LIMIT 1', ['user_id' => $userId]);
        if ($existing !== null) return $existing;
        $this->db->execute('INSERT IGNORE INTO reward_accounts (user_id) VALUES (:user_id)', ['user_id' => $userId]);
        return $this->db->selectOne('SELECT * FROM reward_accounts WHERE user_id=:user_id LIMIT 1', ['user_id' => $userId]) ?? [];
    }

    /** @return array<string,mixed> */
    private function rules(): array
    {
        $row = $this->db->selectOne('SELECT * FROM reward_rules WHERE id=1 LIMIT 1') ?? [];
        $enabled = (bool) ($row['enabled'] ?? 1);
        $purchaseSpendPerPoint = (float) ($row['purchase_spend_per_point'] ?? 1000);
        $pointsPerPurchaseUnit = (float) ($row['points_per_purchase_unit'] ?? 1);
        $redemptionPointsForValue = (float) ($row['redemption_points_for_value'] ?? 100);
        $rewardValuePerRedemption = (float) ($row['reward_value_per_redemption'] ?? 1000);
        $minimumPurchase = (float) ($row['minimum_purchase'] ?? 0);
        $maximumRedemptionValue = (float) ($row['maximum_redemption_value'] ?? 50000);

        return [
            'enabled' => $enabled,
            'purchaseSpendPerPoint' => $this->money((float) ($row['purchase_spend_per_point'] ?? 1000)),
            'pointsPerPurchaseUnit' => $this->decimal((float) ($row['points_per_purchase_unit'] ?? 1)),
            'redemptionPointsForValue' => $this->decimal((float) ($row['redemption_points_for_value'] ?? 100)),
            'rewardValuePerRedemption' => $this->money((float) ($row['reward_value_per_redemption'] ?? 1000)),
            'minimumPurchase' => $this->money((float) ($row['minimum_purchase'] ?? 0)),
            'maximumRedemptionValue' => $this->money($maximumRedemptionValue),
            'purchase_spend_per_point' => $purchaseSpendPerPoint,
            'points_per_purchase_unit' => $pointsPerPurchaseUnit,
            'redemption_points_for_value' => $redemptionPointsForValue,
            'reward_value_per_redemption' => $rewardValuePerRedemption,
            'minimum_purchase' => $minimumPurchase,
            'maximum_redemption_value' => $maximumRedemptionValue,
            'conversion_enabled' => (bool) ($row['conversion_enabled'] ?? false),
            'conversion_points' => (float) ($row['conversion_points'] ?? 100),
            'conversion_amount' => (float) ($row['conversion_amount'] ?? 1000),
            'minimum_conversion_points' => (float) ($row['minimum_conversion_points'] ?? 100),
            'minimum_withdrawal_amount' => (float) ($row['minimum_withdrawal_amount'] ?? 1000),
            'maximum_withdrawal_amount' => (float) ($row['maximum_withdrawal_amount'] ?? 1000000),
        ];
    }

    /** @return array<string,mixed> */
    private function tierForPoints(float $points): array
    {
        $tier = $this->db->selectOne(
            'SELECT code,name,qualification_points,bonus_percent,benefits FROM reward_tiers
             WHERE qualification_points<=:points ORDER BY qualification_points DESC LIMIT 1',
            ['points' => $points],
        ) ?? ['code' => 'bronze', 'name' => 'Bronze', 'qualification_points' => 0, 'bonus_percent' => 0, 'benefits' => null];
        $benefits = is_string($tier['benefits']) ? json_decode((string) $tier['benefits'], true) : null;
        return [
            'code' => (string) $tier['code'],
            'name' => (string) $tier['name'],
            'qualificationPoints' => (int) $tier['qualification_points'],
            'bonusPercent' => $this->decimal((float) $tier['bonus_percent']),
            'benefits' => is_array($benefits) ? $benefits : [],
        ];
    }

    /** @return list<array<string,mixed>> */
    private function activeCampaigns(): array
    {
        return $this->db->select(
            "SELECT name,description,bonus_points,start_at,end_at FROM reward_campaigns
             WHERE status='active' AND start_at<=UTC_TIMESTAMP() AND end_at>=UTC_TIMESTAMP()
             ORDER BY start_at DESC",
        );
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
