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
| `GET` | `/customers/following/feed` | Authenticated customer | Return eligible products from the current buyer's followed stores. |

Follow and unfollow requests do not accept a buyer ID. The buyer is always taken from the authenticated session. Successful mutations return `sellerId`, `following`, and `followerCount` in `data`.

## Following feed

`GET /customers/following/feed` accepts `page` (default 1), `per_page` (default 20, maximum 50), `cursor` (opaque keyset cursor for subsequent pages), `sort` (`latest` or `recently_updated`), `category` (category slug), and `seller` (store slug). Pagination is one-based and capped at page 100,000. Sort values and slug filters are validated; filter values are bound SQL parameters. Clients should send the returned `meta.next_cursor` when loading additional pages; the cursor is not an authorization token, and every request reapplies the authenticated buyer's followed-store scope and filters.

The endpoint derives the buyer from the authenticated session and joins products only through that buyer's `seller_followers` rows. It returns active, approved, non-deleted products from active, approved stores with active, non-deleted owners. Out-of-stock products remain visible as they do in the public catalogue; their available stock is returned for the product card. Each item includes its store identity/logo, category, price/discount, primary image, product/store slugs and URLs, `publishedAt` (the product approval timestamp), and update timestamp. Products are ordered deterministically by publication or update time and product ID.

The response `data` contains the product summaries. `meta.pagination` follows the standard paginated response format, `meta.next_cursor` and `meta.pagination.has_more` support stable keyset pagination, and `meta.following_count` lets clients distinguish a buyer with no followed stores from a buyer whose stores currently have no eligible products. Responses are marked `private, no-store`.

## Seller operations

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/sellers/followers` | Authenticated, approved seller | List followers of the seller attached to the authenticated account. |

Follower responses contain only the buyer's display name and follow timestamp. Email addresses, phone numbers, and user IDs are not returned. Seller identity is never accepted from the request, preventing access to another seller's list.

Paginated responses include `meta.pagination` with `total`, `page`, `per_page`, `total_pages`, and `has_more`. `per_page` is capped at 50 and `page` is capped at 100,000. Invalid IDs return 422, unavailable stores return 404, and unauthenticated or unauthorized requests return 401/403 according to existing middleware.

## Database rollout

For an existing database, apply `production/database/migrations/0014_seller_following.sql` once after migration `0013`, then `production/database/migrations/0015_following_feed_indexes.sql`. The following table has foreign keys, a unique buyer/store pair, and indexes for both list directions; the feed migration adds product indexes for publication and update ordering. Fresh installs receive all tables and indexes from `production/database/production.sql`.