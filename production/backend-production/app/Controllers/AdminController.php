<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Exceptions\ValidationException;
use Shopio\Policies\AdminPolicy;
use Shopio\Repositories\SellerDocumentRepository;
use Shopio\Services\AdminService;
use Shopio\Services\AnnouncementService;
use Shopio\Services\NewsletterCampaignService;
use Shopio\Services\OrderService;
use Shopio\Services\PayoutService;
use Shopio\Services\RefundService;
use Shopio\Services\ReviewService;
use Shopio\Services\SupportService;
use Shopio\Services\UploadService;
use Shopio\Support\Presenter;
use Shopio\Validators\AdminValidator;
use Shopio\Validators\Validator;

/**
 * Administrator surfaces. The whole controller is gated behind the admin role at
 * the routing layer; individual operations additionally record an audit trail in
 * {@see AdminService}.
 */
final class AdminController extends Controller
{
    public function __construct(
        private readonly AdminService $admin,
        private readonly OrderService $orders,
        private readonly RefundService $refunds,
        private readonly PayoutService $payouts,
        private readonly SupportService $support,
        private readonly ReviewService $reviews,
        private readonly SellerDocumentRepository $sellerDocuments,
        private readonly UploadService $uploads,
        private readonly NewsletterCampaignService $newsletterCampaigns,
        private readonly AnnouncementService $announcements,
    ) {
    }

    public function overview(Request $request): Response
    {
        return $this->success($this->admin->overview(), 'Overview retrieved successfully', 200, [], $request);
    }

    public function analytics(Request $request): Response
    {
        $days = (int) $request->query('days', 30);

        return $this->success($this->admin->analytics($days), 'Analytics retrieved successfully', 200, [], $request);
    }

