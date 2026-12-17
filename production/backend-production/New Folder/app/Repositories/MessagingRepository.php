<?php

declare(strict_types=1);

namespace Shopio\Repositories;

final class MessagingRepository extends Repository
{
    public function createConversation(int $customerId, int $sellerId, int $productId, ?int $variantId): int
    {
        $this->db->execute(
            'INSERT INTO conversations (customer_id,seller_id,product_id,variant_id)
             VALUES (:customer_id,:seller_id,:product_id,:variant_id)
             ON DUPLICATE KEY UPDATE status=IF(status=\'blocked\',status,\'open\'),updated_at=CURRENT_TIMESTAMP',
            ['customer_id'=>$customerId,'seller_id'=>$sellerId,'product_id'=>$productId,'variant_id'=>$variantId],
        );
        $id=(int)$this->db->scalar(
            'SELECT id FROM conversations WHERE customer_id=:customer_id AND seller_id=:seller_id AND product_id=:product_id AND ((variant_id=:variant_id) OR (variant_id IS NULL AND :variant_id IS NULL)) LIMIT 1',
            ['customer_id'=>$customerId,'seller_id'=>$sellerId,'product_id'=>$productId,'variant_id'=>$variantId],
        );
        return $id;
    }

    public function findConversation(int $id): ?array
    {
        return $this->db->selectOne(
            'SELECT c.*,p.name AS product_name,p.slug AS product_slug,s.store_name,s.store_slug,
                    cu.full_name AS customer_name,su.full_name AS seller_user_name
             FROM conversations c
             JOIN products p ON p.id=c.product_id
             JOIN seller_profiles s ON s.id=c.seller_id
             JOIN users cu ON cu.id=c.customer_id
             LEFT JOIN users su ON su.id=s.user_id
             WHERE c.id=:id LIMIT 1',
            ['id'=>$id],
        );
    }

    public function findSellerIdForProduct(int $productId): ?int
    {
        $value=$this->db->scalar('SELECT seller_id FROM products WHERE id=:id LIMIT 1',['id'=>$productId]);
        return $value===null?null:(int)$value;
    }

    public function addMessage(int $conversationId, int $senderId, string $body): int
    {
        $this->db->execute(
            'INSERT INTO conversation_messages (conversation_id,sender_id,body) VALUES (:conversation_id,:sender_id,:body)',
            ['conversation_id'=>$conversationId,'sender_id'=>$senderId,'body'=>$body],
        );
        $id=$this->db->lastInsertId();
        $this->db->execute(
            'UPDATE conversations SET last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=:id',
            ['id'=>$conversationId],
        );
        return $id;
    }

    public function addAttachment(int $messageId, int $senderId, string $path, ?string $name, string $mime, int $size): void
    {
        $this->db->execute(
            'INSERT INTO message_attachments (message_id,uploaded_by,file_path,original_name,mime_type,file_size)
             VALUES (:message_id,:sender_id,:path,:name,:mime,:size)',
            ['message_id'=>$messageId,'sender_id'=>$senderId,'path'=>$path,'name'=>$name,'mime'=>$mime,'size'=>$size],
        );
    }

    public function messages(int $conversationId, int $page, int $perPage): array
    {
        [$limit,$offset]=$this->window($page,$perPage);
        $total=(int)$this->db->scalar('SELECT COUNT(*) FROM conversation_messages WHERE conversation_id=:id',['id'=>$conversationId]);
        $rows=$this->db->select(
            'SELECT m.*,u.full_name AS sender_name
             FROM conversation_messages m JOIN users u ON u.id=m.sender_id
             WHERE m.conversation_id=:id ORDER BY m.created_at ASC,m.id ASC LIMIT '.$limit.' OFFSET '.$offset,
            ['id'=>$conversationId],
        );
        $messageIds=array_map(static fn(array $row): int=>(int)$row['id'],$rows);
        $attachments=[];
        if ($messageIds!==[]) {
            $placeholders=[];
            $params=[];
            foreach ($messageIds as $index=>$messageId) {
                $key='message'.$index;
                $placeholders[]=':'.$key;
                $params[$key]=$messageId;
            }
            $attachmentRows=$this->db->select(
                'SELECT id,message_id,original_name,mime_type,file_size,file_path
                 FROM message_attachments WHERE message_id IN ('.implode(',',$placeholders).')',
                $params,
            );
            foreach ($attachmentRows as $attachment) {
                $attachments[(int)$attachment['message_id']][]=[
                    'id'=>(int)$attachment['id'],
                    'name'=>$attachment['original_name'],
                    'mime'=>$attachment['mime_type'],
                    'size'=>(int)$attachment['file_size'],
                    'path'=>$attachment['file_path'],
                ];
            }
        }
        foreach ($rows as &$row) {
            $row['attachments']=$attachments[(int)$row['id']]??[];
        }
        unset($row);
        return ['rows'=>$rows,'total'=>$total];
    }

    public function paginateConversations(?int $customerId, ?int $sellerId, int $readerId, int $page, int $perPage): array
    {
        $where=['1=1']; $params=[];
        if ($customerId!==null) { $where[]='c.customer_id=:customer_id'; $params['customer_id']=$customerId; }
        if ($sellerId!==null) { $where[]='c.seller_id=:seller_id'; $params['seller_id']=$sellerId; }
        [$limit,$offset]=$this->window($page,$perPage);
        $sql=implode(' AND ', $where);
        $total=(int)$this->db->scalar("SELECT COUNT(*) FROM conversations c WHERE $sql",$params);
        $queryParams=$params+['reader_id'=>$readerId];
        $rows=$this->db->select(
                    "SELECT c.*,p.name AS product_name,p.slug AS product_slug,s.store_name,
                    cu.full_name AS customer_name,
                        (SELECT COUNT(*) FROM conversation_messages m WHERE m.conversation_id=c.id AND m.read_at IS NULL AND m.sender_id<>:reader_id) AS unread_count,
                        (SELECT m.body FROM conversation_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_message
             FROM conversations c JOIN products p ON p.id=c.product_id JOIN seller_profiles s ON s.id=c.seller_id
             JOIN users cu ON cu.id=c.customer_id WHERE $sql ORDER BY COALESCE(c.last_message_at,c.created_at) DESC LIMIT $limit OFFSET $offset",$queryParams);
        return ['rows'=>$rows,'total'=>$total];
    }

    public function markRead(int $conversationId, int $readerId): void
    {
        $this->db->execute(
            'UPDATE conversation_messages SET read_at=CURRENT_TIMESTAMP
             WHERE conversation_id=:conversation_id AND sender_id<>:reader_id AND read_at IS NULL',
            ['conversation_id'=>$conversationId,'reader_id'=>$readerId],
        );
    }

    public function reportMessage(int $messageId, int $reporterId, string $reason): int
    {
        $this->db->execute(
            'INSERT INTO message_reports (message_id,reported_by,reason,status) VALUES (:message_id,:reporter_id,:reason,:status)',
            ['message_id'=>$messageId,'reporter_id'=>$reporterId,'reason'=>$reason,'status'=>'open'],
        );
        return $this->db->lastInsertId();
    }

    public function updateStatus(int $conversationId, string $status): void
    {
        $this->db->execute('UPDATE conversations SET status=:status,updated_at=CURRENT_TIMESTAMP WHERE id=:id',
            ['status'=>$status,'id'=>$conversationId]);
    }
}
