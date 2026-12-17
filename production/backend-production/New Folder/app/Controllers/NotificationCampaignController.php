<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use DateTimeImmutable;
use DateTimeZone;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\NotificationCampaignService;
use Shopio\Validators\Validator;

final class NotificationCampaignController extends Controller
{
    public function __construct(private readonly NotificationCampaignService $campaigns)
    {
    }

    public function estimate(Request $request): Response
    {
        [$targetType, $userIds] = $this->audience($request->body());
        $count = $this->campaigns->estimate($targetType, $userIds);
        if ($targetType === 'selected' && $count !== count($userIds)) {
            throw new ValidationException(['user_ids' => ['One or more selected users are unavailable.']]);
        }
        return $this->success(
            ['estimatedRecipients' => $count],
            'Recipient estimate calculated successfully',
            200,
            [],
            $request,
        );
    }

    public function index(Request $request): Response
    {
        $page = $this->page($request);
        $perPage = $this->perPage($request, 20, 100);
        $total = $this->campaigns->count();
        return $this->success(
            $this->campaigns->list($page, $perPage),
            'Notification campaigns retrieved successfully',
            200,
            [
                'pagination' => [
                    'total' => $total,
                    'page' => $page,
                    'per_page' => $perPage,
                    'total_pages' => (int) ceil($total / $perPage),
                    'has_more' => $page * $perPage < $total,
                ],
            ],
            $request,
        );
    }

    public function create(Request $request): Response
    {
        $data = Validator::check($request->body(), [
            'title' => 'required|safe_text|string|min:2|max:180',
            'message' => 'required|safe_text|string|min:1|max:5000',
            'target_url' => 'nullable|string|max:2048',
            'target_type' => 'required|string|min:1|max:20',
            'scheduled_at' => 'nullable|string|max:40',
            'request_key' => 'required|string|min:16|max:100|regex:/^[A-Za-z0-9._:-]+$/D',
            'user_ids' => 'sometimes|array',
        ]);
        [$targetType, $userIds] = $this->audience($data);
        $title = trim((string) $data['title']);
        $message = trim((string) $data['message']);
        if ($title === '' || $message === '') {
            throw new ValidationException(['campaign' => ['A title and message are required.']]);
        }

        $estimated = $this->campaigns->estimate($targetType, $userIds);
        if ($targetType === 'selected' && $estimated !== count($userIds)) {
            throw new ValidationException(['user_ids' => ['One or more selected users are unavailable.']]);
        }

        $targetUrl = isset($data['target_url']) ? trim((string) $data['target_url']) : null;
        if ($targetUrl !== null && $targetUrl !== '' && (
            !str_starts_with($targetUrl, '/')
            || str_starts_with($targetUrl, '//')
            || str_contains($targetUrl, '\\')
            || preg_match('/[\x00-\x20\x7f]/', $targetUrl) === 1
        )) {
            throw new ValidationException(['target_url' => ['Use a relative URL within the Ragize application.']]);
        }
        if ($targetUrl === '') {
            $targetUrl = null;
        }

        $scheduledAt = $this->schedule($data['scheduled_at'] ?? null);
        $campaign = $this->campaigns->create(
            $this->auth($request)->id,
            $title,
            $message,
            $targetUrl,
            $targetType,
            $scheduledAt,
            $userIds,
            (string) $data['request_key'],
        );
        return $this->created($campaign, $scheduledAt === null
            ? 'Notification campaign published.'
            : 'Notification campaign scheduled.', [], $request);
    }

