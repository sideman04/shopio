<?php

declare(strict_types=1);

namespace Shopio\Repositories;

use Shopio\Database\Database;

final class EmailNotificationOutboxRepository
{
    public function __construct(private readonly Database $db)
    {
    }

    public function enqueue(
        string $eventKey,
        string $eventType,
        string $recipientEmail,
        ?string $recipientName,
        string $subject,
        string $textBody,
        ?string $htmlBody,
        ?array $payload = null,
    ): bool {
        $statement = $this->db->execute(
            'INSERT IGNORE INTO email_notification_outbox
             (event_key,event_type,recipient_email,recipient_name,subject,text_body,html_body,payload)
             VALUES (:event_key,:event_type,:recipient_email,:recipient_name,:subject,:text_body,:html_body,:payload)',
            [
                'event_key' => substr(hash('sha256', $eventKey), 0, 191),
                'event_type' => substr($eventType, 0, 100),
                'recipient_email' => substr($recipientEmail, 0, 254),
                'recipient_name' => $recipientName,
                'subject' => substr($subject, 0, 180),
                'text_body' => $textBody,
                'html_body' => $htmlBody,
                'payload' => $payload === null ? null : json_encode($payload, JSON_UNESCAPED_SLASHES),
            ],
        );

        return $this->db->affectedRows($statement) === 1;
    }

    public function claim(int $limit): array
    {
        $now = gmdate('Y-m-d H:i:s');
        $id = $this->db->scalar(
            "SELECT id FROM email_notification_outbox
             WHERE status IN ('pending','retry_scheduled') AND available_at <= :now
             ORDER BY available_at ASC, id ASC LIMIT 1",
            ['now' => $now],
        );
        if ($id === null) {
            return [];
        }

        $rows = [];
        for ($i = 0; $i < $limit; $i++) {
            $row = $this->db->selectOne(
                "SELECT * FROM email_notification_outbox
                 WHERE status IN ('pending','retry_scheduled') AND available_at <= :now
                 ORDER BY available_at ASC, id ASC LIMIT 1",
                ['now' => $now],
            );
            if ($row === null) {
                break;
            }
            $claimed = $this->db->execute(
                "UPDATE email_notification_outbox SET status='processing', locked_at=:now, attempts=attempts+1
                 WHERE id=:id AND status IN ('pending','retry_scheduled')",
                ['id' => (int) $row['id'], 'now' => $now],
            );
            if ($this->db->affectedRows($claimed) === 1) {
                $claimedRow = $this->db->selectOne(
                    'SELECT * FROM email_notification_outbox WHERE id=:id',
                    ['id' => (int) $row['id']],
                );
                if ($claimedRow !== null) {
                    $rows[] = $claimedRow;
                }
            }
        }
        return $rows;
    }

    public function markSent(int $id): void
    {
        $this->db->execute(
            "UPDATE email_notification_outbox SET status='sent',sent_at=UTC_TIMESTAMP(),locked_at=NULL,failure_code=NULL,failure_reason=NULL WHERE id=:id",
            ['id' => $id],
        );
    }

    public function markFailure(int $id, int $attempts, int $maxAttempts, bool $retryable, string $code, string $reason): void
    {
        $retry = $retryable && $attempts < $maxAttempts;
        $delay = $retry ? min(3600, 60 * (2 ** max(0, $attempts - 1))) : 0;
        $status = $retry ? 'retry_scheduled' : 'failed';
        $availableAt = gmdate('Y-m-d H:i:s', time() + $delay);
        $this->db->execute(
            "UPDATE email_notification_outbox
             SET status=:status,available_at=:available_at,locked_at=NULL,failure_code=:code,failure_reason=:reason
             WHERE id=:id",
            ['status' => $status, 'available_at' => $availableAt, 'code' => substr($code, 0, 60), 'reason' => substr($reason, 0, 500), 'id' => $id],
        );
    }

    public function retry(int $id): bool
    {
        $row = $this->db->selectOne('SELECT status FROM email_notification_outbox WHERE id=:id', ['id' => $id]);
        if ($row === null) {
            return false;
        }
        $this->db->execute(
            "UPDATE email_notification_outbox SET status='pending',available_at=UTC_TIMESTAMP(),locked_at=NULL,failure_code=NULL,failure_reason=NULL WHERE id=:id",
            ['id' => $id],
        );
        return true;
    }

    public function dashboard(): array
    {
        return [
            'totals' => $this->db->selectOne(
                "SELECT COUNT(*) queued,
                 SUM(status='sent') sent,
                 SUM(status='failed') failed,
                 SUM(status='pending') pending,
                 SUM(status='processing') processing,
                 SUM(status='retry_scheduled') retry_scheduled
                 FROM email_notification_outbox"
            ) ?? [],
            'recent' => $this->db->select(
                'SELECT id,event_key,event_type,recipient_email,recipient_name,subject,status,attempts,max_attempts,available_at,sent_at,failure_code,failure_reason,created_at
                 FROM email_notification_outbox ORDER BY id DESC LIMIT 100'
            ),
        ];
    }
}
