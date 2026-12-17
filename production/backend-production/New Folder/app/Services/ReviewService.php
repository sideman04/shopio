<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\NotFoundException;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Http\Request;
use Shopio\Repositories\ProductRepository;
use Shopio\Repositories\ReviewRepository;
use Shopio\Repositories\SettingsRepository;
use Shopio\Repositories\SellerRepository;
use Shopio\Support\Presenter;

/**
 * Product reviews owned by customers and answered by sellers.
 */
final class ReviewService
{
    public function __construct(
        private readonly ReviewRepository $reviews,
        private readonly ProductRepository $products,
        private readonly AuditService $audit,
        private readonly SettingsRepository $settings,
        private readonly SellerRepository $sellers,
        private readonly NotificationService $notifications,
    ) {
    }

    /**
     * @return array{eligible:bool,order_item_id:?int}
     */
    public function eligibility(AuthenticatedUser $auth, int $productId): array
    {
        $eligible = $this->reviews->eligibleOrderItem($auth->id, $productId);

        return [
            'eligible' => $eligible !== null,
            'order_item_id' => $eligible === null ? null : (int) $eligible['order_item_id'],
        ];
    }

    /**
     * @param array<string,mixed> $data
     * @return array<string,mixed>
     */
    public function create(AuthenticatedUser $auth, int $productId, array $data, Request $request): array
    {
        if ($this->products->findPublicById($productId) === null) {
            throw new NotFoundException('The requested product does not exist.');
        }

        $orderItemId = isset($data['order_item_id']) ? (int) $data['order_item_id'] : null;
        $eligible = $this->reviews->eligibleOrderItem($auth->id, $productId);

        if ($eligible === null) {
            throw new ConflictException('You can only review products you have purchased and received.');
        }

        if ($orderItemId !== null && $orderItemId !== (int) $eligible['order_item_id']) {
            throw new ConflictException('This order item is not eligible for review.');
        }

        $orderItemId = (int) $eligible['order_item_id'];

        if ($this->reviews->existsForOrderItem($orderItemId, $auth->id)) {
            throw new ConflictException('You have already reviewed this purchase.');
        }

        $reviewModeration = $this->settings->get('review_moderation', true);
        $reviewModeration = $reviewModeration === true || $reviewModeration === 1 || $reviewModeration === 'true';
        $status = $reviewModeration ? 'pending' : 'published';

        $reviewId = $this->reviews->create(
            $productId,
            $auth->id,
            $orderItemId,
            (int) $data['rating'],
            $data['title'] ?? null,
            $data['review_text'] ?? null,
            $status,
        );

        $this->audit->record($auth, 'review.created', 'review', $reviewId, $request);

        $review = $this->reviews->findById($reviewId) ?? [];
        $this->notifications->notifyRole(
            'admin',
            'review',
            'New product review',
            'A customer submitted a product review for moderation.',
            '/admin/reviews',
            'review-submitted:' . $reviewId,
        );
        if ($status === 'published' && isset($review['seller_id'])) {
            $seller = $this->sellers->findById((int) $review['seller_id']);
            if ($seller !== null && isset($seller['user_id'])) {
                $this->notifications->notify(
                    (int) $seller['user_id'],
                    'review',
                    'New product review',
                    'A customer left a review for "' . (string) ($review['product_name'] ?? 'your product') . '".',
                    '/seller/reviews',
                    ['reviewId' => $reviewId],
                    'review-published:' . $reviewId,
                );
            }
        }

        return Presenter::review($review, true);
    }

    public function updateOwned(AuthenticatedUser $auth, int $reviewId, array $data, Request $request): array
    {
        $review = $this->reviews->findById($reviewId);
        if ($review === null) {
            throw new NotFoundException('The requested review does not exist.');
        }
        if ((int) $review['user_id'] !== $auth->id) {
            throw new AuthorizationException('You can only edit your own review.');
        }

        $updated = $this->reviews->updateOwned(
            $reviewId,
            $auth->id,
            (int) $data['rating'],
            $data['title'] ?? null,
            $data['review_text'] ?? null,
        );
        if (!$updated) {
            throw new ConflictException('The review could not be updated.');
        }

        $this->audit->record($auth, 'review.updated', 'review', $reviewId, $request);
        return Presenter::review($this->reviews->findById($reviewId) ?? [], true);
    }

