<?php

declare(strict_types=1);

namespace Shopio\Payments;

use Shopio\Config\Config;
use Shopio\Exceptions\PaymentException;
use Shopio\Exceptions\WebhookException;
use Shopio\Support\Money;

/**
 * HarakaPay mobile-money adapter.
 *
 * The published webhook payload is unsigned, so webhooks only trigger server-to-
 * server verification. They never directly complete a payment.
 */
final class HarakaPayGateway implements GatewayInterface
{
    public function name(): string
    {
        return 'harakapay';
    }

    public function createIntent(PaymentIntent $intent): PaymentResult
    {
        $apiKey = (string) (Config::get('HARAKAPAY_API_KEY', '') ?? '');
        if (!Config::bool('HARAKAPAY_ENABLED', false) || $apiKey === '') {
            throw new PaymentException('HarakaPay is not available.');
        }

        $phone = $this->normalizePhone($intent->metadata['phone'] ?? null);
        if ($phone === null) {
            throw new PaymentException('A valid Tanzanian mobile number is required.');
        }

        $amount = Money::format($intent->amount);
        if (bccomp($amount, '100', 2) < 0) {
            throw new PaymentException('The payment amount is below the provider minimum.');
        }
        if (!preg_match('/^\d+\.00$/', $amount)) {
            throw new PaymentException('HarakaPay requires a whole-TZS order amount.');
        }

        $baseUrl = rtrim((string) (Config::get('HARAKAPAY_BASE_URL', 'https://harakapay.net') ?? 'https://harakapay.net'), '/');
        if (!str_starts_with(strtolower($baseUrl), 'https://')) {
            throw new PaymentException('The payment provider configuration is invalid.');
        }

        $webhookUrl = trim((string) (Config::get('HARAKAPAY_WEBHOOK_URL', '') ?? ''));
        $body = [
            'phone' => $phone,
            'amount' => (int) $this->providerAmountMinorUnits($amount),
            'description' => 'Ragize Order ' . $intent->orderNumber,
        ];
        if ($webhookUrl !== '' && str_starts_with(strtolower($webhookUrl), 'https://')) {
            $body['webhook_url'] = $webhookUrl;
        }

        $response = $this->request('POST', $baseUrl . '/api/v1/collect', $body, $apiKey);
        if ($response['curlError'] !== null) {
            $code = $response['httpCode'] === 0 ? 'provider_timeout' : 'provider_connection_error';
            return new PaymentResult(
                status: 'pending',
                providerReference: null,
                paymentMethod: 'mobile_money',
                failureCode: $code,
                failureMessage: 'The provider could not be reached. The payment was not cancelled.',
                raw: ['provider' => 'harakapay', 'state' => 'unknown'],
            );
        }

        $decoded = $this->decodeResponse($response);
        if (!is_array($decoded) || ($decoded['success'] ?? false) !== true) {
            $message = is_array($decoded) ? (string) ($decoded['error'] ?? '') : '';
            return new PaymentResult(
                status: 'failed',
                providerReference: null,
                paymentMethod: 'mobile_money',
                failureCode: 'provider_rejected',
                failureMessage: $message !== '' ? $message : 'The provider rejected the payment request.',
                raw: ['provider' => 'harakapay'],
            );
        }

        $providerReference = isset($decoded['order_id']) ? (string) $decoded['order_id'] : '';
        if ($providerReference === '') {
            throw new PaymentException('The provider returned an invalid transaction reference.');
        }

        return new PaymentResult(
            status: 'pending',
            providerReference: $providerReference,
            paymentMethod: 'mobile_money',
            raw: [
                'provider' => 'harakapay',
                'amount' => $decoded['amount'] ?? null,
                'net_amount' => $decoded['net_amount'] ?? null,
                'fee' => $decoded['fee'] ?? null,
            ],
        );
    }

