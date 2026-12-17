# Seller Following API

All paths below are relative to `/api/v1`. Responses use the standard RAGIZE JSON envelope. `page` is one-based; `per_page` defaults to 20 and is capped at 50 for follower/following lists.

## Buyer operations

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/sellers/{id}/follow` | Authenticated customer + CSRF | Follow an active, approved store. Repeated requests are idempotent. |
| `DELETE` | `/sellers/{id}/follow` | Authenticated customer + CSRF | Unfollow a store. Repeated requests are idempotent. |
| `GET` | `/sellers/{id}/follow` | Authenticated customer | Return whether the current buyer follows the store. |
| `GET` | `/sellers/{id}/followers/count` | Public; store must be active and approved | Return the database-derived active follower count. |
| `GET` | `/customers/following` | Authenticated customer | Return the current buyer's followed stores and pagination metadata. |
| `GET` | `/customers/following/count` | Authenticated customer | Return the current buyer's total following count. |

Follow and unfollow requests do not accept a buyer ID. The buyer is always taken from the authenticated session. Successful mutations return `sellerId`, `following`, and `followerCount` in `data`.

## Seller operations

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/sellers/followers` | Authenticated, approved seller | List followers of the seller attached to the authenticated account. |

Follower responses contain only the buyer's display name and follow timestamp. Email addresses, phone numbers, and user IDs are not returned. Seller identity is never accepted from the request, preventing access to another seller's list.

Paginated responses include `meta.pagination` with `total`, `page`, `per_page`, `total_pages`, and `has_more`. `per_page` is capped at 50 and `page` is capped at 100,000. Invalid IDs return 422, unavailable stores return 404, and unauthenticated or unauthorized requests return 401/403 according to existing middleware.

## Database rollout

For an existing database, apply `production/database/migrations/0014_seller_following.sql` once after migration `0013`. It creates an InnoDB table with foreign keys, a unique buyer/store pair, and indexes for both list directions. The migration is safe to rerun and does not rewrite existing marketplace records. Fresh installs receive the table from `production/database/production.sql`.