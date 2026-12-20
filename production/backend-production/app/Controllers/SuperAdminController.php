<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Config\Config;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Http\Router;
use Shopio\Services\SecurityMonitoringService;
use Shopio\Services\SuperAdminService;
use Shopio\Validators\Validator;

final class SuperAdminController extends Controller
{
    public function __construct(
        private readonly SuperAdminService $superAdmin,
        private readonly SecurityMonitoringService $securityMonitoring,
        private readonly Router $router,
    ) {
    }

    public function securityOverview(Request $request): Response
    {
        return $this->success(
            $this->securityMonitoring->overview(),
            'Security monitoring overview retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function securityEvents(Request $request): Response
    {
        $result = $this->securityMonitoring->events(
            $this->filters($request, ['category', 'severity', 'action', 'rule_code', 'ip', 'q', 'date_from', 'date_to']),
            $this->page($request),
            $this->perPage($request),
        );

        return $this->paginated(
            $result['items'],
            $result['total'],
            $this->page($request),
            $this->perPage($request),
            'Security events retrieved successfully',
            $request,
        );
    }

    public function securityEvent(Request $request, array $params): Response
    {
        return $this->success(
            $this->securityMonitoring->investigateEvent($this->intParam($params, 'id')),
            'Security event investigation retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function securityIpRules(Request $request): Response
    {
        return $this->success($this->securityMonitoring->ipRules(), 'IP protection rules retrieved successfully', 200, [], $request);
    }

    public function createSecurityIpRule(Request $request): Response
    {
        $data = Validator::check($request->body(), [
            'ip' => 'required|string|max:45',
            'type' => 'required|string|max:20',
            'reason' => 'required|string|min:3|max:500',
            'duration_minutes' => 'nullable|integer|min:1|max:525600',
        ]);
        $result = $this->securityMonitoring->createIpRule(
            $this->auth($request),
            $request,
            (string) $data['ip'],
            (string) $data['type'],
            (string) $data['reason'],
            isset($data['duration_minutes']) ? (int) $data['duration_minutes'] : null,
        );

        return $this->created($result, 'IP protection rule created successfully', [], $request);
    }

    public function deleteSecurityIpRule(Request $request, array $params): Response
    {
        $this->securityMonitoring->deleteIpRule($this->auth($request), $request, $this->intParam($params, 'id'));

        return $this->success(null, 'IP protection rule removed successfully', 200, [], $request);
    }

    public function securityCoverage(Request $request): Response
    {
        $prefix = '/' . trim(Config::get('API_PREFIX', '/api/v1') ?? '/api/v1', '/');
        $result = $this->securityMonitoring->coverage($this->router->definitions(), $prefix);

        return $this->success($result['items'], 'API route coverage retrieved successfully', 200, [
            'total' => $result['total'],
        ], $request);
    }

    public function securitySettings(Request $request): Response
    {
        return $this->success($this->securityMonitoring->settings(), 'Security settings retrieved successfully', 200, [], $request);
    }

    public function updateSecuritySettings(Request $request): Response
    {
        $data = Validator::check($request->body(), [
            'monitoring_enabled' => 'sometimes|boolean',
            'automatic_blocking_enabled' => 'sometimes|boolean',
            'automatic_block_threshold' => 'sometimes|integer|min:3|max:100',
            'automatic_block_window_minutes' => 'sometimes|integer|min:1|max:1440',
            'automatic_block_duration_minutes' => 'sometimes|integer|min:1|max:43200',
            'automatic_block_confidence_threshold' => 'sometimes|integer|min:50|max:100',
            'event_retention_days' => 'sometimes|integer|min:7|max:3650',
        ]);
        $settings = $this->securityMonitoring->updateSettings($this->auth($request), $request, $data);

        return $this->success($settings, 'Security settings updated successfully', 200, [], $request);
    }

    public function overview(Request $request): Response
    {
        return $this->success(
            $this->superAdmin->overview(),
            'Super Admin overview retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function logs(Request $request): Response
    {
        $result = $this->superAdmin->logs(
            $this->filters($request, ['category', 'severity', 'actor_user_id', 'date_from', 'date_to', 'q']),
            $this->page($request),
            $this->perPage($request),
        );
        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'System events retrieved successfully', $request);
    }

    public function security(Request $request): Response
    {
        $result = $this->superAdmin->security(
            $this->filters($request, ['date_from', 'date_to', 'q']),
            $this->page($request),
            $this->perPage($request),
        );
        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Security events retrieved successfully', $request);
    }

    public function database(Request $request): Response
    {
        return $this->success($this->superAdmin->database(), 'Database monitoring retrieved successfully', 200, [], $request);
    }

    public function databaseBackup(Request $request): Response
    {
        $backup = $this->superAdmin->createDatabaseBackup($this->auth($request), $request);

        return $this->file(
            $backup['content'],
            'application/sql; charset=utf-8',
            $backup['filename'],
            false,
            ['Cache-Control' => 'private, no-store', 'Pragma' => 'no-cache'],
        );
    }

    public function audit(Request $request): Response
    {
        $result = $this->superAdmin->audit(
            $this->filters($request, ['action', 'entity_type', 'actor_user_id', 'date_from', 'date_to', 'q']),
            $this->page($request),
            $this->perPage($request),
        );
        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Audit events retrieved successfully', $request);
    }

    public function administrators(Request $request): Response
    {
        $result = $this->superAdmin->administrators(
            $this->filters($request, ['role', 'status', 'q']),
            $this->page($request),
            $this->perPage($request),
        );
        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Administrators retrieved successfully', $request);
    }

    public function updateAdministratorRoles(Request $request, array $params): Response
    {
        $data = Validator::check($request->body(), [
            'roles' => 'required|array',
        ]);
        $roles = array_values(array_map('strval', (array) $data['roles']));
        $result = $this->superAdmin->updateAdministratorRoles(
            $this->auth($request),
            $this->intParam($params, 'id'),
            $roles,
            $request,
        );
        return $this->success($result, 'Administrator roles updated successfully', 200, [], $request);
    }

    /**
     * @param list<string> $allowed
     * @return array<string,mixed>
     */
    private function filters(Request $request, array $allowed): array
    {
        $filters = [];
        foreach ($allowed as $key) {
            $value = $request->query($key);
            if ($value !== null && $value !== '') {
                $filters[$key] = $value;
            }
        }

        return $filters;
    }
}