    public function capture(string $providerReference, string $amount, string $currency): PaymentResult
    {
        if ($providerReference === '') {
            return new PaymentResult(status: 'failed', providerReference: null, failureCode: 'invalid_reference', failureMessage: 'Missing provider reference.');
        }

        $apiKey = (string) (Config::get('HARAKAPAY_API_KEY', '') ?? '');
        if (!Config::bool('HARAKAPAY_ENABLED', false) || $apiKey === '') {
            return new PaymentResult(status: 'failed', providerReference: $providerReference, failureCode: 'provider_disabled', failureMessage: 'The payment provider is unavailable.');
        }

        $baseUrl = rtrim((string) (Config::get('HARAKAPAY_BASE_URL', 'https://harakapay.net') ?? 'https://harakapay.net'), '/');
        if (!str_starts_with(strtolower($baseUrl), 'https://')) {
            return new PaymentResult(status: 'failed', providerReference: $providerReference, failureCode: 'provider_configuration', failureMessage: 'The provider configuration is invalid.');
        }

        $response = $this->request('GET', $baseUrl . '/api/v1/status/' . rawurlencode($providerReference), null, $apiKey);
        if ($response['curlError'] !== null) {
            return new PaymentResult(status: 'pending', providerReference: $providerReference, paymentMethod: 'mobile_money', failureCode: 'provider_timeout', failureMessage: 'Provider verification is temporarily unavailable.', raw: ['provider' => 'harakapay']);
        }

        $decoded = $this->decodeResponse($response);
        if (!is_array($decoded) || ($decoded['success'] ?? false) !== true || !is_array($decoded['payment'] ?? null)) {
            return new PaymentResult(status: 'pending', providerReference: $providerReference, paymentMethod: 'mobile_money', failureCode: 'invalid_status_response', failureMessage: 'Provider verification is temporarily unavailable.', raw: ['provider' => 'harakapay']);
        }

        $payment = $decoded['payment'];
        $status = strtolower((string) ($payment['status'] ?? ''));
        $providerAmount = isset($payment['amount']) ? Money::format((string) $payment['amount']) : null;
        if ($providerAmount !== null && Money::compare($providerAmount, $amount) !== 0) {
            return new PaymentResult(status: 'failed', providerReference: $providerReference, paymentMethod: 'mobile_money', failureCode: 'amount_mismatch', failureMessage: 'The provider amount does not match the order.', raw: ['provider' => 'harakapay', 'provider_amount' => $providerAmount]);
        }

        $providerOrderId = isset($payment['order_id']) ? (string) $payment['order_id'] : '';
        if ($providerOrderId !== '' && hash_equals($providerReference, $providerOrderId) === false) {
            return new PaymentResult(status: 'failed', providerReference: $providerReference, paymentMethod: 'mobile_money', failureCode: 'reference_mismatch', failureMessage: 'The provider transaction reference does not match.', raw: ['provider' => 'harakapay']);
        }

        $raw = ['provider' => 'harakapay', 'status' => $status, 'amount' => $providerAmount];
        return match ($status) {
            'completed', 'successful', 'success', 'paid' => new PaymentResult(status: 'succeeded', providerReference: $providerReference, paymentMethod: 'mobile_money', raw: $raw),
            'failed', 'declined', 'cancelled', 'canceled', 'expired' => new PaymentResult(status: 'failed', providerReference: $providerReference, paymentMethod: 'mobile_money', failureCode: $status, failureMessage: 'The provider transaction did not complete.', raw: $raw),
            default => new PaymentResult(status: 'pending', providerReference: $providerReference, paymentMethod: 'mobile_money', raw: $raw),
        };
    }

    public function refund(string $providerReference, string $amount, string $currency, ?string $reason = null): \Shopio\Payments\RefundResult
    {
        throw new PaymentException('HarakaPay refunds are not enabled in this integration.');
    }

