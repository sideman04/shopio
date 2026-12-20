# Redis cache integration

The backend uses its existing `Shopio\Config\Config` environment loader. Redis
is optional and disabled by default; MariaDB remains authoritative. No frontend
configuration or database migration is required.

Set these variables in the backend hosting environment (or the backend-only
`.env` file when that is how the host supplies environment configuration):

```dotenv
REDIS_ENABLED=true
REDIS_HOST=127.0.0.1
REDIS_PORT=53321
REDIS_USERNAME=
REDIS_PASSWORD=
REDIS_DATABASE=0
REDIS_PREFIX=ragize:
REDIS_TIMEOUT=2
REDIS_READ_TIMEOUT=2
```

Supply the real password only through the private hosting environment. Do not
commit it, put it in `VITE_*` variables, or include it in support logs. Leave
`REDIS_USERNAME` empty for password-only Redis AUTH; set it when the server uses
ACL authentication. Password values are passed verbatim, so quote values in
`.env` when they contain characters interpreted by dotenv. The prefix is
restricted to letters, digits, colon, underscore, and hyphen. Redis database
numbers from 0 through 15 are supported.

The connection uses independent connect and read timeouts, authenticates before
selecting a non-default database, and retries after a short cooldown when
connections fail. Cache failures are logged without connection details or
exception messages, and public reads fall through to MariaDB.

## Cached data and invalidation

The `catalog` namespace contains public product lists/details, categories,
banners, and public storefront responses. Repeated public product searches use
their normalized filters as cache-key input; the stored key is a SHA-256 digest.
`homepage` contains public trending and new-arrival sections. `geography`
contains reference country, region, and city responses. TTLs are 30 seconds for
catalog listings/details, 45 seconds for homepage sections, 60 seconds for
banners, 120 seconds for storefronts, 5 minutes for category data, and 24 hours
for reference geography.

Product, variant, image, inventory/reservation, seller storefront, category, and
review writes invalidate affected public namespaces after the outermost
database transaction commits. The transaction hook coalesces duplicate catalog
invalidations. Namespace deletion uses Redis `SCAN` with the configured
application prefix; it never uses `FLUSHDB` or `FLUSHALL`.

Personalized recommendations remain in the existing SQL-backed
`recommendation_cache` because their results are identity-dependent. Orders,
payments, balances, reward transactions, and inventory ledgers are not cached.
Checkout continues to lock and validate stock from MariaDB inside its existing
transaction; cache entries are never used to authorize or fulfill a purchase.

## Super Admin monitoring

The existing Super Admin-protected `/admin/monitoring` endpoint reports Redis
availability, cache hits/misses and hit ratio, Redis-reported memory, failures
observed by the current PHP request, and health-probe latency. It does not
expose credentials, connection strings, or host/port values. Redis is optional:
disabled or unavailable caching does not block public requests.

## Deployment and rollback

No production deployment or environment change is performed by this repository
change. Before deployment, back up the backend files on the host and verify the
Redis extension and credentials in the PHP runtime serving the website (not
only CLI PHP). Deploy first to staging if available. Run the backend test suite,
frontend type-check/build, and authenticated Super Admin monitoring checks.
Use a unique, temporary cache key for any live SET/GET/TTL/DELETE probe and
remove that exact key afterward; do not clear a Redis database.

To roll back the cache behavior without changing application data, set
`REDIS_ENABLED=false` in the backend environment. If code rollback is needed,
restore the backed-up application files. Neither rollback requires a database
migration or destructive Redis command.
