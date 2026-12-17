<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Http\Request;
use Shopio\Support\Str;

final class NewsletterService
{
    public function __construct(
        private readonly Database $db,
        private readonly AuditService $audit,
        private readonly NewsletterCampaignService $campaigns,
    ) {}

    /**
     * @return array{email:string,subscribed:bool}
     */
    public function subscribe(?AuthenticatedUser $auth, string $email, Request $request): array
    {
        $normalised = Str::normaliseEmail($email);
        $emailHash = hash('sha256', $normalised);

        $row = $this->db->selectOne(
            'SELECT id FROM newsletter_subscribers WHERE email_hash = :hash LIMIT 1',
            ['hash' => $emailHash],
        );
        $subscriberId = $row === null ? null : (int) $row['id'];

        if ($row !== null) {
            $this->db->execute(
                "UPDATE newsletter_subscribers
                 SET status = 'subscribed', consent_text = 'User subscribed to RAGIZE marketing updates.',
                     consented_at = UTC_TIMESTAMP(), unsubscribed_at = NULL,
                     user_id = COALESCE(user_id, :user_id)
                 WHERE id = :id",
                ['user_id' => $auth?->id, 'id' => (int) $row['id']],
            );
        } else {
            $unsubscribeToken = Str::randomToken();
            $this->db->execute(
                "INSERT INTO newsletter_subscribers
                    (email, email_hash, user_id, status, consent_text, consented_at, unsubscribe_token_hash)
                 VALUES
                    (:email, :email_hash, :user_id, 'subscribed',
                     'User subscribed to RAGIZE marketing updates.', UTC_TIMESTAMP(), :token_hash)",
                [
                    'email' => $normalised,
                    'email_hash' => $emailHash,
                    'user_id' => $auth?->id,
                    'token_hash' => hash('sha256', $unsubscribeToken),
                ],
            );
            $subscriberId = $this->db->lastInsertId();
        }

        $this->audit->record(
            $auth,
            'newsletter.subscribed',
            'subscriber',
            $subscriberId,
            $request,
        );

        return [
            'email' => $normalised,
            'subscribed' => true,
        ];
    }

    /**
     * @param array<string,mixed> $data
     */
    public function unsubscribe(array $data, Request $request): bool
    {
        $token = isset($data['token']) ? (string) $data['token'] : null;
        if ($token === null || $token === '') {
            return false;
        }

        return $this->campaigns->unsubscribe($token, $request);
    }
}
