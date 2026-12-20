# Ragize Security Monitoring Validation Report

**Validation mode:** repository-local review and existing synthetic unit tests  
**Live/staging requests:** none  
**Database writes:** none  
**Super Admin dashboard session:** not available

## Executive summary

The existing isolated security tests passed, and detector rules exist for SQL
injection indicators, XSS indicators, directory traversal, and scanner
User-Agent strings. This does **not** establish end-to-end detection: this run
did not send requests to staging, persist test events, or verify those events
in the Super Admin UI. No HTTP request was confirmed blocked.

The implementation records indicator matches after request dispatch; indicator
matches alone do not reject a request. Automatic IP blocking is disabled by
default. Authentication and authorization failures are represented by generic
response events, not dedicated repeated-login or protected-admin-endpoint
alerts. Telemetry failures are caught and logged once per middleware instance,
after which requests continue and events can be lost.

## Execution totals

| Measure | Result |
|---|---:|
| Existing local tests executed | 7 |
| Local tests passed | 7 |
| Assertions passed | 24 |
| Staging/end-to-end requests executed | 0 |
| Persisted security events verified | 0 |
| Dashboard-visible events verified | 0 |
| Requests demonstrated blocked | 0 |

Command: `cd production/backend-production && ./vendor/bin/phpunit tests/Unit/Services/SecurityThreatDetectorTest.php tests/Unit/Services/SecurityMonitoringSchemaTest.php`

The tests cover SQL-indicator matching, XSS and traversal matching, ordinary
search text, oversized bodies, and presence of the monitoring schema. They do
not assert event persistence or dashboard visibility.

## Objective results

“Unit-level match” means a synthetic `Request` was checked by the detector; it
does not mean an HTTP request was blocked or that an event was persisted.

| # | Objective | Detection / classification | Severity | IP, endpoint, method, safe evidence, timestamp, action | Dashboard / outcome |
|---|---|---|---|---|---|
| 1 | SQL injection | **Unit-level match:** `sql_injection_indicator`, category `injection` | HIGH | Event writer has fields for source IP, route template, method, UTC-created timestamp, action, and rule codes. It does not store the submitted body; no event was persisted in this run. | Not verified. No request was blocked. |
| 2 | XSS | **Unit-level match:** `cross_site_scripting_indicator`, category `injection` | HIGH | Same as above; no event was persisted. Evidence is the rule code/description, not a sanitized excerpt or body field. | Not verified. No request was blocked. |
| 3 | Directory traversal | **Unit-level match:** `path_traversal_indicator`, category `path_traversal` | HIGH | Same as above; no event was persisted. | Not verified. No request was blocked. |
| 4 | Scanner User-Agent | Rule exists: `automated_scanner_user_agent`, category `scanner` | LOW | User-Agent is stored (with bearer-token text redacted); request metadata is supported. No synthetic scanner request was run. | Not verified. No request was blocked. |
| 5 | Unauthorized admin endpoint | Generic `forbidden_response` / `authorization` is recorded for a 403; there is no dedicated protected-admin-endpoint rule. | LOW | HTTP status and request metadata are available in the event path; action is recorded as `ALLOWED` unless an IP block applies, despite a 403 response. | Not verified. Classification/action need improvement. |
| 6 | Repeated failed authentication | Individual 401s become generic `unauthorized_response`; 429s become `rate_limit_exceeded`. No dedicated repeated-auth alert was found, and generic response events are deduplicated per source IP and rule for one minute. | LOW for 401; MEDIUM for 429 | No account-specific repeated-failure signal or explicit alert was verified. | Not verified. Repeated-failure alerting is missing. |
| 7 | Suspicious IP identification | Source IP is captured using `Request::clientIp()`; forwarded IPs are accepted only from configured trusted proxies. Dashboard can aggregate top event sources. No reputation/anomaly rule was found. | N/A | IP capture design is present; no staging client-IP attribution was exercised. | Static dashboard path exists; correctness not runtime-verified. |
| 8 | Blocked request dashboard visibility | Active BLOCK rules produce `blocked_ip_request` / `ip_protection`; automatic blocking can update a qualifying event to `AUTO_BLOCKED`. | HIGH for active-block event | No block was applied or event persisted. Automatic blocking defaults to off and requires configured repeated high-confidence events. | Not verified. |
| 9 | Application timezone | Backend initializes PHP to UTC; schema and event/metric operations use UTC timestamps. The dashboard calls `formatDate()` without a timezone, so display follows the browser timezone. | N/A | Canonical storage is UTC; displayed timezone is not explicitly pinned to an application timezone. | UTC storage is supported; end-user display alignment is not established. |
| 10 | Monitoring-component failure | Middleware catches telemetry/IP-rule exceptions and logs an error, then lets the request continue. The error is logged only once per middleware instance; subsequent failures can go unreported, and there is no durable fallback queue in the reviewed path. | N/A | Failed event writes can therefore be lost; no failure-injection test was run. | Not verified; silent loss after the first logged failure is possible. |