    public function newsletter(Request $request): Response
    {
        return $this->success(
            $this->newsletterCampaigns->dashboard(),
            'Newsletter campaign data retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function createNewsletterCampaign(Request $request): Response
    {
        $data = Validator::check($request->body(), [
            'subject' => 'required|string|min:2|max:180',
            'message' => 'required|string|min:1|max:10000',
        ]);
        $subject = trim((string) $data['subject']);
        $message = trim((string) $data['message']);
        if ($subject === '' || $message === '') {
            throw new ValidationException([
                'campaign' => ['A subject and message are required.'],
            ]);
        }
        if (preg_match('/[\r\n\x00-\x1F\x7F]/', $subject) === 1) {
            throw new ValidationException([
                'subject' => ['The subject cannot contain line breaks or control characters.'],
            ]);
        }
        $campaign = $this->newsletterCampaigns->create(
            $this->admin($request),
            $subject,
            $message,
            $request,
        );

        return $this->created($campaign, 'Newsletter campaign queued for opted-in subscribers.', [], $request);
    }

    public function announcements(Request $request): Response
    {
        return $this->success(
            $this->announcements->dashboard(),
            'Announcement data retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function announcement(Request $request, array $params): Response
    {
        return $this->success(
            $this->announcements->detail($this->intParam($params, 'id')),
            'Announcement details retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function previewAnnouncement(Request $request): Response
    {
        $data = Validator::check($request->body(), [
            'heading' => 'required|string|min:2|max:180',
            'message' => 'required|string|min:1|max:10000',
            'cta_text' => 'nullable|string|max:80',
            'cta_url' => 'nullable|string|max:2048',
            'include_unsubscribe' => 'boolean',
        ]);
        $preview = $this->announcements->preview(
            trim((string) $data['heading']),
            trim((string) $data['message']),
            isset($data['cta_text']) ? trim((string) $data['cta_text']) : null,
            isset($data['cta_url']) ? trim((string) $data['cta_url']) : null,
            (bool) ($data['include_unsubscribe'] ?? false),
        );

        return $this->success($preview, 'Announcement preview rendered successfully', 200, [], $request);
    }

    public function createAnnouncement(Request $request): Response
    {
        $data = Validator::check($request->body(), [
            'subject' => 'required|string|min:2|max:180',
            'heading' => 'required|string|min:2|max:180',
            'message' => 'required|string|min:1|max:10000',
            'cta_text' => 'nullable|string|max:80',
            'cta_url' => 'nullable|string|max:2048',
            'audience_type' => 'required|string|min:1|max:20',
        ]);
        $subject = trim((string) $data['subject']);
        $heading = trim((string) $data['heading']);
        $message = trim((string) $data['message']);
        if ($subject === '' || $heading === '' || $message === '') {
            throw new ValidationException([
                'announcement' => ['A subject, heading, and message are required.'],
            ]);
        }

        $requestKey = trim((string) $request->header('idempotency-key', ''));
        if (preg_match('/^[A-Za-z0-9._:-]{16,100}$/', $requestKey) !== 1) {
            throw new ValidationException([
                'idempotency_key' => ['A valid Idempotency-Key header is required.'],
            ]);
        }

        $announcement = $this->announcements->create(
            $this->admin($request),
            [
                'subject' => $subject,
                'heading' => $heading,
                'message' => $message,
                'cta_text' => isset($data['cta_text']) ? trim((string) $data['cta_text']) : null,
                'cta_url' => isset($data['cta_url']) ? trim((string) $data['cta_url']) : null,
                'audience_type' => trim((string) $data['audience_type']),
            ],
            $requestKey,
            $request,
        );

        return $this->created($announcement, 'Announcement queued for background delivery.', [], $request);
    }

    public function users(Request $request): Response
    {
        $result = $this->admin->users($this->filters($request, ['role', 'status', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Users retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function updateUserStatus(Request $request, array $params): Response
    {
        $data = AdminValidator::userStatus($request->body());
        $result = $this->admin->updateUserStatus($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($result, 'User status updated successfully', 200, [], $request);
    }

    public function deleteUser(Request $request, array $params): Response
    {
        $this->admin->deleteUser($this->admin($request), $this->intParam($params, 'id'), $request);

        return $this->success(null, 'User deleted successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function updateUserRoles(Request $request, array $params): Response
    {
        $data = AdminValidator::userRoles($request->body());
        $result = $this->admin->updateUserRoles($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($result, 'User roles updated successfully', 200, [], $request);
    }

    public function sellers(Request $request): Response
    {
        $result = $this->admin->sellers($this->filters($request, ['verification_status', 'status', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Sellers retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function downloadSellerDocument(Request $request, array $params): Response
    {
        $sellerId = $this->intParam($params, 'id');
        $documentId = $this->intParam($params, 'documentId');
        $document = $this->sellerDocuments->findByIdForSeller($documentId, $sellerId);
        if ($document === null) {
            throw new \Shopio\Exceptions\NotFoundException('The requested document does not exist.');
        }

        $file = $this->uploads->readDocument((string) $document['file_path']);

        return $this->file($file['body'], $file['mime'], $file['filename'], true, [
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    /**
     * @param array<string,string> $params
     */
    public function verifySeller(Request $request, array $params): Response
    {
        $data = AdminValidator::sellerVerification($request->body());
        $seller = $this->admin->verifySeller($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($seller, 'Seller updated successfully', 200, [], $request);
    }

    public function deleteSeller(Request $request, array $params): Response
    {
        $this->admin->deleteSeller($this->admin($request), $this->intParam($params, 'id'), $request);

        return $this->success(null, 'Seller deleted successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function sellerDocuments(Request $request, array $params): Response
    {
        $documents = $this->sellerDocuments->forSeller($this->intParam($params, 'id'));

        return $this->success(
            array_map([Presenter::class, 'sellerDocument'], $documents),
            'Seller documents retrieved successfully',
            200,
            [],
            $request,
        );
    }

    public function products(Request $request): Response
    {
        $result = $this->admin->products($this->filters($request, ['status', 'seller_id', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Products retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function moderateProduct(Request $request, array $params): Response
    {
        $data = AdminValidator::productModeration($request->body());
        $result = $this->admin->moderateProduct($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($result, 'Product moderated successfully', 200, [], $request);
    }

    public function categories(Request $request): Response
    {
        return $this->success($this->admin->categories(), 'Categories retrieved successfully', 200, [], $request);
    }

    public function createCategory(Request $request): Response
    {
        $data = AdminValidator::categoryCreate($request->body());
        $category = $this->admin->createCategory($this->admin($request), $data, $request);

        return $this->created($category, 'Category created successfully', [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function updateCategory(Request $request, array $params): Response
    {
        $data = AdminValidator::categoryUpdate($request->body());
        $category = $this->admin->updateCategory($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($category, 'Category updated successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function deleteCategory(Request $request, array $params): Response
    {
        $this->admin->deleteCategory($this->admin($request), $this->intParam($params, 'id'), $request);

        return $this->success(null, 'Category deleted successfully', 200, [], $request);
    }

    public function orders(Request $request): Response
    {
        $result = $this->orders->listForAdmin($this->filters($request, ['status', 'payment_status', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Orders retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function order(Request $request, array $params): Response
    {
        return $this->success($this->orders->detailForAdmin($this->intParam($params, 'id')), 'Order retrieved successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function updateOrderStatus(Request $request, array $params): Response
    {
        $data = AdminValidator::orderStatus($request->body());
        $order = $this->orders->updateStatusByAdmin($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($order, 'Order status updated successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function addOrderNote(Request $request, array $params): Response
    {
        $data = AdminValidator::orderNote($request->body());
        $order = $this->orders->addAdminNote($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($order, 'Note added successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function fulfillOrderItem(Request $request, array $params): Response
    {
        $data = AdminValidator::orderItemFulfillment($request->body());
        $order = $this->orders->updateItemFulfillmentByAdmin(
            $this->admin($request),
            $this->intParam($params, 'id'),
            $this->intParam($params, 'itemId'),
            $data,
            $request,
        );

        return $this->success($order, 'Fulfilment updated successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function createOrderRefund(Request $request, array $params): Response
    {
        $data = AdminValidator::refundCreate($request->body());
        $refund = $this->refunds->requestByAdmin($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->created($refund, 'Refund request created successfully', [], $request);
    }

    public function transactions(Request $request): Response
    {
        $result = $this->admin->payments($this->filters($request, ['status', 'provider', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Transactions retrieved successfully', $request);
    }

    public function payments(Request $request): Response
    {
        return $this->transactions($request);
    }

    /** @param array<string,string> $params */
    public function payment(Request $request, array $params): Response
    {
        $payment = $this->admin->paymentDetail($this->intParam($params, 'id'));
        return $this->success($payment, 'Payment retrieved successfully', 200, [], $request);
    }

    public function harakaPayBalance(Request $request): Response
    {
        $balance = $this->admin->harakaPayBalance();
        return $this->success($balance, 'HarakaPay balance retrieved successfully', 200, [], $request);
    }

    public function promotions(Request $request): Response
    {
        $result = $this->admin->coupons($this->filters($request, ['status', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Coupons retrieved successfully', $request);
    }

    public function createPromotion(Request $request): Response
    {
        $data = AdminValidator::couponCreate($request->body());
        $coupon = $this->admin->createCoupon($this->admin($request), $data, $request);

        return $this->created($coupon, 'Coupon created successfully', [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function updatePromotion(Request $request, array $params): Response
    {
        $data = AdminValidator::couponUpdate($request->body());
        $coupon = $this->admin->updateCoupon($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($coupon, 'Coupon updated successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function deletePromotion(Request $request, array $params): Response
    {
        $this->admin->deleteCoupon($this->admin($request), $this->intParam($params, 'id'), $request);

        return $this->success(null, 'Coupon deleted successfully', 200, [], $request);
    }

    public function reviews(Request $request): Response
    {
        $result = $this->admin->reviews($this->filters($request, ['status', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Reviews retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function moderateReview(Request $request, array $params): Response
    {
        $data = AdminValidator::reviewModeration($request->body());
        $review = $this->admin->moderateReview($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($review, 'Review moderated successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function replyReview(Request $request, array $params): Response
    {
        $data = AdminValidator::reviewReply($request->body());
        $review = $this->reviews->replyAsAdmin($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($review, 'Reply posted successfully', 200, [], $request);
    }

    public function reviewReports(Request $request): Response
    {
        $result = $this->admin->reviewReports($this->filters($request, ['status']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Reports retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function resolveReport(Request $request, array $params): Response
    {
        $data = AdminValidator::reportResolve($request->body());
        $result = $this->admin->resolveReport($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($result, 'Report resolved successfully', 200, [], $request);
    }

    public function banners(Request $request): Response
    {
        $result = $this->admin->banners($this->filters($request, ['placement', 'status']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Banners retrieved successfully', $request);
    }

    public function createBanner(Request $request): Response
    {
        $data = AdminValidator::bannerCreate($request->body());
        $banner = $this->admin->createBanner($this->admin($request), $data, $request);

        return $this->created($banner, 'Banner created successfully', [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function updateBanner(Request $request, array $params): Response
    {
        $data = AdminValidator::bannerUpdate($request->body());
        $banner = $this->admin->updateBanner($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($banner, 'Banner updated successfully', 200, [], $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function deleteBanner(Request $request, array $params): Response
    {
        $this->admin->deleteBanner($this->admin($request), $this->intParam($params, 'id'), $request);

        return $this->success(null, 'Banner deleted successfully', 200, [], $request);
    }

    public function settings(Request $request): Response
    {
        return $this->success($this->admin->settings(), 'Settings retrieved successfully', 200, [], $request);
    }

    public function updateSettings(Request $request): Response
    {
        $data = AdminValidator::settings($request->body());
        $settings = $this->admin->updateSettings($this->admin($request), $data, $request);

        return $this->success($settings, 'Settings updated successfully', 200, [], $request);
    }

    public function activity(Request $request): Response
    {
        $result = $this->admin->activity($this->filters($request, ['action', 'entity_type', 'actor_user_id', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Activity retrieved successfully', $request);
    }

    public function refunds(Request $request): Response
    {
        $result = $this->refunds->listForAdmin($this->filters($request, ['status', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Refunds retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function decideRefund(Request $request, array $params): Response
    {
        $data = AdminValidator::refundDecision($request->body());
        $refund = $this->refunds->decide($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($refund, 'Refund updated successfully', 200, [], $request);
    }

    public function payouts(Request $request): Response
    {
        $result = $this->payouts->listForAdmin($this->filters($request, ['status', 'seller_id', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Payouts retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function decidePayout(Request $request, array $params): Response
    {
        $data = AdminValidator::payoutDecision($request->body());
        $payout = $this->payouts->decide($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($payout, 'Payout updated successfully', 200, [], $request);
    }

    public function supportMessages(Request $request): Response
    {
        $result = $this->admin->supportMessages($this->filters($request, ['status', 'q']), $this->page($request), $this->perPage($request));

        return $this->paginated($result['items'], $result['total'], $this->page($request), $this->perPage($request), 'Support messages retrieved successfully', $request);
    }

    /**
     * @param array<string,string> $params
     */
    public function updateSupportMessage(Request $request, array $params): Response
    {
        $data = AdminValidator::supportStatus($request->body());
        $ticket = $this->support->updateStatus($this->admin($request), $this->intParam($params, 'id'), $data, $request);

        return $this->success($ticket, 'Support message updated successfully', 200, [], $request);
    }

    /**
     * Policy gate: every endpoint here is administration-only.
     */
    private function admin(Request $request): AuthenticatedUser
    {
        $auth = $this->auth($request);
        (new AdminPolicy($auth))->assertAdmin();

        return $auth;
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
