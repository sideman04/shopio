<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Repositories\CookieConsentRepository;
use Shopio\Services\BehaviorTrackingService;
use Shopio\Services\ProductDiscoveryService;

final class ProductDiscoveryController extends Controller
{
    private const ANONYMOUS_COOKIE = 'shopio_consent_id';

    public function __construct(
        private readonly BehaviorTrackingService $behavior,
        private readonly ProductDiscoveryService $discovery,
        private readonly CookieConsentRepository $consents,
    ) {
    }

    public function track(Request $request): Response
    {
        $auth = $request->attribute('auth');
        $principal = $auth instanceof AuthenticatedUser ? $auth : null;
        $anonymousToken = $principal === null ? $request->cookie(self::ANONYMOUS_COOKIE) : null;
        $consent = $this->consents->effectiveConsent($principal?->id, $anonymousToken);

        if ($consent === null) {
            return $this->success(['accepted' => 0], 'Optional behavior tracking is not enabled.', 200, [], $request);
        }

        $body = $request->body();
        $events = $body['events'] ?? null;
        if (!is_array($events) && is_array($body)) {
            $events = [$body];
        }
        if (!is_array($events) || $events === []) {
            throw new ValidationException(['events' => ['At least one behavioral event is required.']]);
        }

        $accepted = $this->behavior->record(
            $events,
            $principal,
            $anonymousToken,
            $consent['analytics'],
            $consent['personalization'],
        );

        return $this->success(['accepted' => $accepted], 'Behavior events recorded.', 200, [], $request);
    }

    public function recommended(Request $request): Response
    {
        $context = $this->discoveryContext($request);
        $result = $this->discovery->recommended(
            $this->page($request),
            $this->perPage($request, 12, 60),
            $context['auth'],
            $context['anonymous'],
            $context['personalization'],
        );

        return $this->paginated($result['items'], $result['total'], $result['page'], $result['per_page'], 'Recommendations retrieved successfully', $request);
    }

    public function trending(Request $request): Response
    {
        $result = $this->discovery->trending($this->page($request), $this->perPage($request, 12, 60));
        return $this->paginated($result['items'], $result['total'], $result['page'], $result['per_page'], 'Trending products retrieved successfully', $request);
    }

    public function newArrivals(Request $request): Response
    {
        $result = $this->discovery->newArrivals($this->page($request), $this->perPage($request, 12, 60));
        return $this->paginated($result['items'], $result['total'], $result['page'], $result['per_page'], 'New arrivals retrieved successfully', $request);
    }

    public function bestSellers(Request $request): Response
    {
        $result = $this->discovery->bestSellers($this->page($request), $this->perPage($request, 12, 60));
        return $this->paginated($result['items'], $result['total'], $result['page'], $result['per_page'], 'Best sellers retrieved successfully', $request);
    }

    public function frequentlyBoughtTogether(Request $request, array $params): Response
    {
        $items = $this->discovery->frequentlyBoughtTogether(
            $this->intParam($params, 'id'),
            $this->perPage($request, 8, 30),
        );
        return $this->success($items, 'Frequently bought together products retrieved successfully', 200, [], $request);
    }

    public function recentlyViewed(Request $request): Response
    {
        $context = $this->discoveryContext($request);
        $items = $context['personalization']
            ? $this->discovery->recentlyViewed($context['auth'], $context['anonymous'], $this->perPage($request, 12, 60))
            : [];

        return $this->success($items, 'Recently viewed products retrieved successfully', 200, [], $request);
    }

    public function similar(Request $request, array $params): Response
    {
        $items = $this->discovery->similar($this->intParam($params, 'id'), $this->perPage($request, 8, 30));
        return $this->success($items, 'Similar products retrieved successfully', 200, [], $request);
    }

    public function preferences(Request $request): Response
    {
        $auth = $this->auth($request);
        $items = $this->behavior->preferences($auth, null);
        return $this->success($items, 'Shopping interests retrieved successfully', 200, [], $request);
    }

    public function recommendations(Request $request): Response
    {
        $auth = $this->auth($request);
        $result = $this->discovery->recommended($this->page($request), $this->perPage($request, 12, 60), $auth, null, true);
        return $this->paginated($result['items'], $result['total'], $result['page'], $result['per_page'], 'Customer recommendations retrieved successfully', $request);
    }

    public function clearPreferences(Request $request): Response
    {
        $auth = $this->auth($request);
        $this->behavior->clearPersonalization($auth, null);
        return $this->success(null, 'Personalization history cleared.', 200, [], $request);
    }

    /** @return array{auth:?AuthenticatedUser,anonymous:?string,personalization:bool} */
    private function discoveryContext(Request $request): array
    {
        $auth = $request->attribute('auth');
        $principal = $auth instanceof AuthenticatedUser ? $auth : null;
        $anonymous = $principal === null ? $request->cookie(self::ANONYMOUS_COOKIE) : null;
        $consent = $this->consents->effectiveConsent($principal?->id, $anonymous);

        return [
            'auth' => $principal,
            'anonymous' => $anonymous,
            'personalization' => $consent !== null && $consent['personalization'],
        ];
    }
}
