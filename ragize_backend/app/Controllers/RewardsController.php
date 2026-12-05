<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\RewardsService;
use Shopio\Exceptions\ValidationException;

final class RewardsController extends Controller
{
    public function __construct(private readonly RewardsService $rewards)
    {
    }

    public function wallet(Request $request): Response
    {
        return $this->success(
            $this->rewards->wallet($this->auth($request)->id),
            'Rewards wallet retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function quote(Request $request): Response
    {
        $total = $request->query('order_total');
        if (!is_numeric($total) || (float) $total < 0) {
            throw new ValidationException(['order_total' => ['Must be a valid order total.']]);
        }
        return $this->success(
            $this->rewards->quote($this->auth($request)->id, (float) $total),
            'Reward redemption quote generated.',
            200,
            [],
            $request,
        );
    }

    public function redeem(Request $request): Response
    {
        $body = $request->body();
        $orderId = isset($body['order_id']) ? (int) $body['order_id'] : 0;
        $points = isset($body['points']) && is_numeric($body['points']) ? (float) $body['points'] : 0.0;
        $orderTotal = isset($body['order_total']) && is_numeric($body['order_total']) ? (float) $body['order_total'] : 0.0;
        if ($orderId <= 0 || $orderTotal < 0 || $points < 0) {
            throw new ValidationException(['body' => ['A valid order, total and points value are required.']]);
        }

        $result = $this->rewards->reserveForOrder($this->auth($request)->id, $orderId, $points, $orderTotal);
        return $this->success($result, 'Reward redemption reserved.', 200, [], $request);
    }

    public function adjust(Request $request): Response
    {
        $body = $request->body();
        $userId = isset($body['user_id']) ? (int) $body['user_id'] : 0;
        $points = isset($body['points']) && is_numeric($body['points']) ? (float) $body['points'] : 0.0;
        $reason = isset($body['reason']) ? trim((string) $body['reason']) : '';
        if ($userId <= 0) throw new ValidationException(['user_id' => ['A valid customer is required.']]);

        $result = $this->rewards->adminAdjust($this->auth($request), $userId, $points, $reason);
        return $this->success($result, 'Reward balance adjusted.', 200, [], $request);
    }
}
