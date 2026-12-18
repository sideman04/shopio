<?php

declare(strict_types=1);

namespace Shopio\Http;

/**
 * HTTP response with the Shopio JSON envelope.
 *
 * Success: {"success":true,"message":"...","data":{...},"meta":{...}}
 * Error:   {"success":false,"message":"...","errors":{...},"request_id":"..."}
 */
final class Response
{
    /** @var array<string,string> */
    private array $headers = [];

    /** @var list<string> Raw Set-Cookie values (a header name can repeat). */
    private array $cookies = [];

    /**
     * @param array<string,string> $headers
     */
    public function __construct(
        private int $status,
        private string $body = '',
        array $headers = [],
    ) {
        foreach ($headers as $name => $value) {
            $this->headers[$name] = $value;
        }
    }

    /**
     * @param array<string,mixed> $headers
     */
    public static function json(array $payload, int $status = 200, array $headers = []): self
    {
        $payload = self::normalizeTimestamps($payload);
        $json = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($json === false) {
            $json = '{"success":false,"message":"Encoding error"}';
            $status = 500;
        }

        return new self($status, $json, array_merge(['Content-Type' => 'application/json; charset=utf-8'], $headers));
    }

    private static function normalizeTimestamps(mixed $value, ?string $key = null): mixed
    {
        if (is_array($value)) {
            foreach ($value as $childKey => $childValue) {
                $value[$childKey] = self::normalizeTimestamps($childValue, (string) $childKey);
            }

            return $value;
        }

        if (
            !is_string($value)
            || $key === null
            || !preg_match('/(?:At|_at|DateTime|_datetime|Time|_time)$/', $key)
            || !preg_match(
                '/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:?\d{2})?$/i',
                $value,
                $matches,
            )
        ) {
            return $value;
        }

        [$year, $month, $day] = array_map('intval', explode('-', $matches[1]));
        [$hour, $minute, $second] = array_map('intval', explode(':', $matches[2]));
        if (!checkdate($month, $day, $year) || $hour > 23 || $minute > 59 || $second > 59) {
            return $value;
        }

        $fraction = $matches[3] ?? '';
        $fraction = $fraction === '' ? '' : '.' . str_pad($fraction, 6, '0');
        $zone = $matches[4] ?? '';
        if ($zone !== '' && strtoupper($zone) !== 'Z' && preg_match('/^[+-]\d{4}$/', $zone)) {
            $zone = substr($zone, 0, 3) . ':' . substr($zone, 3, 2);
        }

        try {
            $date = new \DateTimeImmutable(
                $matches[1] . 'T' . $matches[2] . $fraction . ($zone === '' ? 'Z' : $zone),
                new \DateTimeZone('UTC'),
            );
        } catch (\Throwable) {
            return $value;
        }

        $utc = $date->setTimezone(new \DateTimeZone('UTC'));
        $formatted = $utc->format('Y-m-d\TH:i:s');
        if ($utc->format('u') !== '000000') {
            $formatted .= '.' . rtrim($utc->format('u'), '0');
        }

        return $formatted . 'Z';
    }

    /**
     * @param array<string,mixed> $meta
     */
    public static function success(
        mixed $data = null,
        string $message = 'Request completed successfully',
        int $status = 200,
        array $meta = [],
        ?string $requestId = null,
    ): self {
        $payload = [
            'success' => true,
            'message' => $message,
            'data' => $data,
            'meta' => (object) $meta,
        ];

        if ($requestId !== null) {
            $payload['request_id'] = $requestId;
        }

        return self::json($payload, $status);
    }

    /**
     * @param array<string,mixed> $errors
     */
    public static function error(
        string $message,
        array $errors = [],
        int $status = 400,
        ?string $requestId = null,
        array $extra = [],
    ): self {
        $payload = [
            'success' => false,
            'message' => $message,
            'errors' => (object) $errors,
            'request_id' => $requestId ?? '',
        ];

        foreach ($extra as $key => $value) {
            $payload[$key] = $value;
        }

        return self::json($payload, $status);
    }

    public static function noContent(): self
    {
        return new self(204);
    }

    public function withHeader(string $name, string $value): self
    {
        $this->headers[$name] = $value;

        return $this;
    }

    /**
     * Adds a `Set-Cookie` value. Repeated calls emit multiple headers, which an
     * associative header map cannot represent.
     */
    public function withCookie(string $setCookieValue): self
    {
        if ($setCookieValue !== '') {
            $this->cookies[] = $setCookieValue;
        }

        return $this;
    }

    /**
     * @return list<string>
     */
    public function cookies(): array
    {
        return $this->cookies;
    }

    /**
     * @param array<string,string> $headers
     */
    public function withHeaders(array $headers): self
    {
        foreach ($headers as $name => $value) {
            $this->headers[$name] = $value;
        }

        return $this;
    }

    public function status(): int
    {
        return $this->status;
    }

    public function body(): string
    {
        return $this->body;
    }

    /**
     * @return array<string,string>
     */
    public function headers(): array
    {
        return $this->headers;
    }

    public function send(): void
    {
        if (!headers_sent()) {
            http_response_code($this->status);
            foreach ($this->headers as $name => $value) {
                header($name . ': ' . $value, false);
            }
            foreach ($this->cookies as $cookie) {
                header('Set-Cookie: ' . $cookie, false);
            }
        }

        if ($this->status !== 204 && $this->body !== '') {
            echo $this->body;
        }
    }
}
