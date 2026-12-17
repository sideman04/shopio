<?php

declare(strict_types=1);

namespace Shopio\Services\Mail;

use Shopio\Config\Config;
use Shopio\Exceptions\HttpException;

/**
 * Composes transactional emails. HTML is escaped; the only interpolated values
 * are the recipient name and a single-use token that is never logged.
 */
final class MailService
{
    public function __construct(private readonly Mailer $mailer)
    {
    }

    public function mailer(): Mailer
    {
        return $this->mailer;
    }

    public function lastDeliveryFailure(): ?MailFailure
    {
        return $this->mailer instanceof FailureAwareMailer
            ? $this->mailer->lastFailure()
            : null;
    }

    public function sendEmailVerification(string $to, string $name, string $token, bool $seller = false): bool
    {
        $url = $this->link($seller ? '/seller/verify-email' : '/verify-email', ['token' => $token]);
        $ttlSeconds = max(60, Config::int('EMAIL_VERIFY_TTL', 86400));
        $expiry = $ttlSeconds >= 3600
            ? 'This link expires in about ' . (int) ceil($ttlSeconds / 3600) . ' '
                . ((int) ceil($ttlSeconds / 3600) === 1 ? 'hour.' : 'hours.')
            : 'This link expires in about ' . (int) ceil($ttlSeconds / 60) . ' minutes.';
        $subject = $seller ? 'Verify your RAGIZE seller email' : 'Verify your RAGIZE email';
        $headline = $seller ? 'Verify your email to continue' : 'Welcome to RAGIZE';
        $intro = $seller
            ? 'Your seller account is ready. Verify your email before submitting your business verification documents.'
            : 'Thanks for creating a RAGIZE account. Verify your email address to activate your account.';
        $buttonLabel = $seller ? 'Verify email and continue' : 'Verify my email';
        $expiry .= ' It can only be used once.';
        $nameText = trim(strip_tags($name));

        $body = "Hello {$nameText},\n\n{$intro}\n\n"
            . "{$buttonLabel}:\n{$url}\n\n{$expiry}\n\n"
            . "If you did not create a RAGIZE account, you can safely ignore this email.";
        $htmlBody = $this->authEmailHtml(
            $headline,
            $intro,
            $buttonLabel,
            $url,
            $expiry,
            'If you did not create a RAGIZE account, you can safely ignore this email.',
            $name,
        );

        return $this->mailer->send($to, $subject, $body, $name, $htmlBody);
    }

    public function sendWelcome(string $to, string $name): bool
    {
        $loginUrl = $this->link('/login');
        $body = "Hello " . trim(strip_tags($name)) . ",\n\n"
            . "Welcome to RAGIZE. Your email address has been verified and your account is ready.\n\n"
            . "Sign in: {$loginUrl}\n\n"
            . "Use your RAGIZE account to manage orders, save preferences, track deliveries and support independent sellers.";
        $html = $this->authEmailHtml(
            'Welcome to RAGIZE',
            'Your email address has been verified and your account is ready.',
            'Sign in to RAGIZE',
            $loginUrl,
            'Your account is now active.',
            'Use RAGIZE to manage orders, track deliveries and discover products from trusted sellers.',
            $name,
        );
        return $this->mailer->send($to, 'Welcome to RAGIZE', $body, $name, $html);
    }

    public function sendPasswordReset(string $to, string $name, string $token): bool
    {
        $url = $this->link('/reset-password', ['token' => $token]);
        $ttlMinutes = max(1, (int) ceil(Config::int('PASSWORD_RESET_TTL', 3600) / 60));
        $expiry = "This link expires in {$ttlMinutes} minutes and can only be used once.";
        $intro = 'A password reset was requested for your RAGIZE account.';
        $nameText = trim(strip_tags($name));
        $securityNote = 'If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.';

        $body = "Hello {$nameText},\n\n{$intro}\n\n"
            . "Reset your password:\n{$url}\n\n{$expiry}\n\n{$securityNote}";
        $htmlBody = $this->authEmailHtml(
            'Reset your password',
            $intro,
            'Reset password',
            $url,
            $expiry,
            $securityNote,
            $name,
        );

        return $this->mailer->send($to, 'Reset your RAGIZE password', $body, $name, $htmlBody);
    }

    public function sendPhoneVerificationCode(string $phone, string $code): void
    {
        throw new HttpException(503, 'SMS delivery is not configured on this backend.');
    }

