<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Auth\AuthenticatedUser;
use Shopio\Database\Database;
use Shopio\Exceptions\AuthorizationException;
use Shopio\Exceptions\ConflictException;
use Shopio\Exceptions\NotFoundException;
use Shopio\Exceptions\ValidationException;
use Shopio\Http\Request;
use Shopio\Repositories\MessagingRepository;
use Shopio\Repositories\OrderRepository;
use Shopio\Repositories\ReturnRepository;
use Shopio\Support\Money;
use Shopio\Support\Str;

final class MarketplaceService
{
    public function __construct(
        private readonly Database $db,
        private readonly ReturnRepository $returns,
        private readonly MessagingRepository $messaging,
        private readonly OrderRepository $orders,
        private readonly NotificationService $notifications,
        private readonly EmailNotificationOutboxService $email,
        private readonly UploadService $uploads,
        private readonly AuditService $audit,
    ) {}

    public function createReturn(AuthenticatedUser $auth, int $orderId, array $data, Request $request): array
    {
        $order=$this->orders->findByIdForUser($orderId,$auth->id);
        if ($order===null) throw new NotFoundException('The requested order does not exist.');
        if (!in_array((string)$order['status'],['delivered','completed','fulfilled'],true) &&
            !in_array((string)$order['fulfillment_status'],['fulfilled','delivered','completed'],true)) {
            throw new ConflictException('This order is not eligible for a return.');
        }

        $placed=strtotime((string)$order['placed_at']);
        $windowSetting=$this->db->selectOne("SELECT setting_value FROM site_settings WHERE setting_key='return_window_days' LIMIT 1");
        $decoded=$windowSetting===null?14:json_decode((string)$windowSetting['setting_value'],true);
        $window=(int)($decoded??14);
        if ($placed!==false && time()-$placed>$window*86400) throw new ConflictException('The return window has expired.');

        $items=(array)($data['items'] ?? []);
        if ($items===[]) throw new ValidationException(['items'=>['At least one return item is required.']]);

        $returnId=$this->db->transaction(function() use ($auth,$orderId,$data,$items,$request): int {
            $this->orders->lockById($orderId);
            $number='RET-'.gmdate('Ymd').'-'.strtoupper(substr(bin2hex(random_bytes(5)),0,10));
            $id=$this->returns->create($orderId,$auth->id,$number,(string)$data['reason'],$data['explanation']??null);

            foreach ($items as $row) {
                $itemId=(int)($row['order_item_id']??0);
                $qty=(int)($row['quantity']??0);
                $item=$this->db->selectOne(
                    'SELECT * FROM order_items WHERE id=:id AND order_id=:order_id LIMIT 1',
                    ['id'=>$itemId,'order_id'=>$orderId],
                );
                if ($item===null) throw new NotFoundException('One of the requested order items does not exist.');
                $eligible=(int)$item['quantity']-$this->returns->returnedQuantity($itemId);
                if ($qty<1 || $qty>$eligible) throw new ValidationException([
                    'items'=>['The return quantity exceeds the eligible quantity for order item '.$itemId.'.'],
                ]);
                $line=(float)$item['unit_price']*(int)$item['quantity'];
                $discount=(float)$item['discount_amount'];
                $amount=($line-$discount)/max(1,(int)$item['quantity'])*$qty;
                $this->returns->addItem($id,$itemId,$qty,Money::format((string)$amount));
            }
            foreach ((array)($data['evidence']??[]) as $file) {
                $path=(string)($file['path']??'');
                $mime=(string)($file['mime']??'');
                $size=(int)($file['size']??0);
                if ($path==='' || $size<1 || !in_array($mime,['image/jpeg','image/png','image/webp'],true)) {
                    throw new ValidationException(['evidence'=>['Only JPEG, PNG and WebP evidence is accepted.']]);
                }
                try {
                    $stored=$this->uploads->readPublicImage($path);
                } catch (NotFoundException) {
                    throw new ValidationException(['evidence'=>['One of the uploaded evidence files is no longer available.']]);
                }
                if ($stored['mime']!==$mime || (int)$stored['size']!==$size) {
                    throw new ValidationException(['evidence'=>['Evidence file metadata could not be verified.']]);
                }
                $this->returns->addEvidence($id,$auth->id,$path,(string)($file['name']??''),$stored['mime'],$stored['size']);
            }
            $this->audit->record($auth,'return.requested','return_request',$id,$request,['order_id'=>$orderId]);
            return $id;
        });

        $this->notifications->notify(
            $auth->id,
            'return',
            'Return request submitted',
            'Your return request was submitted for review.',
            "/account/returns/$returnId",
            ['returnId' => $returnId, 'orderId' => $orderId],
            'return-submitted:' . $returnId . ':customer:' . $auth->id,
        );
        $sellerUsers = $this->db->select(
            'SELECT DISTINCT sp.user_id
             FROM order_items oi INNER JOIN seller_profiles sp ON sp.id = oi.seller_id
             WHERE oi.order_id = :order_id ORDER BY sp.user_id ASC',
            ['order_id' => $orderId],
        );
        foreach ($sellerUsers as $sellerUser) {
            $sellerUserId = (int) $sellerUser['user_id'];
            $this->notifications->notify(
                $sellerUserId,
                'return',
                'Return request received',
                'A return request was submitted for order ' . (string) $order['order_number'] . '.',
                '/seller/orders',
                ['returnId' => $returnId, 'orderId' => $orderId],
                'return-submitted:' . $returnId . ':seller:' . $sellerUserId,
            );
        }
        $this->notifications->notifyRole(
            'admin',
            'return',
            'New return request',
            'A return request was submitted for order ' . (string) $order['order_number'] . '.',
            '/admin/returns',
            'return-submitted:' . $returnId . ':admin',
        );
        return $this->getReturn($auth,$returnId);
    }

