<?php

declare(strict_types=1);

namespace Shopio\Services\Mail;

interface FailureAwareMailer extends Mailer
{
    public function lastFailure(): ?MailFailure;
}
