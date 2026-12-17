<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\RewardsService;
use Shopio\Services\ReferralRewardsService;
use Shopio\Exceptions\ValidationException;

final class RewardsController extends Controller
{
    public function __construct(
        private readonly RewardsService $rewards,
        private readonly ReferralRewardsService $referralRewards,
    ) {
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

    public function referralOverview(Request $request): Response
    {
        return $this->success($this->referralRewards->customerOverview($this->auth($request)->id), 'Referral details retrieved.', 200, [], $request);
    }

    public function createConversion(Request $request): Response
    {
        $body = $request->body();
        $points = isset($body['points']) && is_numeric($body['points']) ? (float) $body['points'] : 0.0;
        $method = isset($body['payout_method']) ? trim((string) $body['payout_method']) : '';
        $details = isset($body['payout_details']) && is_array($body['payout_details']) ? $body['payout_details'] : [];
        if ($method === '' || $details === []) {
            throw new ValidationException(['payout_details' => ['A supported method and payout details are required.']]);
        }
        $result = $this->referralRewards->createConversion($this->auth($request)->id, $points, $method, $details);
        return $this->created($result, 'Points conversion requested.', [], $request);
    }

    public function conversions(Request $request): Response
    {
        return $this->success($this->referralRewards->customerConversions($this->auth($request)->id), 'Conversion history retrieved.', 200, [], $request);
    }

    public function adminSettings(Request $request): Response
    {
        return $this->success($this->referralRewards->adminSettings(), 'Rewards settings retrieved.', 200, [], $request);
    }

    public function updateAdminSettings(Request $request): Response
    {
        return $this->success(
            $this->referralRewards->updateSettings($request->body(), $this->auth($request), $request),
            'Rewards settings updated.', 200, [], $request,
        );
    }

    public function adminReferrals(Request $request): Response
    {
        $page = $this->page($request);
        $perPage = $this->perPage($request);
        $result = $this->referralRewards->adminReferrals(
            ['status' => $request->query('status'), 'search' => $request->query('search')],
            $page,
            $perPage,
        );
        return $this->paginated($result['rows'], $result['total'], $page, $perPage, 'Referrals retrieved.', $request);
    }

    public function adminReferral(Request $request, array $params): Response
    {
        return $this->success($this->referralRewards->referralDetail($this->intParam($params, 'id')), 'Referral details retrieved.', 200, [], $request);
    }

    public function reviewReferral(Request $request, array $params): Response
    {
        $body = $request->body();
        $decision = isset($body['decision']) ? (string) $body['decision'] : '';
        $note = isset($body['note']) ? trim((string) $body['note']) : '';
        return $this->success(
            $this->referralRewards->reviewReferral($this->intParam($params, 'id'), $decision, $note, $this->auth($request), $request),
            'Referral status updated.', 200, [], $request,
        );
    }

    public function adminConversions(Request $request): Response
    {
        $page = $this->page($request);
        $perPage = $this->perPage($request);
        $result = $this->referralRewards->adminConversions(
            ['status' => $request->query('status'), 'search' => $request->query('search')],
            $page,
            $perPage,
        );
        return $this->paginated($result['rows'], $result['total'], $page, $perPage, 'Conversion requests retrieved.', $request);
    }

    public function decideConversion(Request $request, array $params): Response
    {
        $body = $request->body();
        $decision = isset($body['decision']) ? (string) $body['decision'] : '';
        $note = isset($body['note']) ? trim((string) $body['note']) : '';
        return $this->success(
            $this->referralRewards->decideConversion($this->intParam($params, 'id'), $decision, $note, $this->auth($request), $request),
            'Conversion request updated.', 200, [], $request,
        );
    }

    public function adminStatistics(Request $request): Response
    {
        return $this->success($this->referralRewards->statistics(), 'Referral and rewards statistics retrieved.', 200, [], $request);
    }

    public function exportAdminReport(Request $request): Response
    {
        $type = (string) $request->query('type', '');
        return $this->file(
            $this->referralRewards->exportCsv($type),
            'text/csv; charset=utf-8',
            'ragize-' . $type . '-report.csv',
            false,
            ['Cache-Control' => 'no-store'],
        );
    }
}
