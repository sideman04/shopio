<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Config\Config;
use Shopio\Repositories\SessionRepository;
use Shopio\Support\Str;

/**
 * Server-managed authentication sessions.
 *
 * The client receives an opaque random token. Only its SHA-256 hash is stored, so
 * a database leak cannot be replayed. Expiry is sliding, capped by an absolute
 * lifetime so a stolen token cannot live forever.
 */
final class SessionService
{
    public function __construct(
        private readonly SessionRepository $sessions,
    ) {
    }

    /**
     * @return array{token:string,csrf_token:string,session_id:int,expires_at:string}
     */
    public function start(int $userId, ?string $ipAddress, ?string $userAgent, bool $remember = false): array
    {
        $token = Str::randomToken(32);
        $csrfToken = Str::randomToken(24);
        $ttl = max(300, Config::int('SESSION_TTL', 1209600));
        $absoluteTtl = max($ttl, Config::int('SESSION_ABSOLUTE_TTL', 1209600));

        $sessionId = $this->sessions->create(
            $userId,
            Str::hashToken($token),
            Str::hashToken($csrfToken),
            $ipAddress,
            $userAgent,
            gmdate('Y-m-d H:i:s', time() + $ttl),
            gmdate('Y-m-d H:i:s', time() + $absoluteTtl),
        );

        $result = [
            'token' => $token,
            'csrf_token' => $csrfToken,
            'session_id' => $sessionId,
            'expires_at' => gmdate('Y-m-d H:i:s', time() + $ttl),
            'remember' => $remember,
        ];

        if ($remember) {
            $rememberToken = Str::randomToken(32);
            $rememberFamily = Str::randomToken(32);
            $rememberExpiresAt = gmdate('Y-m-d H:i:s', time() + 1209600);
            $this->sessions->enableRemember(
                $sessionId,
                Str::hashToken($rememberToken),
                Str::hashToken($rememberFamily),
                $rememberExpiresAt,
            );
            $result['remember_token'] = $rememberToken;
            $result['remember_expires_at'] = $rememberExpiresAt;
        }

        return $result;
    }

    /**
     * @return array<string,mixed>|null
     */
    public function resolve(string $token): ?array
    {
        if ($token === '') {
            return null;
        }

        return $this->sessions->findActiveByTokenHash(Str::hashToken($token));
    }

    /**
     * Resolves a Remember Me token and rotates it plus the associated session.
     * The previous token is retained for one rotation window so replay is detected.
     *
     * @return array<string,mixed>|null
     */
    public function resolveRemember(string $token): ?array
    {
        if ($token === '') {
            return null;
        }

        $hash = Str::hashToken($token);
        $active = $this->sessions->findRememberActiveByHash($hash);
        if ($active !== null) {
            $newRememberToken = Str::randomToken(32);
            $newSessionToken = Str::randomToken(32);
            $newCsrfToken = Str::randomToken(24);
            $rememberExpiresAt = gmdate('Y-m-d H:i:s', time() + 1209600);
            $sessionExpiresAt = gmdate(
                'Y-m-d H:i:s',
                time() + max(300, Config::int('SESSION_TTL', 1209600)),
            );

            if (!$this->sessions->rotateRemember(
                (int) $active['id'],
                $hash,
                Str::hashToken($newRememberToken),
                Str::hashToken($newSessionToken),
                Str::hashToken($newCsrfToken),
                $rememberExpiresAt,
                $sessionExpiresAt,
            )) {
                return null;
            }

            return [
                'session' => $active,
                'remember_token' => $newRememberToken,
                'remember_expires_at' => $rememberExpiresAt,
                'session_token' => $newSessionToken,
                'csrf_token' => $newCsrfToken,
                'expires_at' => $sessionExpiresAt,
            ];
        }

        $reused = $this->sessions->findRememberReusedByHash($hash);
        if ($reused !== null) {
            $this->sessions->revokeRememberByHash($hash, 'remember_token_reuse');
            return ['reused' => true, 'user_id' => (int) $reused['user_id']];
        }

        return null;
    }

    /**
     * Sliding expiry extension, never beyond the absolute cap.
     */
    public function touch(int $sessionId): void
    {
        $ttl = max(300, Config::int('SESSION_TTL', 1209600));
        $this->sessions->touch($sessionId, gmdate('Y-m-d H:i:s', time() + $ttl));
    }

    public function revoke(int $sessionId, string $reason): void
    {
        $this->sessions->revokeById($sessionId, $reason);
    }

    public function revokeRememberByHash(string $rememberHash, string $reason): bool
    {
        return $this->sessions->revokeRememberByHash($rememberHash, $reason);
    }

    /**
     * Revokes a specific session owned by the user (returns false if it is not
     * theirs or is already revoked).
     */
    public function revokeOwned(int $userId, int $sessionId, string $reason): bool
    {
        return $this->sessions->revokeOwned($userId, $sessionId, $reason);
    }

    /**
     * Used after password reset, suspension and other security events.
     */
    public function revokeAll(int $userId, string $reason, ?int $exceptSessionId = null): int
    {
        return $this->sessions->revokeAllForUser($userId, $reason, $exceptSessionId);
    }

    /**
     * @return list<array<string,mixed>>
     */
    public function activeSessions(int $userId): array
    {
        return $this->sessions->listForUser($userId);
    }
}
