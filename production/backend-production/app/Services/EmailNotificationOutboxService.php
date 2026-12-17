<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Repositories\EmailNotificationOutboxRepository;
use Shopio\Services\Mail\MailService;
use Throwable;

final class EmailNotificationOutboxService
{
    public function __construct(
        private readonly EmailNotificationOutboxRepository $outbox,
        private readonly MailService $mail,
    ) {
    }

    public function enqueue(
        string $eventKey,
        string $eventType,
        string $recipientEmail,
        ?string $recipientName,
        string $subject,
        string $textBody,
        ?string $htmlBody = null,
        ?array $payload = null,
    ): bool {
        if (!filter_var($recipientEmail, FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        return $this->outbox->enqueue(
            $eventKey,
            $eventType,
            $recipientEmail,
            $recipientName,
            $subject,
            $textBody,
            $htmlBody,
            $payload,
        );
    }

    public function processBatch(int $limit = 25): array
    {
        $claimed = $this->outbox->claim(max(1, min(100, $limit)));
        $sent = 0;
        $failed = 0;
        $scheduled = 0;

        foreach ($claimed as $row) {
            $attempts = (int) $row['attempts'];
            $maxAttempts = (int) $row['max_attempts'];
            try {
                $ok = $this->mail->mailer()->send(
                    (string) $row['recipient_email'],
                    (string) $row['subject'],
                    (string) $row['text_body'],
                    $row['recipient_name'] !== null ? (string) $row['recipient_name'] : null,
                    $row['html_body'] !== null ? (string) $row['html_body'] : null,
                );
                if ($ok) {
                    $this->outbox->markSent((int) $row['id']);
                    $sent++;
                    continue;
                }

                $failure = $this->mail->lastDeliveryFailure();
                $retryable = $failure?->retryable ?? false;
                $code = $failure?->code ?? 'smtp_delivery_failed';
                $reason = $failure?->details ?? 'SMTP transport did not accept the message.';
                $this->outbox->markFailure((int) $row['id'], $attempts, $maxAttempts, $retryable, $code, $reason);
                if ($retryable && $attempts < $maxAttempts) {
                    $scheduled++;
                } else {
                    $failed++;
                }
            } catch (Throwable $e) {
                $this->outbox->markFailure((int) $row['id'], $attempts, $maxAttempts, true, 'smtp_unexpected_failure', substr($e->getMessage(), 0, 500));
                $scheduled++;
            }
        }

        return ['claimed' => count($claimed), 'sent' => $sent, 'failed' => $failed, 'retryScheduled' => $scheduled];
    }

    public function dashboard(): array
    {
        return $this->outbox->dashboard();
    }

    public function retry(int $id): bool
    {
        return $this->outbox->retry($id);
    }
}
