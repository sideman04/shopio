<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\SuperAdminService;
use Shopio\Validators\Validator;

final class SuperAdminController extends Controller
{
    public function __construct(private readonly SuperAdminService $superAdmin)
    {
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