## Counts and interpretation

- **Tests executed:** 7 local PHPUnit tests; all passed.
- **Successfully detected:** 3 indicator types were covered by unit-level synthetic
  tests (SQL injection, XSS, and directory traversal). Scanner User-Agent matching
  exists in code but was not covered by the executed tests.
- **Tests missed by monitoring:** no staging tests were executed, so an
  end-to-end miss rate cannot be measured. Known functional gaps are the lack
  of a dedicated repeated-authentication alert, generic rather than
  admin-specific authorization events, inaccurate `ALLOWED` action labels for
  ordinary 403 responses, and loss of telemetry events during persistence
  failures.
- **Tests blocked:** 0 demonstrated.
- **Tests logged but not blocked:** 0 demonstrated. Detector matches are
  processed after the endpoint response; with default settings they are
  intended to be logged, not blocked. Automatic blocking is off by default.
- **Missing/unverified detection rules:** dedicated repeated failed-auth
  detection/alerting; dedicated unauthorized Super Admin endpoint detection;
  suspicious-IP reputation/anomaly classification. Scanner matching has no
  corresponding test in the focused suite.

## Recommended fixes and follow-up validation

1. Add a dedicated, bounded repeated-login-failure signal and alert policy,
   keyed safely to source IP and account identifier without storing passwords
   or authentication tokens.
2. Classify denied access to protected Super Admin routes explicitly, and
   report the response action as denied/blocked rather than `ALLOWED`.
3. Add a durable telemetry fallback (for example, a protected local queue or
   equivalent) and observable alerting for repeated persistence failures;
   avoid a one-time-only failure log.
4. Add unit tests for scanner User-Agents, response classifications, repeated
   authentication thresholds, and failure handling. Keep request bodies and
   secrets out of evidence; record only safe matched-rule metadata.
5. Pin dashboard date formatting to the documented application timezone, or
   clearly label that timestamps are rendered in each viewer’s local timezone.
6. In staging, with dedicated accounts and a controlled test IP, run synthetic
   cases with automatic blocking disabled. For each case, verify the stored row
   in `security_events` and retrieve it through the Super Admin events API/UI;
   assert rule code, category, severity, source IP, endpoint, method, safe
   evidence, UTC timestamp, response action, and status. Test block behavior
   separately using a temporary, expiring test-IP rule and remove it afterward.

## Source locations reviewed

- Detector: [`SecurityThreatDetector.php`](../Services/SecurityThreatDetector.php)
- Request monitor: [`SecurityMonitoringMiddleware.php`](../Middleware/SecurityMonitoringMiddleware.php)
- Event persistence and dashboard queries: [`SecurityMonitoringService.php`](../Services/SecurityMonitoringService.php)
- Super Admin endpoints: [`SuperAdminController.php`](../Controllers/SuperAdminController.php)
- Dashboard: [`SuperAdminSecurityCenter.tsx`](../../../src/pages/super-admin/SuperAdminSecurityCenter.tsx)
- Security schema: [`0020_security_monitoring_center.sql`](../../database/migrations/0020_security_monitoring_center.sql)