    public function listReturns(AuthenticatedUser $auth,int $page,int $perPage): array
    {
        return $this->returns->paginateForCustomer($auth->id,$page,$perPage);
    }

    public function getReturn(AuthenticatedUser $auth,int $returnId): array
    {
        $row=$this->returns->findForCustomer($returnId,$auth->id);
        if ($row===null) throw new NotFoundException('The requested return does not exist.');
        return $this->presentReturn($row);
    }

    public function listForAdmin(array $filters,int $page,int $perPage): array
    {
        $result=$this->returns->paginateForAdmin($filters,$page,$perPage);
        $items=[];
        foreach ($result['rows'] as $row) $items[]=$this->presentReturn($row);
        return ['items'=>$items,'total'=>$result['total']];
    }

    public function adminGetReturn(int $returnId): array
    {
        $row=$this->returns->findById($returnId);
        if ($row===null) throw new NotFoundException('The requested return does not exist.');
        return $this->presentReturn($row);
    }

    public function decideReturn(AuthenticatedUser $auth,int $returnId,string $status,?string $note,Request $request): array
    {
        $allowed=[
            'requested'=>['under_review','cancelled'],
            'under_review'=>['approved','rejected','additional_info','cancelled'],
            'additional_info'=>['under_review','cancelled'],
            'approved'=>['awaiting_shipment','rejected','cancelled'],
            'awaiting_shipment'=>['item_received','cancelled'],
            'item_received'=>['inspection','cancelled'],
            'inspection'=>['refund_processing','rejected','closed','cancelled'],
            'refund_processing'=>['refunded','closed','cancelled'],
            'refunded'=>['closed'],
        ];
        $row=$this->returns->lockById($returnId);
        if ($row===null) throw new NotFoundException('The requested return does not exist.');
        $current=(string)$row['status'];
        if (!isset($allowed[$current]) || !in_array($status,$allowed[$current],true)) {
            throw new ConflictException("Cannot change return status from $current to $status.");
        }
        $this->db->transaction(function() use ($auth,$returnId,$status,$note,$request): void {
            $this->returns->updateStatus($returnId,$status,$auth->id,$note);
            $this->audit->record($auth,'return.status_changed','return_request',$returnId,$request,['status'=>$status,'note'=>$note]);
        });
        $customer=(int)$row['customer_id'];
        $this->notifications->notify(
            $customer,
            'return',
            'Return status updated',
            'Your return is now ' . $status . '.',
            "/account/returns/$returnId",
            ['returnId' => $returnId, 'status' => $status],
            'return-status:' . $returnId . ':' . $status,
        );
        return $this->presentReturn($this->returns->findById($returnId) ?? []);
    }

    public function createConversation(AuthenticatedUser $auth,int $productId,?int $variantId,string $body,Request $request): array
    {
        $sellerId=$this->messaging->findSellerIdForProduct($productId);
        if ($sellerId===null) throw new NotFoundException('The requested product does not exist.');
        $conversationId=$this->messaging->createConversation($auth->id,$sellerId,$productId,$variantId);
        $conversation=$this->messaging->findConversation($conversationId);
        if ($conversation===null) throw new NotFoundException('The requested conversation does not exist.');
        if ((string)$conversation['status']!=='open') throw new ConflictException('This conversation is not available.');
        $messageId=$this->messaging->addMessage($conversationId,$auth->id,$body);
        $this->audit->record($auth,'conversation.started','conversation',$conversationId,$request,['product_id'=>$productId]);
        $sellerUserId=(int)$this->db->scalar('SELECT user_id FROM seller_profiles WHERE id=:id',['id'=>$sellerId]);
        $this->notifications->notify(
            $sellerUserId,
            'message',
            'New customer message',
            'A customer sent a message about ' . $conversation['product_name'] . '.',
            '/seller/messages/' . $conversationId,
            ['conversationId' => $conversationId, 'messageId' => $messageId],
            'conversation-message:' . $messageId . ':recipient:' . $sellerUserId,
        );
        return $this->getConversation($auth,$conversationId);
    }

