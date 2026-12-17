<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;

final class ReferralRewardsSchemaTest extends TestCase
{
    public function testMigrationExtendsExistingRewardsWithoutCreatingAnotherWallet(): void
    {
        $root = dirname(__DIR__, 5);
        $path = $root . '/production/database/migrations/0016_referrals_rewards_management.sql';
        $this->assertFileExists($path);
        $sql = file_get_contents($path);
        $this->assertIsString($sql);
        $this->assertStringContainsString('ALTER TABLE reward_rules', $sql);
        $this->assertStringContainsString('ALTER TABLE reward_transactions', $sql);
        $this->assertStringContainsString('ALTER TABLE customer_referrals', $sql);
        $this->assertStringContainsString('CREATE TABLE IF NOT EXISTS referral_codes', $sql);
        $this->assertStringContainsString('UNIQUE KEY uq_referral_code_user (user_id)', $sql);
        $this->assertStringContainsString('CREATE TABLE IF NOT EXISTS reward_conversions', $sql);
        $this->assertStringContainsString("'qualifying_purchase_completed'", $sql);
        $this->assertStringContainsString("'conversion_reversal'", $sql);
        $this->assertStringNotContainsString('CREATE TABLE IF NOT EXISTS reward_accounts', $sql);

        $snapshot = file_get_contents($root . '/production/database/production.sql');
        $this->assertIsString($snapshot);
        $this->assertStringContainsString('CREATE TABLE reward_conversions', $snapshot);
        $this->assertStringContainsString('CREATE TABLE referral_codes', $snapshot);
    }

    public function testReferralAndConversionServiceUsesLockedStateAndUniqueLedgerSources(): void
    {
        $service = file_get_contents(dirname(__DIR__, 5) . '/production/backend-production/app/Services/ReferralRewardsService.php');
        $this->assertIsString($service);
        $this->assertTrue(str_contains($service, 'WHERE referred_id=:user_id FOR UPDATE'), 'Referral qualification must lock its unique attribution.');
        $this->assertTrue(str_contains($service, 'SELECT * FROM reward_accounts WHERE user_id=:user_id'), 'Wallet mutations must use the existing reward account.');
        $this->assertTrue(str_contains($service, "'referral', \$referralId, 'Referral reward'"), 'Referral awards must use the referral id as their ledger source.');
        $this->assertTrue(str_contains($service, "'conversion', \$id, \$note !== '' ? \$note"), 'Conversion reversals must use the conversion id as their ledger source.');
        $this->assertTrue(str_contains($service, 'invalidateOrder'), 'Refunds and cancellations must reverse referral rewards.');
    }
}