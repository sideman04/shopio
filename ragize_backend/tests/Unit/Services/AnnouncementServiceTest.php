<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use Shopio\Config\Config;
use Shopio\Database\Database;
use Shopio\Exceptions\ValidationException;
use Shopio\Repositories\AuditRepository;
use Shopio\Services\AnnouncementService;
use Shopio\Services\AuditService;
use Shopio\Services\Mail\Mailer;
use Shopio\Services\Mail\MailService;

final class AnnouncementServiceTest extends TestCase
{
    protected function setUp(): void
    {
        Config::reset();
        Config::set('FRONTEND_URL', 'https://ragize.example');
    }

    protected function tearDown(): void
    {
        Config::reset();
    }

    public function test_preview_renders_escaped_announcement_with_plain_text_alternative(): void
    {
        $service = $this->service();
        $preview = $service->preview(
            'New marketplace update',
            "A message <script>alert(1)</script>\nSecond line.",
            'Learn more',
            'https://ragize.example/updates',
            true,
        );

        self::assertStringContainsString('&lt;script&gt;alert(1)&lt;/script&gt;', $preview['html']);
        self::assertStringContainsString('https://ragize.example/logo.png', $preview['html']);
        self::assertStringContainsString('https://ragize.example/updates', $preview['html']);
        self::assertStringContainsString('preview-token', $preview['html']);
        self::assertStringContainsString("A message <script>alert(1)</script>\nSecond line.", $preview['text']);
    }

    public function test_preview_rejects_non_https_cta_urls(): void
    {
        $this->expectException(ValidationException::class);

        $this->service()->preview('Heading', 'Message', 'Open', 'javascript:alert(1)', false);
    }

    public function test_preview_requires_both_cta_fields_or_neither(): void
    {
        $this->expectException(ValidationException::class);

        $this->service()->preview('Heading', 'Message', 'Open', null, false);
    }

    private function service(): AnnouncementService
    {
        $db = new Database();
        $mail = new MailService(new AnnouncementRecordingMailer());

        return new AnnouncementService($db, $mail, new AuditService(new AuditRepository($db)));
    }
}

final class AnnouncementRecordingMailer implements Mailer
{
    public function send(
        string $to,
        string $subject,
        string $body,
        ?string $name = null,
        ?string $htmlBody = null,
    ): bool {
        return true;
    }

    public function name(): string
    {
        return 'recording';
    }
}
