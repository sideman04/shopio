<?php

declare(strict_types=1);

namespace Shopio\Services\Mail;

final readonly class MailFailure
{
    public function __construct(
        public string $code,
        public bool $retryable,
        public string $details,
    ) {
    }
}
