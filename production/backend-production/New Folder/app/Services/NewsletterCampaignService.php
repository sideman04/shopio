<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\HttpException;
use Shopio\Http\Request;
use Shopio\Services\Mail\MailService;
use Shopio\Support\Logger;
use Shopio\Support\Str;

final class NewsletterCampaignService
{
    public function __construct(
        private readonly Database $db,
        private readonly MailService $mail,
        private readonly AuditService $audit,
    ) {
    }

    /**
     * @return array{subscribed_count:int,campaigns:list<array<string,mixed>>}
     */
    public function dashboard(): array
    {
        return [
            'subscribed_count' => (int) $this->db->scalar(
                "SELECT COUNT(*) FROM newsletter_subscribers WHERE status = 'subscribed'"
            ),
            'campaigns' => $this->db->select(
                'SELECT id, subject, status, audience_count, sent_count, failed_count, created_at, completed_at
                 FROM newsletter_campaigns ORDER BY id DESC LIMIT 20'
            ),
        ];
    }

    /**
     * @return array<string,mixed>
     */
    public function create(
        AuthenticatedUser $admin,
        string $subject,
        string $message,
        Request $request,
    ): array {
        $host = trim((string) Config::get('MAIL_HOST', ''));
        $username = trim((string) Config::get('MAIL_USERNAME', ''));
        $password = (string) Config::get('MAIL_PASSWORD', '');
        $from = trim((string) Config::get('MAIL_FROM', $username));
        $port = Config::get('MAIL_PORT', '465') ?? '465';
        $encryption = strtolower(trim(Config::get('MAIL_ENCRYPTION', 'ssl') ?? 'ssl'));
        if (
            $this->mail->mailer()->name() !== 'smtp'
            || $host === ''
            || $username === ''
            || $password === ''
            || filter_var($from, FILTER_VALIDATE_EMAIL) === false
            || !ctype_digit($port)
            || (int) $port < 1
            || (int) $port > 65535
            || !in_array($encryption, ['ssl', 'tls'], true)
        ) {
            throw new HttpException(503, 'Configure the backend SMTP mail settings before creating a campaign.');
        }

        $result = $this->db->transaction(function () use ($admin, $subject, $message): array {
            $audience = (int) $this->db->scalar(
                "SELECT COUNT(*) FROM newsletter_subscribers WHERE status = 'subscribed'"
            );
            if ($audience === 0) {
                throw new ConflictException('There are no opted-in newsletter subscribers to receive this campaign.');
            }

            $this->db->execute(
                "INSERT INTO newsletter_campaigns
                    (subject, message, status, audience_count, sent_count, failed_count, created_by)
                 VALUES (:subject, :message, 'queued', 0, 0, 0, :created_by)",
                ['subject' => $subject, 'message' => $message, 'created_by' => $admin->id],
            );
            $campaignId = $this->db->lastInsertId();
            $inserted = $this->db->execute(
                "INSERT INTO newsletter_campaign_recipients (campaign_id, subscriber_id, status)
                 SELECT :campaign_id, id, 'queued'
                 FROM newsletter_subscribers
                 WHERE status = 'subscribed'",
                ['campaign_id' => $campaignId],
            );
            $actualAudience = $this->db->affectedRows($inserted);
            if ($actualAudience === 0) {
                throw new ConflictException('There are no opted-in newsletter subscribers to receive this campaign.');
            }

            $this->db->execute(
                'UPDATE newsletter_campaigns SET audience_count = :audience_count WHERE id = :id',
                ['audience_count' => $actualAudience, 'id' => $campaignId],
            );

            return [
                'id' => $campaignId,
                'subject' => $subject,
                'status' => 'queued',
                'audience_count' => $actualAudience,
                'sent_count' => 0,
                'failed_count' => 0,
                'created_at' => gmdate('Y-m-d H:i:s'),
                'completed_at' => null,
            ];
        });

        $this->audit->record(
            $admin,
            'newsletter.campaign_queued',
            'newsletter_campaign',
            (int) $result['id'],
            $request,
            ['audience_count' => $result['audience_count']],
        );

        return $result;
    }

    /**
     * Processes a bounded batch so the maintenance request does not need to send
     * an entire audience in one execution.
     *
     * @return array{claimed:int,sent:int,failed:int,skipped:int}
     */
    public function processBatch(int $limit = 25): array
    {
        $limit = min(50, max(1, $limit));

        $recipients = $this->db->transaction(function () use ($limit): array {
            $this->db->execute(
                "UPDATE newsletter_campaign_recipients
                 SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
                     claimed_at = NULL,
                     last_error = CASE WHEN attempts >= 3 THEN 'Delivery could not be completed after retries.' ELSE last_error END
                 WHERE status = 'sending'
                   AND claimed_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)"
            );

            $rows = $this->db->select(
                "SELECT r.id, r.campaign_id, r.subscriber_id, r.attempts,
                        c.subject, c.message
                 FROM newsletter_campaign_recipients r
                 JOIN newsletter_campaigns c ON c.id = r.campaign_id
                 WHERE r.status = 'queued'
                   AND c.status IN ('queued', 'sending')
                 ORDER BY r.id
                 LIMIT {$limit}
                 FOR UPDATE"
            );

            foreach ($rows as $row) {
                $this->db->execute(
                    "UPDATE newsletter_campaign_recipients
                     SET status = 'sending', attempts = attempts + 1, claimed_at = UTC_TIMESTAMP()
                     WHERE id = :id AND status = 'queued'",
                    ['id' => (int) $row['id']],
                );
                $this->db->execute(
                    "UPDATE newsletter_campaigns SET status = 'sending'
                     WHERE id = :id AND status = 'queued'",
                    ['id' => (int) $row['campaign_id']],
                );
            }

            return $rows;
        });

