<?php

declare(strict_types=1);

namespace Shopio\Controllers;

use Shopio\Http\Request;
use Shopio\Http\Response;
use Shopio\Services\MarketplaceService;
use Shopio\Validators\Validator;

final class MarketplaceController extends Controller
{
    public function __construct(private readonly MarketplaceService $marketplace) {}

    public function createReturn(Request $request,array $params): Response
    {
        $data=Validator::check($request->body(),[
            'reason'=>'required|safe_text|string|min:3|max:80',
            'explanation'=>'nullable|safe_text|string|max:5000',
            'items'=>'required|array',
            'evidence'=>'sometimes|array',
        ]);
        $result=$this->marketplace->createReturn($this->auth($request),$this->intParam($params,'id'),$data,$request);
        return $this->created($result,'Return request submitted',[],$request);
    }

    public function customerReturns(Request $request): Response
    {
        $result=$this->marketplace->listReturns($this->auth($request),$this->page($request),$this->perPage($request));
        return $this->paginated($result['rows']??[],$result['total'], $this->page($request),$this->perPage($request),'Returns retrieved successfully',$request);
    }

    public function customerReturn(Request $request,array $params): Response
    {
        return $this->success($this->marketplace->getReturn($this->auth($request),$this->intParam($params,'id')),'Return retrieved successfully',200,[],$request);
    }

    public function adminReturns(Request $request): Response
    {
        $result=$this->marketplace->listForAdmin($this->filters($request,['status','q']),$this->page($request),$this->perPage($request));
        return $this->paginated($result['items'],$result['total'],$this->page($request),$this->perPage($request),'Returns retrieved successfully',$request);
    }

    public function adminReturn(Request $request,array $params): Response
    {
        return $this->success($this->marketplace->adminGetReturn($this->intParam($params,'id')),'Return retrieved successfully',200,[],$request);
    }

    public function decideReturn(Request $request,array $params): Response
    {
        $data=Validator::check($request->body(),[
            'status'=>'required|safe_text|string',
            'note'=>'nullable|safe_text|string|max:5000',
        ]);
        $result=$this->marketplace->decideReturn($this->auth($request),$this->intParam($params,'id'),(string)$data['status'],$data['note']??null,$request);
        return $this->success($result,'Return updated successfully',200,[],$request);
    }

    public function createConversation(Request $request): Response
    {
        $data=Validator::check($request->body(),[
            'product_id'=>'required|integer|min:1',
            'variant_id'=>'nullable|integer|min:1',
            'body'=>'required|safe_text|string|min:1|max:5000',
        ]);
        $result=$this->marketplace->createConversation($this->auth($request),(int)$data['product_id'],$data['variant_id']??null,(string)$data['body'],$request);
        return $this->created($result,'Conversation started',[],$request);
    }

    public function conversations(Request $request): Response
    {
        $result=$this->marketplace->listConversations($this->auth($request),$this->page($request),$this->perPage($request));
        return $this->paginated($result['items'],$result['total'],$this->page($request),$this->perPage($request),'Conversations retrieved successfully',$request);
    }

    public function conversation(Request $request,array $params): Response
    {
        return $this->success($this->marketplace->getConversation($this->auth($request),$this->intParam($params,'id')),'Conversation retrieved successfully',200,[],$request);
    }

    public function sendMessage(Request $request,array $params): Response
    {
        $data=Validator::check($request->body(),['body'=>'required|safe_text|string|min:1|max:5000']);
        $result=$this->marketplace->sendMessage($this->auth($request),$this->intParam($params,'id'),(string)$data['body'],$request);
        return $this->created($result,'Message sent',[],$request);
    }

    public function setConversationStatus(Request $request,array $params): Response
    {
        $data=Validator::check($request->body(),['status'=>'required|safe_text|string']);
        $result=$this->marketplace->setConversationStatus($this->auth($request),$this->intParam($params,'id'),(string)$data['status'],$request);
        return $this->success($result,'Conversation updated successfully',200,[],$request);
    }

    public function reportMessage(Request $request,array $params): Response
    {
        $data=Validator::check($request->body(),['reason'=>'required|safe_text|string|min:5|max:500']);
        $result=$this->marketplace->reportMessage($this->auth($request),$this->intParam($params,'messageId'),(string)$data['reason'],$request);
        return $this->created($result,'Message reported',[],$request);
    }

    private function filters(Request $request,array $allowed): array
    {
        $filters=[];
        foreach($allowed as $key) {
            $value=$request->query($key);
            if($value!==null && $value!=='' ) $filters[$key]=(string)$value;
        }
        return $filters;
    }
}
