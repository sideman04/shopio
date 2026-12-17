<?php

declare(strict_types=1);

namespace Shopio\Repositories;

final class ReturnRepository extends Repository
{
    public function create(int $orderId, int $customerId, string $requestNumber, string $reason, ?string $explanation): int
    {
        $this->db->execute(
            'INSERT INTO return_requests (request_number,order_id,customer_id,status,reason,explanation)
             VALUES (:number,:order_id,:customer_id,:status,:reason,:explanation)',
            ['number' => $requestNumber, 'order_id' => $orderId, 'customer_id' => $customerId,
             'status' => 'requested', 'reason' => $reason, 'explanation' => $explanation],
        );
        return $this->db->lastInsertId();
    }

    public function addItem(int $returnId, int $orderItemId, int $quantity, string $refundAmount): void
    {
        $this->db->execute(
            'INSERT INTO return_request_items (return_request_id,order_item_id,quantity,refund_amount)
             VALUES (:return_id,:order_item_id,:quantity,:refund_amount)',
            ['return_id' => $returnId, 'order_item_id' => $orderItemId, 'quantity' => $quantity, 'refund_amount' => $refundAmount],
        );
    }

    public function addEvidence(int $returnId, int $userId, string $path, ?string $name, string $mime, int $size): void
    {
        $this->db->execute(
            'INSERT INTO return_evidence (return_request_id,uploaded_by,file_path,original_name,mime_type,file_size)
             VALUES (:return_id,:user_id,:path,:name,:mime,:size)',
            ['return_id' => $returnId, 'user_id' => $userId, 'path' => $path, 'name' => $name, 'mime' => $mime, 'size' => $size],
        );
    }

    public function lockById(int $id): ?array
    {
        return $this->db->selectOne('SELECT * FROM return_requests WHERE id=:id LIMIT 1 FOR UPDATE', ['id' => $id]);
    }

    public function findById(int $id): ?array
    {
        return $this->db->selectOne('SELECT * FROM return_requests WHERE id=:id LIMIT 1', ['id' => $id]);
    }

    public function findForCustomer(int $id, int $customerId): ?array
    {
        return $this->db->selectOne(
            'SELECT r.* FROM return_requests r WHERE r.id=:id AND r.customer_id=:customer_id LIMIT 1',
            ['id' => $id, 'customer_id' => $customerId],
        );
    }

    public function items(int $returnId): array
    {
        return $this->db->select(
            'SELECT ri.*, oi.product_name_snapshot, oi.image_url_snapshot, oi.variant_snapshot, oi.quantity AS purchased_quantity
             FROM return_request_items ri JOIN order_items oi ON oi.id=ri.order_item_id
             WHERE ri.return_request_id=:id ORDER BY ri.id',
            ['id' => $returnId],
        );
    }

    public function evidence(int $returnId): array
    {
        return $this->db->select(
            'SELECT id,original_name,mime_type,file_size,file_path,created_at FROM return_evidence WHERE return_request_id=:id ORDER BY id',
            ['id' => $returnId],
        );
    }

    public function history(int $returnId): array
    {
        return $this->db->select(
            'SELECT h.*, u.full_name AS changed_by_name FROM return_status_history h
             LEFT JOIN users u ON u.id=h.changed_by WHERE h.return_request_id=:id ORDER BY h.created_at,h.id',
            ['id' => $returnId],
        );
    }

    public function returnedQuantity(int $orderItemId): int
    {
        return (int) $this->db->scalar(
            "SELECT COALESCE(SUM(ri.quantity),0) FROM return_request_items ri
             JOIN return_requests r ON r.id=ri.return_request_id
             WHERE ri.order_item_id=:item_id AND r.status NOT IN ('rejected','cancelled','closed')",
            ['item_id' => $orderItemId],
        );
    }

    public function updateStatus(int $id, string $status, int $changedBy, ?string $note): void
    {
        $old = $this->db->selectOne('SELECT status FROM return_requests WHERE id=:id', ['id' => $id]);
        $this->db->execute(
            'UPDATE return_requests SET status=:status,admin_note=COALESCE(:note,admin_note),updated_at=CURRENT_TIMESTAMP WHERE id=:id',
            ['status' => $status, 'note' => $note, 'id' => $id],
        );
        $this->db->execute(
            'INSERT INTO return_status_history (return_request_id,old_status,new_status,changed_by,note)
             VALUES (:id,:old,:new,:changed_by,:note)',
            ['id' => $id, 'old' => $old['status'] ?? null, 'new' => $status, 'changed_by' => $changedBy, 'note' => $note],
        );
    }

    public function paginateForAdmin(array $filters, int $page, int $perPage): array
    {
        $where = ['1=1'];
        $params = [];
        if (!empty($filters['status'])) { $where[]='r.status=:status'; $params['status']=(string)$filters['status']; }
        if (!empty($filters['q'])) {
            $where[]='(o.order_number LIKE :q ESCAPE \'\\\\\' OR u.full_name LIKE :q ESCAPE \'\\\\\' OR u.email LIKE :q ESCAPE \'\\\\\')';
            $params['q']='%' . str_replace(['\\','%','_'], ['\\\\','\\%','\\_'], (string)$filters['q']) . '%';
        }
        [$limit,$offset]=$this->window($page,$perPage);
        $sqlWhere=implode(' AND ', $where);
        $total=(int)$this->db->scalar("SELECT COUNT(*) FROM return_requests r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.customer_id WHERE $sqlWhere",$params);
        $rows=$this->db->select(
            "SELECT r.*,o.order_number,u.full_name AS customer_name,u.email AS customer_email
             FROM return_requests r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.customer_id
             WHERE $sqlWhere ORDER BY r.created_at DESC,r.id DESC LIMIT $limit OFFSET $offset",$params);
        return ['rows'=>$rows,'total'=>$total];
    }

    public function paginateForCustomer(int $customerId, int $page, int $perPage): array
    {
        [$limit,$offset]=$this->window($page,$perPage);
        $params=['customer_id'=>$customerId];
        $total=(int)$this->db->scalar('SELECT COUNT(*) FROM return_requests WHERE customer_id=:customer_id',$params);
        $rows=$this->db->select(
            'SELECT r.*,o.order_number FROM return_requests r JOIN orders o ON o.id=r.order_id
             WHERE r.customer_id=:customer_id ORDER BY r.created_at DESC,r.id DESC LIMIT '.$limit.' OFFSET '.$offset,$params);
        return ['rows'=>$rows,'total'=>$total];
    }
}