        $counts = ['claimed' => count($recipients), 'sent' => 0, 'failed' => 0, 'skipped' => 0];
        foreach ($recipients as $recipient) {
            $recipientId = (int) $recipient['id'];
            $subscriberId = (int) $recipient['subscriber_id'];
            $attempt = (int) $recipient['attempts'] + 1;
            $subscriber = $this->db->selectOne(
                "SELECT email FROM newsletter_subscribers
                 WHERE id = :id AND status = 'subscribed'",
                ['id' => $subscriberId],
            );

            if ($subscriber === null) {
                $this->db->execute(
                    "UPDATE newsletter_campaign_recipients
                     SET status = 'skipped', claimed_at = NULL
                     WHERE id = :id AND status = 'sending'",
                    ['id' => $recipientId],
                );
                $counts['skipped']++;
                continue;
            }

            try {
                $token = Str::randomToken();
                $this->db->execute(
                    'INSERT INTO newsletter_unsubscribe_tokens (subscriber_id, token_hash)
                     VALUES (:subscriber_id, :token_hash)',
                    ['subscriber_id' => $subscriberId, 'token_hash' => Str::hashToken($token)],
                );

                $sent = $this->mail->sendNewsletter(
                    (string) $subscriber['email'],
                    (string) $recipient['subject'],
                    (string) $recipient['message'],
                    $this->mail->newsletterUnsubscribeUrl($token),
                );
                if (!$sent) {
                    throw new \RuntimeException('The configured mail transport did not accept the message.');
                }

                $this->db->execute(
                    "UPDATE newsletter_campaign_recipients
                     SET status = 'sent', sent_at = UTC_TIMESTAMP(), claimed_at = NULL, last_error = NULL
                     WHERE id = :id AND status = 'sending'",
                    ['id' => $recipientId],
                );
                $counts['sent']++;
            } catch (\Throwable $e) {
                $failed = $attempt >= 3;
                $this->db->execute(
                    "UPDATE newsletter_campaign_recipients
                     SET status = :status, claimed_at = NULL, last_error = :error
                     WHERE id = :id AND status = 'sending'",
                    [
                        'status' => $failed ? 'failed' : 'queued',
                        'error' => 'Delivery attempt failed.',
                        'id' => $recipientId,
                    ],
                );
                Logger::instance()->error('Newsletter campaign delivery failed', [
                    'campaign_id' => (int) $recipient['campaign_id'],
                    'recipient_id' => $recipientId,
                    'attempt' => $attempt,
                    'exception' => $e,
                ]);
                if ($failed) {
                    $counts['failed']++;
                }
            }
        }

        $this->db->execute(
            "UPDATE newsletter_campaigns c
             SET sent_count = (
                     SELECT COUNT(*) FROM newsletter_campaign_recipients r
                     WHERE r.campaign_id = c.id AND r.status = 'sent'
                 ),
                 failed_count = (
                     SELECT COUNT(*) FROM newsletter_campaign_recipients r
                     WHERE r.campaign_id = c.id AND r.status = 'failed'
                 ),
                 status = CASE
                     WHEN EXISTS (
                         SELECT 1 FROM newsletter_campaign_recipients r
                         WHERE r.campaign_id = c.id AND r.status IN ('queued', 'sending')
                     ) THEN 'sending'
                     WHEN EXISTS (
                         SELECT 1 FROM newsletter_campaign_recipients r
                         WHERE r.campaign_id = c.id AND r.status = 'failed'
                     ) THEN 'sent_with_errors'
                     ELSE 'sent'
                 END,
                 completed_at = CASE
                     WHEN EXISTS (
                         SELECT 1 FROM newsletter_campaign_recipients r
                         WHERE r.campaign_id = c.id AND r.status IN ('queued', 'sending')
                     ) THEN NULL
                     ELSE COALESCE(c.completed_at, UTC_TIMESTAMP())
                 END
             WHERE c.status IN ('queued', 'sending')"
        );

        return $counts;
    }

    public function unsubscribe(string $token, Request $request): bool
    {
        if ($token === '') {
            return false;
        }

        $tokenHash = Str::hashToken($token);
        $subscriber = $this->db->selectOne(
            'SELECT s.id
             FROM newsletter_unsubscribe_tokens t
             JOIN newsletter_subscribers s ON s.id = t.subscriber_id
             WHERE t.token_hash = :token_hash AND t.used_at IS NULL
             LIMIT 1',
            ['token_hash' => $tokenHash],
        );
        if ($subscriber === null) {
            return false;
        }

        $subscriberId = (int) $subscriber['id'];
        $this->db->transaction(function () use ($subscriberId, $tokenHash): void {
            $this->db->execute(
                "UPDATE newsletter_subscribers
                 SET status = 'unsubscribed', unsubscribed_at = UTC_TIMESTAMP()
                 WHERE id = :id",
                ['id' => $subscriberId],
            );
            $this->db->execute(
                'UPDATE newsletter_unsubscribe_tokens
                 SET used_at = UTC_TIMESTAMP()
                 WHERE subscriber_id = :subscriber_id AND token_hash = :token_hash',
                ['subscriber_id' => $subscriberId, 'token_hash' => $tokenHash],
            );
        });

        $this->audit->record(null, 'newsletter.unsubscribed', 'subscriber', $subscriberId, $request);

        return true;
    }
}