    public function sendOrderConfirmation(string $to, string $name, string $orderNumber, string $total, string $currency): void
    {
        $body = "Hello {$this->escape($name)},\n\n"
            . "Thank you for your RAGIZE order {$this->escape($orderNumber)}.\n"
            . "Total: {$this->escape($total)} {$this->escape($currency)}\n\n"
            . "We will notify you when your order is on its way.";
        $html = $this->transactionEmailHtml(
            'Your order is confirmed',
            $name,
            "Thank you for your RAGIZE order {$orderNumber}.",
            [
                'Order reference' => $orderNumber,
                'Order total' => "{$total} {$currency}",
            ],
            'We will notify you as your order moves through the fulfillment process.',
        );
        $this->mailer->send($to, "RAGIZE order {$orderNumber} confirmed", $body, $name, $html);
    }

    public function sendNewsletter(string $to, string $subject, string $message, string $unsubscribeUrl): bool
    {
        $body = $message . "\n\n---\n"
            . "You are receiving this email because you subscribed to RAGIZE updates.\n"
            . "Unsubscribe: {$unsubscribeUrl}";
        $safeUrl = $this->escape($unsubscribeUrl);
        $formattedMessage = nl2br($this->escape($message), false);
        $html = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
            . '<meta name="viewport" content="width=device-width, initial-scale=1">'
            . '<title>' . $this->escape($subject) . '</title></head>'
            . '<body style="margin:0;padding:24px 12px;background:#f5f2eb;font-family:Arial,Helvetica,sans-serif;color:#222">'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;margin:0 auto">'
            . '<tr><td style="padding:0 0 18px;text-align:center;font-size:22px;font-weight:700;letter-spacing:3px;color:#20241f">RAGIZE</td></tr>'
            . '<tr><td style="padding:32px;background:#fff;border:1px solid #e8e4dc;border-radius:12px">'
            . '<h1 style="margin:0 0 20px;font-size:24px;line-height:32px;color:#20241f">' . $this->escape($subject) . '</h1>'
            . '<div style="font-size:15px;line-height:25px;color:#555">' . $formattedMessage . '</div>'
            . '</td></tr><tr><td style="padding:18px 10px;text-align:center;font-size:12px;line-height:20px;color:#777">'
            . 'You are receiving this email because you subscribed to RAGIZE updates. '
            . '<a href="' . $safeUrl . '" style="color:#805b20">Unsubscribe</a>.'
            . '</td></tr></table></body></html>';

        return $this->mailer->send($to, $subject, $body, null, $html);
    }

    /**
     * @return array{html:string,text:string}
     */
    public function renderAnnouncement(
        string $heading,
        string $message,
        ?string $ctaText = null,
        ?string $ctaUrl = null,
        ?string $unsubscribeUrl = null,
    ): array {
        $siteUrl = rtrim(Config::get('FRONTEND_URL', Config::get('APP_URL', '') ?? '') ?? '', '/');
        $logoUrl = $siteUrl . '/logo.png';
        $content = trim($message);
        $plainText = $heading . "\n\n" . $content;
        $htmlContent = nl2br($this->escape($content), false);
        $safeCta = '';
        if ($ctaText !== null && $ctaUrl !== null) {
            $safeCta = '<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:28px">'
                . '<tr><td align="center" style="border-radius:7px;background:#b98a3b">'
                . '<a href="' . $this->escape($ctaUrl) . '" style="display:inline-block;padding:13px 22px;border:1px solid #b98a3b;border-radius:7px;color:#fff;text-decoration:none;font-size:14px;font-weight:700">'
                . $this->escape($ctaText) . '</a></td></tr></table>';
            $plainText .= "\n\n{$ctaText}:\n{$ctaUrl}";
        }

        $unsubscribe = '';
        if ($unsubscribeUrl !== null) {
            $plainText .= "\n\nYou are receiving this message because you subscribed to Ragize updates.\n"
                . "Unsubscribe: {$unsubscribeUrl}";
            $unsubscribe = '<p style="margin:12px 0 0">You are receiving this message because you subscribed to Ragize updates. '
                . '<a href="' . $this->escape($unsubscribeUrl) . '" style="color:#805b20">Unsubscribe</a>.</p>';
        }

        $html = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
            . '<meta name="viewport" content="width=device-width, initial-scale=1">'
            . '<meta name="x-apple-disable-message-reformatting"><title>' . $this->escape($heading) . '</title></head>'
            . '<body style="margin:0;padding:0;background:#f5f2eb;font-family:Arial,Helvetica,sans-serif;color:#222">'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f5f2eb">'
            . '<tr><td align="center" style="padding:32px 12px">'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px">'
            . '<tr><td align="center" style="padding:0 0 20px">'
            . '<a href="' . $this->escape($siteUrl) . '" style="text-decoration:none">'
            . '<img src="' . $this->escape($logoUrl) . '" width="145" alt="Ragize" style="display:block;width:145px;max-width:100%;height:auto;border:0">'
            . '</a></td></tr>'
            . '<tr><td style="padding:34px 30px;background:#fff;border:1px solid #e8e4dc;border-radius:12px">'
            . '<h1 style="margin:0 0 20px;font-size:25px;line-height:33px;color:#20241f">'
            . $this->escape($heading) . '</h1>'
            . '<div style="font-size:15px;line-height:26px;color:#555">' . $htmlContent . '</div>'
            . $safeCta
            . '</td></tr>'
            . '<tr><td style="padding:18px 12px;text-align:center;font-size:12px;line-height:20px;color:#777">'
            . '<a href="' . $this->escape($siteUrl) . '" style="color:#805b20">Visit Ragize</a>. '
            . 'Ragize – Online Shopping Marketplace.' . $unsubscribe
            . '</td></tr></table></td></tr></table></body></html>';

        return ['html' => $html, 'text' => $plainText];
    }

