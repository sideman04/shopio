<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Repositories;

use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use Shopio\Repositories\WebhookEventRepository;

final class WebhookEventRepositoryTest extends TestCase
{
    public function testProcessingResultsMapToSupportedWebhookReceiptStatuses(): void
    {
        self::assertSame('processed', WebhookEventRepository::persistedStatus('processed'));
        self::assertSame('processed', WebhookEventRepository::persistedStatus('already_processed'));
        self::assertSame('processed', WebhookEventRepository::persistedStatus('pending_verification'));
        self::assertSame('ignored', WebhookEventRepository::persistedStatus('ignored'));
        self::assertSame('failed', WebhookEventRepository::persistedStatus('failed'));
    }

    public function testUnsupportedWebhookReceiptStatusIsRejected(): void
    {
        $this->expectException(InvalidArgumentException::class);
        WebhookEventRepository::persistedStatus('unknown');
    }
}