    public function deleteOwned(AuthenticatedUser $auth, int $reviewId, Request $request): void
    {
        $review = $this->reviews->findById($reviewId);
        if ($review === null) {
            throw new NotFoundException('The requested review does not exist.');
        }
        if ((int) $review['user_id'] !== $auth->id) {
            throw new AuthorizationException('You can only delete your own review.');
        }
        if (!$this->reviews->deleteOwned($reviewId, $auth->id)) {
            throw new ConflictException('The review could not be deleted.');
        }

        $this->audit->record($auth, 'review.deleted', 'review', $reviewId, $request);
    }

    public function voteHelpful(AuthenticatedUser $auth, int $reviewId, Request $request): array
    {
        $review=$this->reviews->findById($reviewId);
        if ($review===null) throw new NotFoundException('The requested review does not exist.');
        if ((int)$review['user_id'] === $auth->id) throw new ConflictException('You cannot vote on your own review.');
        $this->reviews->setHelpfulVote($reviewId,$auth->id,1);
        $this->audit->record($auth,'review.helpful_voted','review',$reviewId,$request);
        return ['helpfulCount'=>$this->reviews->helpfulCount($reviewId)];
    }

    public function removeHelpfulVote(AuthenticatedUser $auth, int $reviewId, Request $request): array
    {
        $this->reviews->removeHelpfulVote($reviewId,$auth->id);
        $this->audit->record($auth,'review.helpful_vote_removed','review',$reviewId,$request);
        return ['helpfulCount'=>$this->reviews->helpfulCount($reviewId)];
    }

    public function report(AuthenticatedUser $auth, int $reviewId, array $data, Request $request): void
    {
        if ($this->reviews->findById($reviewId) === null) {
            throw new NotFoundException('The requested review does not exist.');
        }

        $reportId = $this->reviews->addReport($reviewId, $auth->id, (string) $data['reason']);
        $this->audit->record($auth, 'review.reported', 'review_report', $reportId, $request);
    }

    /**
     * @return array{items:list<array<string,mixed>>,total:int}
     */
    public function listForSeller(AuthenticatedUser $auth, array $filters, int $page, int $perPage): array
    {
        $sellerId = $this->requireSeller($auth);
        $result = $this->reviews->paginateForSeller($sellerId, $filters, $page, $perPage);

        return ['items' => array_map(static fn (array $row): array => Presenter::review($row, true), $result['rows']), 'total' => $result['total']];
    }

    public function replyAsSeller(AuthenticatedUser $auth, int $reviewId, array $data, Request $request): array
    {
        $sellerId = $this->requireSeller($auth);
        $review = $this->reviews->findById($reviewId);

        if ($review === null || (int) ($review['seller_id'] ?? 0) !== $sellerId) {
            throw new NotFoundException('The requested review does not exist.');
        }

        $this->reviews->sellerReply($reviewId, (string) $data['reply']);
        $this->audit->record($auth, 'review.replied', 'review', $reviewId, $request);

        return Presenter::review($this->reviews->findById($reviewId) ?? [], true);
    }

    public function replyAsAdmin(AuthenticatedUser $auth, int $reviewId, array $data, Request $request): array
    {
        if ($this->reviews->findById($reviewId) === null) {
            throw new NotFoundException('The requested review does not exist.');
        }

        $this->reviews->adminReply($reviewId, (string) $data['reply']);
        $this->audit->record($auth, 'review.admin_replied', 'review', $reviewId, $request);

        $updated = $this->reviews->findById($reviewId);
        if ($updated === null) {
            throw new NotFoundException('The requested review does not exist.');
        }

        return Presenter::review($updated, true);
    }

    private function requireSeller(AuthenticatedUser $auth): int
    {
        if ($auth->sellerId === null) {
            throw new NotFoundException('No store is associated with this account.');
        }

        return $auth->sellerId;
    }
}
