<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services\Mail;

use PHPUnit\Framework\TestCase;
use Shopio\Config\Config;
use Shopio\Exceptions\HttpException;
use Shopio\Services\Mail\Mailer;
use Shopio\Services\Mail\MailService;

final class MailServiceTest extends TestCase
{
    protected function setUp(): void
    {
        Config::reset();
        Config::set('FRONTEND_URL', 'https://ragize.example');
        Config::set('EMAIL_VERIFY_TTL', '7200');
        Config::set('PASSWORD_RESET_TTL', '1800');
    }

    protected function tearDown(): void
    {
        Config::reset();
    }

    public function test_customer_verification_email_has_branded_html_and_text_fallback(): void
    {
        $mailer = new RecordingMailer();
        $service = new MailService($mailer);

        self::assertTrue($service->sendEmailVerification('customer@example.com', 'Amina', 'verify-token'));

        self::assertSame('Verify your RAGIZE email', $mailer->message['subject']);
        self::assertStringContainsString('https://ragize.example/verify-email?token=verify-token', $mailer->message['body']);
        self::assertStringContainsString('Verify my email', $mailer->message['html']);
        self::assertStringContainsString('background:#f5f2eb', $mailer->message['html']);
        self::assertStringContainsString('This link expires in about 2 hours', $mailer->message['html']);
    }

    public function test_seller_verification_uses_seller_page_and_escapes_html(): void
    {
        $mailer = new RecordingMailer();
        $service = new MailService($mailer);

        self::assertTrue($service->sendEmailVerification(
            'seller@example.com',
            '<img src=x onerror=alert(1)>',
            'seller-token',
            true,
        ));

        self::assertStringContainsString('/seller/verify-email?token=seller-token', $mailer->message['body']);
        self::assertStringContainsString('Verify email and continue', $mailer->message['html']);
        self::assertStringNotContainsString('<img src=x', $mailer->message['html']);
        self::assertStringContainsString('&lt;img src=x onerror=alert(1)&gt;', $mailer->message['html']);
    }

    public function test_welcome_email_is_branded_and_escaped(): void
    {
        $mailer = new RecordingMailer();
        $service = new MailService($mailer);

        self::assertTrue($service->sendWelcome('customer@example.com', '<b>Amina</b>'));
        self::assertSame('Welcome to RAGIZE', $mailer->message['subject']);
        self::assertStringContainsString('https://ragize.example/login', $mailer->message['body']);
        self::assertStringContainsString('&lt;b&gt;Amina&lt;/b&gt;', $mailer->message['html']);
        self::assertStringNotContainsString('<b>Amina</b>', $mailer->message['html']);
    }

    public function test_password_reset_email_has_single_use_link_and_plain_text_fallback(): void
    {
        $mailer = new RecordingMailer();
        $service = new MailService($mailer);

        self::assertTrue($service->sendPasswordReset('customer@example.com', 'Amina', 'reset-token'));

        self::assertStringContainsString('/reset-password?token=reset-token', $mailer->message['body']);
        self::assertStringContainsString('This link expires in 30 minutes', $mailer->message['html']);
        self::assertStringContainsString('Reset password', $mailer->message['html']);
        self::assertStringContainsString('/reset-password?token=reset-token', $mailer->message['html']);
    }

    public function test_newsletter_email_escapes_content_and_includes_unsubscribe_link(): void
    {
        $mailer = new RecordingMailer();
        $service = new MailService($mailer);

        self::assertTrue($service->sendNewsletter(
            'subscriber@example.com',
            'RAGIZE updates',
            "New products <script>alert(1)</script>\nVisit our store.",
            'https://ragize.example/newsletter/unsubscribe?token=opaque-token',
        ));

        self::assertSame('RAGIZE updates', $mailer->message['subject']);
        self::assertStringContainsString('Unsubscribe: https://ragize.example/newsletter/unsubscribe?token=opaque-token', $mailer->message['body']);
        self::assertStringContainsString('New products &lt;script&gt;alert(1)&lt;/script&gt;', $mailer->message['html']);
        self::assertStringContainsString('href="https://ragize.example/newsletter/unsubscribe?token=opaque-token"', $mailer->message['html']);
        self::assertStringNotContainsString('<script>', $mailer->message['html']);
    }

    public function test_announcement_email_has_logo_cta_unsubscribe_and_safe_text_alternative(): void
    {
        $service = new MailService(new RecordingMailer());

        $rendered = $service->renderAnnouncement(
            '<img src=x onerror=alert(1)>',
            "A new update <script>alert(1)</script>\nDetails are available.",
            'Read update',
            'https://ragize.example/updates',
            'https://ragize.example/newsletter/unsubscribe?token=opaque-token',
        );

        self::assertStringContainsString('src="https://ragize.example/logo.png"', $rendered['html']);
        self::assertStringContainsString('&lt;img src=x onerror=alert(1)&gt;', $rendered['html']);
        self::assertStringContainsString('&lt;script&gt;alert(1)&lt;/script&gt;', $rendered['html']);
        self::assertStringContainsString('href="https://ragize.example/updates"', $rendered['html']);
        self::assertStringContainsString('href="https://ragize.example/newsletter/unsubscribe?token=opaque-token"', $rendered['html']);
        self::assertStringNotContainsString('<script>', $rendered['html']);
        self::assertStringContainsString('Read update:', $rendered['text']);
        self::assertStringContainsString('Unsubscribe: https://ragize.example/newsletter/unsubscribe?token=opaque-token', $rendered['text']);
    }

    public function test_phone_verification_does_not_claim_sms_without_an_sms_provider(): void
    {
        $mailer = new RecordingMailer();
        $service = new MailService($mailer);

        try {
            $service->sendPhoneVerificationCode('+255700000000', '123456');
            self::fail('Phone verification should fail until an SMS provider is configured.');
        } catch (HttpException $exception) {
            self::assertSame(503, $exception->statusCode());
            self::assertSame('', $mailer->message['to']);
        }
    }
}

final class RecordingMailer implements Mailer
{
    /** @var array{to:string,subject:string,body:string,html:string} */
    public array $message = ['to' => '', 'subject' => '', 'body' => '', 'html' => ''];

    public function send(
        string $to,
        string $subject,
        string $body,
        ?string $name = null,
        ?string $htmlBody = null,
    ): bool {
        $this->message = [
            'to' => $to,
            'subject' => $subject,
            'body' => $body,
            'html' => $htmlBody ?? '',
        ];

        return true;
    }

    public function name(): string
    {
        return 'recording';
    }
}
