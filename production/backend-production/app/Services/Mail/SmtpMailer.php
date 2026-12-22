<?php

declare(strict_types=1);

namespace Shopio\Services\Mail;

use PHPMailer\PHPMailer\PHPMailer;
use Shopio\Config\Config;
use Shopio\Repositories\SettingsRepository;
use Shopio\Support\Logger;
use Throwable;

final class SmtpMailer implements FailureAwareMailer
{
    private ?MailFailure $lastFailure = null;

    public function __construct(private readonly SettingsRepository $settings)
    {
    }

    public function name(): string
    {
        return 'smtp';
    }

    public function lastFailure(): ?MailFailure
    {
        return $this->lastFailure;
    }

    public function send(
        string $to,
        string $subject,
        string $body,
        ?string $name = null,
        ?string $htmlBody = null,
    ): bool {
        $mail = null;
        $username = '';
        $password = '';
        $this->lastFailure = null;

        try {
            $host = trim((string) Config::get('MAIL_HOST', ''));
            $port = (int) Config::get('MAIL_PORT', '465');
            $username = trim((string) Config::get('MAIL_USERNAME', ''));
            $password = (string) Config::get('MAIL_PASSWORD', '');
            $from = trim((string) Config::get('MAIL_FROM', $username));
            $fromName = trim((string) $this->settings->get(
                'emails.from_name',
                Config::get('MAIL_FROM_NAME', 'Ragize') ?? 'Ragize',
            ));
            $replyTo = trim((string) $this->settings->get('emails.reply_to', ''));
            $encryption = strtolower(trim(
                (string) Config::get('MAIL_ENCRYPTION', 'ssl')
            ));

            if (
                $host === '' ||
                $username === '' ||
                $password === '' ||
                $from === '' ||
                !filter_var($from, FILTER_VALIDATE_EMAIL)
            ) {
                $this->logFailure(
                    'SMTP configuration validation failed',
                    forcedCategory: 'smtp_configuration_failure',
                );

                return false;
            }
            if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
                $this->logFailure(
                    'SMTP recipient validation failed',
                    forcedCategory: 'invalid_recipient',
                    recipient: $to,
                );

                return false;
            }
            if ($replyTo !== '' && filter_var($replyTo, FILTER_VALIDATE_EMAIL) === false) {
                $this->logFailure(
                    'SMTP reply-to validation failed',
                    forcedCategory: 'smtp_configuration_failure',
                );

                return false;
            }

            $mail = new PHPMailer(true);

            $mail->isSMTP();
            $mail->Host = $host;
            $mail->SMTPAuth = true;
            $mail->Username = $username;
            $mail->Password = $password;
            $mail->Port = $port;
            $mail->Timeout = 20;
            $mail->CharSet = 'UTF-8';

            if ($encryption === 'ssl') {
                $mail->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
            } elseif ($encryption === 'tls') {
                $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
            } else {
                $this->logFailure(
                    'Unsupported SMTP encryption setting',
                    forcedCategory: 'smtp_configuration_failure',
                );

                return false;
            }

            $mail->setFrom($from, $fromName);
            if ($replyTo !== '') {
                $mail->addReplyTo($replyTo, $fromName);
            }
            $mail->addAddress($to, $name ?? '');
            $mail->Subject = str_replace(["\r", "\n"], ' ', $subject);
            $mail->isHTML($htmlBody !== null);
            $mail->Body = $htmlBody ?? $body;
            if ($htmlBody !== null) {
                $mail->AltBody = $body;
            }

            $sent = $mail->send();
            if (!$sent) {
                $this->logFailure('SMTP transport rejected the message', $mail, null, $username, $password, $to);
            }

            return $sent;
        } catch (Throwable $e) {
            $this->logFailure('SMTP message delivery failed', $mail, $e, $username, $password, $to);

            return false;
        }
    }

    private function logFailure(
        string $reason,
        ?PHPMailer $mail = null,
        ?Throwable $exception = null,
        string $username = '',
        string $password = '',
        string $recipient = '',
        ?string $forcedCategory = null,
    ): void {
        $smtpError = $mail?->getSMTPInstance()->getError() ?? [];
        $diagnostic = (string) ($smtpError['detail'] ?? '')
            ?: ($mail?->ErrorInfo ?: ($exception?->getMessage() ?? 'SMTP transport did not provide diagnostic details.'));
        foreach (array_filter([$username, $password, $recipient], static fn (string $value): bool => $value !== '') as $value) {
            $diagnostic = str_ireplace($value, '[REDACTED]', $diagnostic);
        }

        $responseCode = (string) ($smtpError['smtp_code'] ?? '');
        $code = $forcedCategory ?? $this->classifyFailure($responseCode, $diagnostic);
        $retryable = in_array(
            $code,
            ['smtp_connection_failure', 'smtp_temporary_failure', 'smtp_rate_limited'],
            true,
        );
        $diagnostic = substr($diagnostic, 0, 500);
        $this->lastFailure = new MailFailure($code, $retryable, $diagnostic);

        Logger::instance()->error($reason, [
            'exception_type' => $exception === null ? null : $exception::class,
            'failure_code' => $code,
            'smtp_response_code' => $responseCode,
            'diagnostic' => $diagnostic,
        ]);
    }

    private function classifyFailure(string $responseCode, string $diagnostic): string
    {
        $diagnostic = strtolower($diagnostic);
        if (
            $responseCode === '535'
            || str_contains($diagnostic, 'authenticate')
            || str_contains($diagnostic, 'authentication')
        ) {
            return 'smtp_authentication_failure';
        }
        if (
            str_contains($diagnostic, 'rate limit')
            || str_contains($diagnostic, 'too many messages')
            || str_contains($diagnostic, 'quota exceeded')
        ) {
            return 'smtp_rate_limited';
        }
        if (
            in_array($responseCode, ['550', '551', '553'], true)
            || str_contains($diagnostic, 'invalid recipient')
            || str_contains($diagnostic, 'recipient address rejected')
            || str_contains($diagnostic, 'mailbox unavailable')
        ) {
            return 'invalid_recipient';
        }
        if (str_starts_with($responseCode, '5')) {
            return 'permanent_smtp_failure';
        }
        if (
            str_starts_with($responseCode, '4')
            || str_contains($diagnostic, 'connect')
            || str_contains($diagnostic, 'connection')
            || str_contains($diagnostic, 'timeout')
            || str_contains($diagnostic, 'timed out')
            || str_contains($diagnostic, 'no route')
        ) {
            return str_starts_with($responseCode, '4')
                ? 'smtp_temporary_failure'
                : 'smtp_connection_failure';
        }

        return 'smtp_temporary_failure';
    }
}
