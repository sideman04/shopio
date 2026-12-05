<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\HttpException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Services\Mail\MailFailure;
use Shopio\Services\Mail\MailService;
use Shopio\Support\Logger;
use Shopio\Support\Str;
use RuntimeException;
use Throwable;

final class AnnouncementService
{
    private const MAX_ATTEMPTS = 3;

    public function __construct(
        private readonly Database $db,
        private readonly MailService $mail,
        private readonly AuditService $audit,
    ) {
    }

    /**
     * @return array<string,mixed>
     */
    public function dashboard(): array
    {
        return [
            'recipients' => $this->recipientStats(),
            'delivery_totals' => $this->db->selectOne(
                'SELECT (SELECT COALESCE(SUM(unique_recipient_count), 0) FROM announcements) AS emails_queued,
                        SUM(status = \'sent\') AS emails_sent,
                        SUM(status = \'failed\') AS emails_failed,
                        SUM(status = \'pending\') AS emails_pending,
                        SUM(status = \'processing\') AS emails_processing,
                        SUM(status IN (\'pending\', \'processing\')) AS emails_remaining
                 FROM announcement_recipients'
            ) ?? [
                'emails_queued' => 0,
                'emails_sent' => 0,
                'emails_failed' => 0,
                'emails_pending' => 0,
                'emails_processing' => 0,
                'emails_remaining' => 0,
            ],
            'announcements' => $this->db->select(
                'SELECT id, subject, heading, audience_type, status, registered_user_count,
                        newsletter_subscriber_count, unique_recipient_count, sent_count,
                        failed_count, skipped_count, created_at, started_at, completed_at
                 FROM announcements ORDER BY id DESC LIMIT 25'
            ),
            'last_broadcast_at' => $this->db->scalar(
                "SELECT MAX(created_at) FROM announcements WHERE status IN
                    ('completed', 'completed_with_failures', 'failed')"
            ),
        ];
    }

    /**
     * @return array<string,mixed>
     */
    public function detail(int $id): array
    {
        $announcement = $this->db->selectOne(
            'SELECT id, subject, heading, message, cta_text, cta_url, audience_type, status,
                    registered_user_count, newsletter_subscriber_count, unique_recipient_count,
                    sent_count, failed_count, skipped_count, created_at, started_at, completed_at
             FROM announcements WHERE id = :id',
            ['id' => $id],
        );
        if ($announcement === null) {
            throw new HttpException(404, 'Announcement not found.');
        }

        $announcement['recipient_statuses'] = $this->db->select(
            'SELECT status, COUNT(*) AS count FROM announcement_recipients
             WHERE announcement_id = :id GROUP BY status ORDER BY status',
            ['id' => $id],
        );
        $announcement['delivery_errors'] = $this->db->select(
            'SELECT last_error_code AS code, COUNT(*) AS count FROM announcement_recipients
             WHERE announcement_id = :id AND last_error_code IS NOT NULL
             GROUP BY last_error_code ORDER BY last_error_code',
            ['id' => $id],
        );

        return $announcement;
    }

    /**
     * @return array{html:string,text:string}
     */
    public function preview(
        string $heading,
        string $message,
        ?string $ctaText,
        ?string $ctaUrl,
        bool $includeUnsubscribe,
    ): array {
        $this->validateCta($ctaText, $ctaUrl);
        $unsubscribeUrl = $includeUnsubscribe
            ? $this->mail->newsletterUnsubscribeUrl('preview-token')
            : null;

        return $this->mail->renderAnnouncement($heading, $message, $ctaText, $ctaUrl, $unsubscribeUrl);
    }

    /**
     * @param array{subject:string,heading:string,message:string,cta_text:?string,cta_url:?string,audience_type:string} $data
     * @return array<string,mixed>
     */
    public function create(
        AuthenticatedUser $admin,
        array $data,
        string $requestKey,
        Request $request,
    ): array {
        $this->assertMailConfiguration();
        $this->validateContent($data);

        $result = $this->findIdempotentResult($requestKey, $admin, $data);
        if ($result !== null) {
            if (in_array((string) $result['status'], ['queued', 'sending'], true)) {
                $this->startWorker();
            }

            return $result;
        }

        try {
            $result = $this->db->transaction(function () use ($admin, $data, $requestKey): array {
                $this->db->execute(
                    'INSERT INTO announcements
                        (request_key, subject, heading, message, cta_text, cta_url, audience_type,
                         status, created_by)
                     VALUES
                        (:request_key, :subject, :heading, :message, :cta_text, :cta_url, :audience_type,
                         \'queued\', :created_by)',
                    [
                        'request_key' => $requestKey,
                        'subject' => $data['subject'],
                        'heading' => $data['heading'],
                        'message' => $data['message'],
                        'cta_text' => $data['cta_text'],
                        'cta_url' => $data['cta_url'],
                        'audience_type' => $data['audience_type'],
                        'created_by' => $admin->id,
                    ],
                );
                $announcementId = $this->db->lastInsertId();

                $this->insertRecipients($announcementId, $data['audience_type']);
                $this->skipInvalidAddresses($announcementId);
                $uniqueCount = (int) $this->db->scalar(
                    'SELECT COUNT(*) FROM announcement_recipients
                     WHERE announcement_id = :id AND status = \'pending\'',
                    ['id' => $announcementId],
                );
                if ($uniqueCount === 0) {
                    throw new ConflictException('There are no eligible recipients for this announcement.');
                }

                $recipientCounts = $this->db->selectOne(
                    'SELECT COUNT(DISTINCT CASE WHEN user_id IS NOT NULL THEN email_hash END) AS registered_count,
                            COUNT(DISTINCT CASE WHEN subscriber_id IS NOT NULL THEN email_hash END) AS subscriber_count
                     FROM announcement_recipients
                     WHERE announcement_id = :id AND status = \'pending\'',
                    ['id' => $announcementId],
                ) ?? [];

                $this->db->execute(
                    'UPDATE announcements SET registered_user_count = :registered_count,
                        newsletter_subscriber_count = :subscriber_count,
                        unique_recipient_count = :unique_count
                     WHERE id = :id',
                    [
                        'registered_count' => (int) ($recipientCounts['registered_count'] ?? 0),
                        'subscriber_count' => (int) ($recipientCounts['subscriber_count'] ?? 0),
                        'unique_count' => $uniqueCount,
                        'id' => $announcementId,
                    ],
                );

                return $this->detail($announcementId);
            });
        } catch (HttpException $exception) {
            if ($exception->statusCode() === 409) {
                $existingResult = $this->findIdempotentResult($requestKey, $admin, $data);
                if ($existingResult !== null) {
                    return $existingResult;
                }
            }

            throw $exception;
        }

        $this->startWorker();

        $this->audit->record(
            $admin,
            'announcement.queued',
            'announcement',
            (int) $result['id'],
            $request,
            [
                'audience_type' => $result['audience_type'],
                'recipient_count' => $result['unique_recipient_count'],
            ],
        );

        return $result;
    }

    public function secondsUntilNextPending(): ?int
    {
        $delay = $this->db->scalar(
            "SELECT MIN(GREATEST(0, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), r.available_at)))
             FROM announcement_recipients r
             JOIN announcements a ON a.id = r.announcement_id
             WHERE r.status = 'pending' AND a.status IN ('queued', 'sending')"
        );

        return $delay === null ? null : max(0, (int) $delay);
    }

    private function startWorker(): void
    {
        try {
            AnnouncementWorkerLauncher::start();
        } catch (RuntimeException $exception) {
            Logger::instance()->error('Announcement worker could not be started automatically', [
                'exception_type' => $exception::class,
                'reason' => $exception->getMessage(),
            ]);

            throw new HttpException(
                503,
                'The announcement was saved, but its background worker could not start. The delivery scheduler must be configured.',
                [],
                [],
                $exception,
            );
        }
    }

    /**
     * @param array{subject:string,heading:string,message:string,cta_text:?string,cta_url:?string,audience_type:string} $data
     * @return array<string,mixed>|null
     */
    private function findIdempotentResult(string $requestKey, AuthenticatedUser $admin, array $data): ?array
    {
        $existing = $this->db->selectOne(
            'SELECT id, created_by, subject, heading, message, cta_text, cta_url, audience_type
             FROM announcements WHERE request_key = :request_key',
            ['request_key' => $requestKey],
        );
        if ($existing === null) {
            return null;
        }

        $sameRequest = (int) ($existing['created_by'] ?? 0) === $admin->id
            && (string) $existing['subject'] === $data['subject']
            && (string) $existing['heading'] === $data['heading']
            && (string) $existing['message'] === $data['message']
            && ($existing['cta_text'] === null ? null : (string) $existing['cta_text']) === $data['cta_text']
            && ($existing['cta_url'] === null ? null : (string) $existing['cta_url']) === $data['cta_url']
            && (string) $existing['audience_type'] === $data['audience_type'];
        if (!$sameRequest) {
            throw new ConflictException('This idempotency key was already used for a different announcement.');
        }

        return $this->detail((int) $existing['id']);
    }

    /**
     * Process a small, bounded batch. A claim transaction prevents workers from
     * concurrently sending the same queue row.
     *
     * @return array{claimed:int,sent:int,failed:int,skipped:int}
     */
    public function processBatch(int $limit = 5, int $sendDelayMs = 0): array
    {
        $limit = min(25, max(1, $limit));
        $sendDelayMs = min(60_000, max(0, $sendDelayMs));
        if ((int) $this->db->scalar("SELECT GET_LOCK('ragize_announcement_worker', 0)") !== 1) {
            return ['claimed' => 0, 'sent' => 0, 'failed' => 0, 'skipped' => 0];
        }

        try {
            $claim = $this->claimBatch($limit);
            $recipients = $claim['recipients'];
            $counts = ['claimed' => count($recipients), 'sent' => 0, 'failed' => 0, 'skipped' => 0];
            $announcementIds = array_fill_keys($claim['stale_announcement_ids'], true);

            foreach ($recipients as $index => $recipient) {
                $announcementId = (int) $recipient['announcement_id'];
                $announcementIds[$announcementId] = true;
                $outcome = $this->deliver($recipient);
                $counts[$outcome]++;

                if ($sendDelayMs > 0 && $index < count($recipients) - 1) {
                    usleep($sendDelayMs * 1000);
                }
            }

            foreach (array_keys($announcementIds) as $announcementId) {
                $this->refreshStatus((int) $announcementId);
            }

            return $counts;
        } finally {
            $this->db->scalar("SELECT RELEASE_LOCK('ragize_announcement_worker')");
        }
    }

    /**
     * @return array{registered_users:int,newsletter_subscribers:int,unique_service_recipients:int,unique_marketing_recipients:int}
     */
    private function recipientStats(): array
    {
        $registered = $this->countRegisteredRecipients();
        $subscribers = $this->countActiveSubscribers();
        $uniqueService = (int) $this->db->scalar(
            'SELECT COUNT(*) FROM (
                SELECT LOWER(TRIM(u.email)) AS normalized_email
                FROM users u
                WHERE u.status = \'active\' AND u.email_verified_at IS NOT NULL AND u.deleted_at IS NULL
                  AND u.email REGEXP \'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$\'
                UNION
                SELECT LOWER(TRIM(n.email)) AS normalized_email
                FROM newsletter_subscribers n
                WHERE n.status = \'subscribed\'
                  AND n.email REGEXP \'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$\'
                  AND NOT EXISTS (
                      SELECT 1 FROM newsletter_subscribers suppressed
                      WHERE suppressed.status = \'unsubscribed\'
                        AND LOWER(TRIM(suppressed.email)) = LOWER(TRIM(n.email))
                  )
            ) eligible'
        );

        return [
            'registered_users' => $registered,
            'newsletter_subscribers' => $subscribers,
            'unique_service_recipients' => $uniqueService,
            'unique_marketing_recipients' => $subscribers,
        ];
    }

    private function countRegisteredRecipients(): int
    {
        return (int) $this->db->scalar(
            'SELECT COUNT(DISTINCT LOWER(TRIM(u.email))) FROM users u
             WHERE u.status = \'active\' AND u.email_verified_at IS NOT NULL AND u.deleted_at IS NULL
               AND u.email REGEXP \'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$\''
        );
    }

    private function countActiveSubscribers(): int
    {
        return (int) $this->db->scalar(
            'SELECT COUNT(DISTINCT LOWER(TRIM(email))) FROM newsletter_subscribers
             WHERE status = \'subscribed\'
               AND email REGEXP \'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$\'
               AND NOT EXISTS (
                   SELECT 1 FROM newsletter_subscribers suppressed
                   WHERE suppressed.status = \'unsubscribed\'
                     AND LOWER(TRIM(suppressed.email)) = LOWER(TRIM(newsletter_subscribers.email))
               )'
        );
    }

    private function insertRecipients(int $announcementId, string $audienceType): void
    {
        $registeredQuery = $audienceType === 'service'
            ? 'SELECT LOWER(TRIM(u.email)) AS normalized_email, u.full_name AS recipient_name,
                      u.id AS user_id, NULL AS subscriber_id, 1 AS is_user, 0 AS is_subscriber
               FROM users u
               WHERE u.status = \'active\' AND u.email_verified_at IS NOT NULL AND u.deleted_at IS NULL
                 AND u.email REGEXP \'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$\''
            : null;
        $subscriberQuery = 'SELECT LOWER(TRIM(n.email)) AS normalized_email, NULL AS recipient_name,
                                   NULL AS user_id, n.id AS subscriber_id, 0 AS is_user, 1 AS is_subscriber
                            FROM newsletter_subscribers n
                            WHERE n.status = \'subscribed\'
                              AND n.email REGEXP \'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$\'
                              AND NOT EXISTS (
                                  SELECT 1 FROM newsletter_subscribers suppressed
                                  WHERE suppressed.status = \'unsubscribed\'
                                    AND LOWER(TRIM(suppressed.email)) = LOWER(TRIM(n.email))
                              )';
        $sources = $registeredQuery === null
            ? $subscriberQuery
            : $registeredQuery . ' UNION ALL ' . $subscriberQuery;

        $this->db->execute(
            'INSERT INTO announcement_recipients
                (announcement_id, email, email_hash, recipient_name, source, user_id, subscriber_id)
             SELECT :announcement_id, recipients.normalized_email,
                    SHA2(recipients.normalized_email, 256),
                    MAX(recipients.recipient_name),
                    CASE
                        WHEN MAX(recipients.is_user) = 1 AND MAX(recipients.is_subscriber) = 1 THEN \'both\'
                        WHEN MAX(recipients.is_user) = 1 THEN \'registered\'
                        ELSE \'newsletter\'
                    END,
                    MAX(recipients.user_id), MAX(recipients.subscriber_id)
             FROM (' . $sources . ') recipients
             GROUP BY recipients.normalized_email',
            ['announcement_id' => $announcementId],
        );
    }

    private function skipInvalidAddresses(int $announcementId): void
    {
        $lastId = 0;
        do {
            $rows = $this->db->select(
                'SELECT id, email FROM announcement_recipients
                 WHERE announcement_id = :announcement_id AND id > :last_id
                 ORDER BY id LIMIT 500',
                ['announcement_id' => $announcementId, 'last_id' => $lastId],
            );
            $invalidIds = [];
            foreach ($rows as $row) {
                $lastId = (int) $row['id'];
                if (!filter_var((string) $row['email'], FILTER_VALIDATE_EMAIL)) {
                    $invalidIds[] = $lastId;
                }
            }

            if ($invalidIds !== []) {
                $params = ['announcement_id' => $announcementId];
                $placeholders = [];
                foreach ($invalidIds as $index => $id) {
                    $placeholder = 'invalid_id_' . $index;
                    $placeholders[] = ':' . $placeholder;
                    $params[$placeholder] = $id;
                }
                $this->db->execute(
                    'UPDATE announcement_recipients
                     SET status = \'skipped\', last_error_code = \'invalid_email\'
                     WHERE announcement_id = :announcement_id AND id IN ('
                        . implode(', ', $placeholders) . ')',
                    $params,
                );
            }
        } while (count($rows) === 500);
    }

    /**
     * @return array{recipients:list<array<string,mixed>>,stale_announcement_ids:list<int>}
     */
    private function claimBatch(int $limit): array
    {
        return $this->db->transaction(function () use ($limit): array {
            $staleRows = $this->db->select(
                "SELECT DISTINCT announcement_id FROM announcement_recipients
                 WHERE status = 'processing'
                   AND locked_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)"
            );
            $this->db->execute(
                "UPDATE announcement_recipients
                 SET status = CASE WHEN attempts >= " . self::MAX_ATTEMPTS . " THEN 'failed' ELSE 'pending' END,
                     locked_at = NULL,
                     available_at = CASE WHEN attempts >= " . self::MAX_ATTEMPTS . "
                         THEN available_at ELSE UTC_TIMESTAMP() END,
                     last_error_code = CASE WHEN attempts >= " . self::MAX_ATTEMPTS . "
                         THEN 'worker_lease_expired' ELSE last_error_code END,
                     last_error_details = CASE WHEN attempts >= " . self::MAX_ATTEMPTS . "
                         THEN 'Worker lease expired before the attempt completed.' ELSE last_error_details END
                 WHERE status = 'processing'
                   AND locked_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)"
            );

            $rows = $this->db->select(
                "SELECT r.id, r.announcement_id, r.email, r.email_hash, r.recipient_name,
                        r.source, r.user_id, r.subscriber_id, r.attempts,
                        a.subject, a.heading, a.message, a.cta_text, a.cta_url, a.audience_type
                 FROM announcement_recipients r
                 JOIN announcements a ON a.id = r.announcement_id
                 WHERE r.status = 'pending'
                   AND r.available_at <= UTC_TIMESTAMP()
                   AND a.status IN ('queued', 'sending')
                 ORDER BY r.id
                 LIMIT {$limit}
                 FOR UPDATE"
            );

            foreach ($rows as $row) {
                $this->db->execute(
                    "UPDATE announcement_recipients
                     SET status = 'processing', attempts = attempts + 1,
                         locked_at = UTC_TIMESTAMP(), last_attempt_at = UTC_TIMESTAMP(),
                         last_error_code = NULL, last_error_details = NULL
                     WHERE id = :id AND status = 'pending'",
                    ['id' => (int) $row['id']],
                );
                $this->db->execute(
                    "UPDATE announcements SET status = 'sending',
                         started_at = COALESCE(started_at, UTC_TIMESTAMP())
                     WHERE id = :id AND status = 'queued'",
                    ['id' => (int) $row['announcement_id']],
                );
            }

            return [
                'recipients' => $rows,
                'stale_announcement_ids' => array_map(
                    static fn (array $row): int => (int) $row['announcement_id'],
                    $staleRows,
                ),
            ];
        });
    }

    /**
     * @param array<string,mixed> $recipient
     * @return 'sent'|'failed'|'skipped'
     */
    private function deliver(array $recipient): string
    {
        $recipientId = (int) $recipient['id'];
        $email = trim((string) $recipient['email']);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->finishRecipient($recipientId, 'skipped', 'invalid_email');

            return 'skipped';
        }

        $registeredEligible = $this->registeredRecipientIsEligible($recipient);
        $subscriberEligible = $this->subscriberIsEligible($recipient);
        $isEligible = match ((string) $recipient['audience_type']) {
            'marketing' => $subscriberEligible,
            default => match ((string) $recipient['source']) {
                'registered' => $registeredEligible,
                'newsletter' => $subscriberEligible,
                'both' => $registeredEligible || $subscriberEligible,
                default => false,
            },
        };
        if (!$isEligible) {
            $this->finishRecipient($recipientId, 'skipped', 'recipient_no_longer_eligible');

            return 'skipped';
        }

        $unsubscribeUrl = null;
        if ($subscriberEligible) {
            $token = Str::randomToken();
            $this->db->execute(
                'INSERT INTO newsletter_unsubscribe_tokens (subscriber_id, token_hash)
                 VALUES (:subscriber_id, :token_hash)',
                [
                    'subscriber_id' => (int) $recipient['subscriber_id'],
                    'token_hash' => Str::hashToken($token),
                ],
            );
            $unsubscribeUrl = $this->mail->newsletterUnsubscribeUrl($token);
        }

        $failure = null;
        try {
            $sent = $this->mail->sendAnnouncement(
                $email,
                (string) $recipient['subject'],
                (string) $recipient['heading'],
                (string) $recipient['message'],
                $recipient['cta_text'] === null ? null : (string) $recipient['cta_text'],
                $recipient['cta_url'] === null ? null : (string) $recipient['cta_url'],
                $unsubscribeUrl,
            );
        } catch (Throwable $exception) {
            Logger::instance()->error('Announcement email delivery raised an exception', [
                'announcement_id' => (int) $recipient['announcement_id'],
                'recipient_id' => $recipientId,
                'exception_type' => $exception::class,
            ]);
            $failure = new MailFailure(
                'smtp_temporary_failure',
                true,
                'Mail transport raised ' . $exception::class,
            );
            $sent = false;
        }

        if ($sent) {
            $this->finishRecipient($recipientId, 'sent', null);

            return 'sent';
        }

        $attempt = (int) $recipient['attempts'] + 1;
        Logger::instance()->warning('Announcement email delivery was not accepted by the mail transport', [
            'announcement_id' => (int) $recipient['announcement_id'],
            'recipient_id' => $recipientId,
            'attempt' => $attempt,
            'failure_code' => ($failure ?? $this->mail->lastDeliveryFailure())?->code
                ?? 'smtp_temporary_failure',
        ]);
        $failure ??= $this->mail->lastDeliveryFailure()
            ?? new MailFailure(
                'smtp_temporary_failure',
                true,
                'Mail transport did not provide failure details.',
            );
        $this->retryOrFail($recipientId, $attempt, $failure);

        return 'failed';
    }

    /**
     * @param array<string,mixed> $recipient
     */
    private function registeredRecipientIsEligible(array $recipient): bool
    {
        if ($recipient['user_id'] === null) {
            return false;
        }

        return $this->db->selectOne(
            'SELECT id FROM users
             WHERE id = :id AND status = \'active\' AND email_verified_at IS NOT NULL
               AND deleted_at IS NULL AND LOWER(TRIM(email)) = :email',
            ['id' => (int) $recipient['user_id'], 'email' => (string) $recipient['email']],
        ) !== null;
    }

    /**
     * @param array<string,mixed> $recipient
     */
    private function subscriberIsEligible(array $recipient): bool
    {
        if ($recipient['subscriber_id'] === null) {
            return false;
        }

        return $this->db->selectOne(
            'SELECT id FROM newsletter_subscribers
             WHERE id = :id AND status = \'subscribed\' AND LOWER(TRIM(email)) = :email
               AND NOT EXISTS (
                   SELECT 1 FROM newsletter_subscribers suppressed
                   WHERE suppressed.status = \'unsubscribed\'
                     AND LOWER(TRIM(suppressed.email)) = LOWER(TRIM(newsletter_subscribers.email))
               )',
            ['id' => (int) $recipient['subscriber_id'], 'email' => (string) $recipient['email']],
        ) !== null;
    }

    private function finishRecipient(int $id, string $status, ?string $errorCode): void
    {
        $this->db->execute(
            'UPDATE announcement_recipients
             SET status = :status, locked_at = NULL, sent_at = CASE WHEN :sent = 1 THEN UTC_TIMESTAMP() ELSE sent_at END,
                 last_error_code = :error_code
             WHERE id = :id AND status = \'processing\'',
            [
                'status' => $status,
                'sent' => $status === 'sent' ? 1 : 0,
                'error_code' => $errorCode,
                'id' => $id,
            ],
        );
    }

    private function retryOrFail(int $id, int $attempt, MailFailure $failure): void
    {
        $retry = $failure->retryable && $attempt < self::MAX_ATTEMPTS;
        $this->db->execute(
            'UPDATE announcement_recipients
             SET status = :status, locked_at = NULL,
                 available_at = CASE
                     WHEN :retry = 1 AND :attempt = 1 THEN DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
                     WHEN :retry = 1 AND :attempt = 2 THEN DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)
                     ELSE available_at
                 END,
                 last_error_code = :error_code,
                 last_error_details = :error_details
             WHERE id = :id AND status = \'processing\'',
            [
                'status' => $retry ? 'pending' : 'failed',
                'retry' => $retry ? 1 : 0,
                'attempt' => $attempt,
                'error_code' => $failure->code,
                'error_details' => substr($failure->details, 0, 500),
                'id' => $id,
            ],
        );
    }

    private function refreshStatus(int $announcementId): void
    {
        $counts = $this->db->selectOne(
            'SELECT
                SUM(status = \'pending\') AS pending_count,
                SUM(status = \'processing\') AS processing_count,
                SUM(status = \'sent\') AS sent_count,
                SUM(status = \'failed\') AS failed_count,
                SUM(status = \'skipped\') AS skipped_count
             FROM announcement_recipients WHERE announcement_id = :id',
            ['id' => $announcementId],
        ) ?? [];
        $pending = (int) ($counts['pending_count'] ?? 0);
        $processing = (int) ($counts['processing_count'] ?? 0);
        $sent = (int) ($counts['sent_count'] ?? 0);
        $failed = (int) ($counts['failed_count'] ?? 0);
        $skipped = (int) ($counts['skipped_count'] ?? 0);
        $finished = $pending === 0 && $processing === 0;
        $status = !$finished
            ? (($sent + $failed + $skipped) > 0 || $processing > 0 ? 'sending' : 'queued')
            : ($failed > 0 && $sent === 0 ? 'failed' : ($failed > 0 ? 'completed_with_failures' : 'completed'));

        $this->db->execute(
            'UPDATE announcements
             SET status = :status, sent_count = :sent, failed_count = :failed,
                 skipped_count = :skipped,
                 completed_at = CASE WHEN :finished = 1 THEN COALESCE(completed_at, UTC_TIMESTAMP()) ELSE NULL END
             WHERE id = :id',
            [
                'status' => $status,
                'sent' => $sent,
                'failed' => $failed,
                'skipped' => $skipped,
                'finished' => $finished ? 1 : 0,
                'id' => $announcementId,
            ],
        );
    }

    /**
     * @param array{subject:string,heading:string,message:string,cta_text:?string,cta_url:?string,audience_type:string} $data
     */
    private function validateContent(array $data): void
    {
        if (preg_match('/[\r\n\x00-\x1F\x7F]/', $data['subject']) === 1) {
            throw new ValidationException(['subject' => ['The subject cannot contain line breaks or control characters.']]);
        }
        if (!in_array($data['audience_type'], ['service', 'marketing'], true)) {
            throw new ValidationException(['audience_type' => ['Choose a supported audience type.']]);
        }
        $this->validateCta($data['cta_text'], $data['cta_url']);
    }

    private function validateCta(?string $text, ?string $url): void
    {
        if (($text === null) !== ($url === null)) {
            throw new ValidationException([
                'cta' => ['Provide both CTA button text and URL, or leave both empty.'],
            ]);
        }
        if ($text === null || $url === null) {
            return;
        }

        $parts = parse_url($url);
        if (
            trim($text) === ''
            || preg_match('/[\r\n\x00-\x1F\x7F]/', $text) === 1
            || filter_var($url, FILTER_VALIDATE_URL) === false
            || !is_array($parts)
            || strtolower((string) ($parts['scheme'] ?? '')) !== 'https'
            || empty($parts['host'])
            || isset($parts['user'])
            || isset($parts['pass'])
        ) {
            throw new ValidationException([
                'cta_url' => ['Use a valid HTTPS URL and non-empty button text.'],
            ]);
        }
    }

    private function assertMailConfiguration(): void
    {
        $host = trim((string) Config::get('MAIL_HOST', ''));
        $username = trim((string) Config::get('MAIL_USERNAME', ''));
        $password = (string) Config::get('MAIL_PASSWORD', '');
        $from = strtolower(trim((string) Config::get('MAIL_FROM', $username)));
        $port = Config::get('MAIL_PORT', '465') ?? '465';
        $encryption = strtolower(trim(Config::get('MAIL_ENCRYPTION', 'ssl') ?? 'ssl'));
        $frontend = trim((string) Config::get('FRONTEND_URL', Config::get('APP_URL', '') ?? ''));
        $frontendParts = parse_url($frontend);
        $usernameIsEmail = filter_var($username, FILTER_VALIDATE_EMAIL) !== false;

        if (
            $this->mail->mailer()->name() !== 'smtp'
            || $host === ''
            || $username === ''
            || $password === ''
            || $from !== 'no-reply@ragize.com'
            || filter_var($from, FILTER_VALIDATE_EMAIL) === false
            || !ctype_digit($port)
            || (int) $port < 1
            || (int) $port > 65535
            || !in_array($encryption, ['ssl', 'tls'], true)
            || ($usernameIsEmail && strtolower($username) !== $from)
            || !is_array($frontendParts)
            || strtolower((string) ($frontendParts['scheme'] ?? '')) !== 'https'
            || empty($frontendParts['host'])
        ) {
            throw new HttpException(
                503,
                'Configure the backend SMTP sender and secure frontend URL before queuing announcements.',
            );
        }
    }
}