    public function detail(Request $request, array $params): Response
    {
        return $this->success(
            $this->campaigns->detail($this->intParam($params, 'id')),
            'Notification campaign retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function cancel(Request $request, array $params): Response
    {
        $cancelled = $this->campaigns->cancel($this->intParam($params, 'id'));
        return $this->success(
            ['cancelled' => $cancelled],
            $cancelled ? 'Scheduled campaign cancelled.' : 'Campaign is not cancellable.',
            200,
            [],
            $request,
        );
    }

    public function statistics(Request $request): Response
    {
        return $this->success(
            $this->campaigns->statistics(),
            'Notification campaign statistics retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function processingLogs(Request $request): Response
    {
        $page = $this->page($request);
        $perPage = $this->perPage($request, 50, 100);
        return $this->paginated(
            $this->campaigns->processingLogs($page, $perPage),
            $this->campaigns->processingLogCount(),
            $page,
            $perPage,
            'Notification processing logs retrieved successfully',
            $request,
        );
    }

    public function deliveryLogs(Request $request): Response
    {
        $campaignId = $request->query('campaign_id');
        if ($campaignId !== null && (!is_string($campaignId) || !ctype_digit($campaignId) || (int) $campaignId < 1)) {
            throw new ValidationException(['campaign_id' => ['Choose a valid campaign.']]);
        }
        $page = $this->page($request);
        $perPage = $this->perPage($request, 50, 100);
        return $this->success(
            $this->campaigns->deliveryLogs($campaignId === null ? null : (int) $campaignId, $page, $perPage),
            'Campaign delivery logs retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function categories(Request $request): Response
    {
        return $this->success(
            $this->campaigns->categories(),
            'Notification categories retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function updateCategory(Request $request, array $params): Response
    {
        $key = $params['key'] ?? '';
        $data = Validator::check($request->body(), [
            'enabled' => 'required|boolean',
            'retention_days' => 'required|integer|min:1|max:3650',
        ]);
        $categories = $this->campaigns->categories();
        $category = null;
        foreach ($categories as $item) {
            if ((string) $item['category_key'] === $key) {
                $category = $item;
                break;
            }
        }
        if ($category === null) {
            throw new ValidationException(['category' => ['Choose a valid notification category.']]);
        }
        if ((bool) $category['essential'] && !$data['enabled']) {
            throw new ValidationException(['enabled' => ['Essential notifications cannot be disabled.']]);
        }
        $this->campaigns->updateCategory($key, (bool) $data['enabled'], (int) $data['retention_days']);
        return $this->success(['updated' => true], 'Notification category updated.', 200, [], $request);
    }

    /**
     * @param array<string,mixed> $input
     * @return array{0:string,1:list<int>}
     */
    private function audience(array $input): array
    {
        $targetType = $input['target_type'] ?? null;
        if (!is_string($targetType) || !in_array($targetType, ['all','customers','sellers','admins','selected'], true)) {
            throw new ValidationException(['target_type' => ['Choose a supported audience.']]);
        }
        $userIds = [];
        if ($targetType === 'selected') {
            $rawIds = $input['user_ids'] ?? null;
            if (!is_array($rawIds) || $rawIds === [] || count($rawIds) > 1000) {
                throw new ValidationException(['user_ids' => ['Select between 1 and 1000 users.']]);
            }
            foreach ($rawIds as $value) {
                if ((!is_int($value) && (!is_string($value) || preg_match('/^[1-9][0-9]*$/D', $value) !== 1))
                    || filter_var($value, FILTER_VALIDATE_INT) === false
                    || (int) $value < 1) {
                    throw new ValidationException(['user_ids' => ['Every selected user must have a valid ID.']]);
                }
                $userIds[] = (int) $value;
            }
            $userIds = array_values(array_unique($userIds));
        }
        return [$targetType, $userIds];
    }

    private function schedule(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value)) {
            throw new ValidationException(['scheduled_at' => ['Provide a valid future date and time.']]);
        }
        try {
            $scheduled = new DateTimeImmutable($value, new DateTimeZone('UTC'));
        } catch (\Throwable) {
            throw new ValidationException(['scheduled_at' => ['Provide a valid future date and time.']]);
        }
        if ($scheduled <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
            throw new ValidationException(['scheduled_at' => ['The scheduled time must be in the future.']]);
        }
        return $scheduled->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
}