    public function sendAnnouncement(
        string $to,
        string $subject,
        string $heading,
        string $message,
        ?string $ctaText = null,
        ?string $ctaUrl = null,
        ?string $unsubscribeUrl = null,
    ): bool {
        $rendered = $this->renderAnnouncement($heading, $message, $ctaText, $ctaUrl, $unsubscribeUrl);

        return $this->mailer->send($to, $subject, $rendered['text'], null, $rendered['html']);
    }

    public function newsletterUnsubscribeUrl(string $token): string
    {
        return $this->link('/newsletter/unsubscribe', ['token' => $token]);
    }

    public function sendOrderStatusChanged(string $to, string $name, string $orderNumber, string $status): void
    {
        $body = "Hello {$this->escape($name)},\n\n"
            . "Your RAGIZE order {$this->escape($orderNumber)} is now: {$this->escape($status)}.";

        $html = $this->transactionEmailHtml(
            'Order status updated',
            $name,
            "Your RAGIZE order {$orderNumber} has been updated.",
            [
                'Order reference' => $orderNumber,
                'New status' => ucwords(str_replace('_', ' ', $status)),
            ],
            'Sign in to RAGIZE for the latest order and fulfillment information.',
        );
        $this->mailer->send($to, "RAGIZE order {$orderNumber} update", $body, $name, $html);
    }

    public function sendPayoutDecision(string $to, string $name, string $reference, string $status, string $amount, string $currency): void
    {
        $body = "Hello {$this->escape($name)},\n\n"
            . "Your payout request {$this->escape($reference)} ({$this->escape($amount)} {$this->escape($currency)}) "
            . "is now: {$this->escape($status)}.";

        $html = $this->transactionEmailHtml(
            'Payout status updated',
            $name,
            "Your payout request {$reference} has been updated.",
            [
                'Payout reference' => $reference,
                'Amount' => "{$amount} {$currency}",
                'Status' => ucwords(str_replace('_', ' ', $status)),
            ],
            'Open your seller payout dashboard for more details.',
        );
        $this->mailer->send($to, 'RAGIZE payout update', $body, $name, $html);
    }

    /**
     * @param array<string,string> $query
     */
    private function link(string $path, array $query = []): string
    {
        $base = rtrim(Config::get('FRONTEND_URL', Config::get('APP_URL', 'http://localhost:5173') ?? '') ?? '', '/');
        $url = $base . $path;

        if ($query !== []) {
            $url .= '?' . http_build_query($query);
        }

        return $url;
    }