    public function listConversations(AuthenticatedUser $auth,int $page,int $perPage): array
    {
        $customerId=$auth->sellerId===null && !$auth->isAdmin()?$auth->id:null;
        $sellerId=$auth->sellerId;
        $result=$this->messaging->paginateConversations($customerId,$sellerId,$auth->id,$page,$perPage);
        return ['items'=>$result['rows'],'total'=>$result['total']];
    }

    public function getConversation(AuthenticatedUser $auth,int $conversationId): array
    {
        $row=$this->messaging->findConversation($conversationId);
        if ($row===null) throw new NotFoundException('The requested conversation does not exist.');
        $authorized=$auth->id==(int)$row['customer_id'] || $auth->sellerId==(int)$row['seller_id'] || $auth->isAdmin();
        if (!$authorized) throw new AuthorizationException('You cannot access this conversation.');
        $this->messaging->markRead($conversationId,$auth->id);
        $messages=$this->messaging->messages($conversationId,1,100);
        return ['conversation'=>$row,'messages'=>$messages['rows'],'total'=>$messages['total']];
    }

    public function sendMessage(AuthenticatedUser $auth,int $conversationId,string $body,Request $request): array
    {
        $row=$this->messaging->findConversation($conversationId);
        if ($row===null) throw new NotFoundException('The requested conversation does not exist.');
        $authorized=$auth->id==(int)$row['customer_id'] || $auth->sellerId==(int)$row['seller_id'];
        if (!$authorized) throw new AuthorizationException('You cannot message in this conversation.');
        if ((string)$row['status']!=='open') throw new ConflictException('This conversation is closed.');
        $messageId=$this->messaging->addMessage($conversationId,$auth->id,$body);
        $this->audit->record($auth,'conversation.message_sent','conversation_message',$messageId,$request,['conversation_id'=>$conversationId]);
        $customerIsSender=$auth->id==(int)$row['customer_id'];
        $recipient=$customerIsSender
            ? (int)$this->db->scalar('SELECT user_id FROM seller_profiles WHERE id=:id',['id'=>(int)$row['seller_id']])
            : (int)$row['customer_id'];
        $target=$customerIsSender?"/seller/messages/$conversationId":"/account/messages/$conversationId";
        $this->notifications->notify(
            $recipient,
            'message',
            'New conversation reply',
            'You have a new message.',
            $target,
            ['conversationId' => $conversationId, 'messageId' => $messageId],
            'conversation-message:' . $messageId . ':recipient:' . $recipient,
        );
        return $this->getConversation($auth,$conversationId);
    }

    public function setConversationStatus(AuthenticatedUser $auth,int $conversationId,string $status,Request $request): array
    {
        $row=$this->messaging->findConversation($conversationId);
        if ($row===null) throw new NotFoundException('The requested conversation does not exist.');
        $authorized=$auth->sellerId==(int)$row['seller_id'] || $auth->isAdmin();
        if (!$authorized) throw new AuthorizationException('Only the seller or an administrator can change conversation status.');
        if (!in_array($status,['open','closed','blocked'],true)) throw new ValidationException(['status'=>['Invalid conversation status.']]);
        $this->messaging->updateStatus($conversationId,$status);
        $this->audit->record($auth,'conversation.status_changed','conversation',$conversationId,$request,['status'=>$status]);
        return $this->getConversation($auth,$conversationId);
    }

    public function reportMessage(AuthenticatedUser $auth,int $messageId,string $reason,Request $request): array
    {
        $id=$this->messaging->reportMessage($messageId,$auth->id,$reason);
        $this->audit->record($auth,'conversation.message_reported','message_report',$id,$request);
        return ['id'=>$id,'status'=>'open'];
    }

    private function presentReturn(array $row): array
    {
        $id=(int)($row['id']??0);
        if ($id===0) return [];
        return [
            'id'=>$id,'requestNumber'=>$row['request_number']??null,'orderId'=>(int)$row['order_id'],
            'orderNumber'=>$row['order_number']??null,'customerId'=>(int)$row['customer_id'],
            'customerName'=>$row['customer_name']??null,'customerEmail'=>$row['customer_email']??null,
            'status'=>$row['status'],'reason'=>$row['reason'],'explanation'=>$row['explanation'],
            'adminNote'=>$row['admin_note'],'refundId'=>$row['refund_id']!==null?(int)$row['refund_id']:null,
            'items'=>$this->returns->items($id),'evidence'=>$this->returns->evidence($id),
            'history'=>$this->returns->history($id),'createdAt'=>$row['created_at'],'updatedAt'=>$row['updated_at'],
        ];
    }
}