    public function parseWebhook(string $rawBody, array $headers): WebhookEvent
    {
        $payload = json_decode($rawBody, true);
        if (!is_array($payload)) {
            throw new WebhookException('The webhook could not be verified.', ['reason' => 'invalid_json']);
        }

        $providerReference = isset($payload['order_id']) ? trim((string) $payload['order_id']) : '';
        $status = strtolower((string) ($payload['status'] ?? ''));
        if ($providerReference === '' || $status === '') {
            throw new WebhookException('The webhook could not be verified.', ['reason' => 'missing_fields']);
        }

        $eventId = 'haraka:' . hash('sha256', $rawBody);
        $type = match ($status) {
            'completed', 'successful', 'success', 'paid' => 'payment.succeeded',
            'failed', 'declined', 'cancelled', 'canceled', 'expired' => 'payment.failed',
            default => 'payment.pending',
        };

        return new WebhookEvent(
            provider: 'harakapay',
            eventId: $eventId,
            type: $type,
            payload: $payload,
            providerReference: $providerReference,
            amount: isset($payload['amount']) ? (string) $payload['amount'] : null,
        );
    }

    /** @return array<string,mixed>|null */
    public function balance(): ?array
    {
        $apiKey = (string) (Config::get('HARAKAPAY_API_KEY', '') ?? '');
        if (!Config::bool('HARAKAPAY_ENABLED', false) || $apiKey === '') {
            return null;
        }

        $baseUrl = rtrim((string) (Config::get('HARAKAPAY_BASE_URL', 'https://harakapay.net') ?? 'https://harakapay.net'), '/');
        $response = $this->request('GET', $baseUrl . '/api/v1/balance', null, $apiKey);
        if ($response['curlError'] !== null) {
            throw new PaymentException('The provider balance is temporarily unavailable.');
        }

        $decoded = $this->decodeResponse($response);
        if (!is_array($decoded) || ($decoded['success'] ?? false) !== true) {
            throw new PaymentException('The provider balance is temporarily unavailable.');
        }

        return $decoded;
    }

    private function normalizePhone(mixed $value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $phone = preg_replace('/[^0-9]/', '', trim($value));
        if ($phone === null) {
            return null;
        }
        if (preg_match('/^0[67][0-9]{8}$/', $phone) === 1) {
            return $phone;
        }
        if (preg_match('/^255[67][0-9]{8}$/', $phone) === 1) {
            return '0' . substr($phone, 3);
        }
        return null;
    }

    private function providerAmountMinorUnits(string $amount): string
    {
        return (string) (int) substr($amount, 0, strpos($amount, '.') ?: strlen($amount));
    }

    /** @return array{httpCode:int,curlError:?string,body:string} */
    private function request(string $method, string $url, ?array $body, string $apiKey): array
    {
        $curl = curl_init();
        curl_setopt_array($curl, [
            CURLOPT_URL => $url,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => Config::int('HARAKAPAY_CONNECT_TIMEOUT', 5),
            CURLOPT_TIMEOUT => Config::int('HARAKAPAY_REQUEST_TIMEOUT', 20),
            CURLOPT_HTTPHEADER => [
                'Accept: application/json',
                'X-API-Key: ' . $apiKey,
                'Content-Type: application/json',
            ],
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CUSTOMREQUEST => $method,
        ]);
        if ($method === 'POST' && $body !== null) {
            curl_setopt($curl, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_SLASHES));
        }

        $result = curl_exec($curl);
        $httpCode = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
        $curlError = curl_errno($curl) !== 0 ? 'curl_error_' . curl_errno($curl) : null;
        curl_close($curl);

        return ['httpCode' => $httpCode, 'curlError' => $curlError, 'body' => is_string($result) ? $result : ''];
    }

    /** @return array<string,mixed>|null */
    private function decodeResponse(array $response): ?array
    {
        if ($response['httpCode'] < 200 || $response['httpCode'] >= 300) {
            return null;
        }
        $decoded = json_decode($response['body'], true);
        return is_array($decoded) ? $decoded : null;
    }
}