    private function escape(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    /**
     * @param array<string,string> $details
     */
    public function renderTransactionEmail(
        string $headline,
        string $name,
        string $intro,
        array $details,
        string $followUp,
    ): string {
        return $this->transactionEmailHtml($headline, $name, $intro, $details, $followUp);
    }

    private function transactionEmailHtml(
        string $headline,
        string $name,
        string $intro,
        array $details,
        string $followUp,
    ): string {
        $rows = '';
        foreach ($details as $label => $value) {
            $rows .= '<tr><td style="padding:10px 12px;border-bottom:1px solid #eeeae3;font-size:13px;color:#777">'
                . $this->escape($label)
                . '</td><td align="right" style="padding:10px 12px;border-bottom:1px solid #eeeae3;font-size:13px;font-weight:700;color:#20241f">'
                . $this->escape($value) . '</td></tr>';
        }

        return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
            . '<meta name="viewport" content="width=device-width, initial-scale=1">'
            . '<meta name="x-apple-disable-message-reformatting"><title>' . $this->escape($headline) . '</title></head>'
            . '<body style="margin:0;padding:0;background:#f5f2eb;font-family:Arial,Helvetica,sans-serif;color:#222">'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f5f2eb">'
            . '<tr><td align="center" style="padding:36px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px">'
            . '<tr><td style="padding:0 0 18px;text-align:center"><span style="font-size:22px;font-weight:700;letter-spacing:3px;color:#20241f">RAGIZE</span>'
            . '<span style="display:block;margin-top:5px;font-size:11px;letter-spacing:1px;color:#777">ONLINE MARKETPLACE</span></td></tr>'
            . '<tr><td style="padding:36px 34px;background:#fff;border:1px solid #e8e4dc;border-radius:12px">'
            . '<p style="margin:0 0 8px;font-size:14px;line-height:22px;color:#625f58">Hello ' . $this->escape(trim($name)) . ',</p>'
            . '<h1 style="margin:0 0 14px;font-size:25px;line-height:32px;color:#20241f">' . $this->escape($headline) . '</h1>'
            . '<p style="margin:0 0 22px;font-size:15px;line-height:24px;color:#555">' . $this->escape($intro) . '</p>'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #eeeae3;border-radius:8px">'
            . $rows . '</table>'
            . '<p style="margin:22px 0 0;font-size:13px;line-height:21px;color:#6b675f">' . $this->escape($followUp) . '</p>'
            . '</td></tr><tr><td style="padding:18px 12px;text-align:center;font-size:11px;line-height:18px;color:#888">'
            . 'Need help? Contact <a href="mailto:support@ragize.com" style="color:#805b20;text-decoration:none">support@ragize.com</a>.'
            . '</td></tr></table></td></tr></table></body></html>';
    }

    private function authEmailHtml(
        string $headline,
        string $intro,
        string $buttonLabel,
        string $url,
        string $expiry,
        string $securityNote,
        string $name,
    ): string {
        $safeUrl = $this->escape($url);

        return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
            . '<meta name="viewport" content="width=device-width, initial-scale=1">'
            . '<meta name="x-apple-disable-message-reformatting"><title>' . $this->escape($headline) . '</title></head>'
            . '<body style="margin:0;padding:0;background:#f5f2eb;font-family:Arial,Helvetica,sans-serif;color:#222">'
            . '<div style="display:none;font-size:1px;color:#f5f2eb;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden">'
            . $this->escape($intro) . '</div>'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f5f2eb">'
            . '<tr><td align="center" style="padding:36px 16px">'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px">'
            . '<tr><td style="padding:0 0 18px;text-align:center">'
            . '<span style="font-size:22px;font-weight:700;letter-spacing:3px;color:#20241f">RAGIZE</span>'
            . '<span style="display:block;margin-top:5px;font-size:11px;letter-spacing:1px;color:#777">ONLINE MARKETPLACE</span>'
            . '</td></tr><tr><td style="padding:36px 34px;background:#fff;border:1px solid #e8e4dc;border-radius:12px">'
            . '<p style="margin:0 0 8px;font-size:14px;line-height:22px;color:#625f58">Hello ' . $this->escape(trim($name)) . ',</p>'
            . '<h1 style="margin:0 0 14px;font-size:25px;line-height:32px;color:#20241f">' . $this->escape($headline) . '</h1>'
            . '<p style="margin:0 0 24px;font-size:15px;line-height:24px;color:#555">' . $this->escape($intro) . '</p>'
            . '<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="border-radius:7px;background:#b98a3b">'
            . '<a href="' . $safeUrl . '" style="display:inline-block;padding:13px 22px;border:1px solid #b98a3b;border-radius:7px;color:#fff;text-decoration:none;font-size:14px;font-weight:700">'
            . $this->escape($buttonLabel) . '</a></td></tr></table>'
            . '<p style="margin:22px 0 0;font-size:13px;line-height:21px;color:#6b675f">' . $this->escape($expiry) . '</p>'
            . '<div style="height:1px;margin:24px 0;background:#eeeae3"></div>'
            . '<p style="margin:0 0 8px;font-size:12px;line-height:19px;color:#777">If the button does not work, copy and paste this link into your browser:</p>'
            . '<p style="margin:0 0 20px;overflow-wrap:anywhere;font-size:12px;line-height:19px"><a href="' . $safeUrl . '" style="color:#805b20">' . $safeUrl . '</a></p>'
            . '<p style="margin:0;font-size:12px;line-height:19px;color:#777">' . $this->escape($securityNote) . '</p>'
            . '</td></tr><tr><td style="padding:18px 12px;text-align:center;font-size:11px;line-height:18px;color:#888">'
            . 'This is an automated message from RAGIZE. Please do not reply to this email.'
            . '</td></tr></table></td></tr></table></body></html>';
    }
}
