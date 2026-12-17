# Referrals and Rewards

## Database rollout

Back up the database, then apply `production/database/migrations/0016_referrals_rewards_management.sql` after migration `0015_following_feed_indexes.sql`. Fresh installations receive the same schema from `production/database/production.sql`.

The migration extends the existing `reward_accounts` and `reward_transactions` ledger, upgrades `customer_referrals`, and creates `referral_codes` and `reward_conversions`. It does not create a second wallet.

## Customer API

- `GET /customers/rewards/referrals` returns the customer's referral code and referral states.
- Registration accepts an optional `referral_code`; the share URL is `/register?ref=CODE`.
- `GET /customers/rewards/wallet` includes available, pending, lifetime-earned and redeemed points, reward value, cash equivalent and the transaction ledger.
- `POST /customers/rewards/conversions` accepts points, a supported payout method and payout details. The server calculates the amount from current rules, locks the wallet row, reserves points and records the request. Send an `Idempotency-Key` header for retry-safe submission.
- `GET /customers/rewards/conversions` returns conversion history without payout account details.

Referral rewards require an active customer, the configured paid order status and minimum total, any enabled eligibility checks, and no open or completed refund. A referred customer can only be attributed once. The referral row is locked during qualification and reward state changes; ledger rows use the referral id as their unique source.

## Admin API

The `/admin/rewards/*` routes require the admin role. Settings are available through `GET` and `PUT /admin/rewards/settings`; referral and conversion queues support search and status filters. Admin decisions are audited. Reports can be downloaded from `GET /admin/rewards/export?type=referrals` or `type=conversions`.

Manual referral approval keeps points in the wallet's pending balance until approval. Rejection or order invalidation appends a reversal ledger entry. Conversion rejection returns reserved points through a compensating ledger entry; approved requests can be marked completed after the payout is sent.

Automatic withdrawal approval changes a request to `approved`; it does not initiate a bank or mobile-money transfer. Payout execution remains an auditable admin action until a provider-specific disbursement adapter is configured.

## Operational checks

Verify registration attribution, self-referral rejection, repeated payment/status events, cancellation, full and partial refunds, insufficient conversion balances, concurrent conversion requests, manual/automatic approval, rejection, completion, and admin audit records in a disposable database before enabling conversions in production. Keep conversion disabled until payout procedures and supported methods are operational.