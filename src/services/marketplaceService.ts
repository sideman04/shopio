import { api } from './apiClient'

export interface ReturnRequest {
  id: number
  requestNumber: string
  orderId: number
  orderNumber?: string
  status: string
  reason: string
  explanation?: string
  adminNote?: string
  items: Array<Record<string, unknown>>
  evidence: Array<Record<string, unknown>>
  history: Array<Record<string, unknown>>
  createdAt: string
}

export interface Conversation {
  id: number
  customerId: number
  sellerId: number
  productId: number
  productName: string
  productSlug: string
  storeName: string
  customerName: string
  status: 'open' | 'closed' | 'blocked'
  unreadCount: number
  lastMessageAt?: string
  lastMessage?: string
  createdAt: string
}

export interface ConversationMessage {
  id: number
  senderId: number
  senderName: string
  body: string
  createdAt: string
}

export interface ConversationThread {
  conversation: Conversation
  messages: ConversationMessage[]
  total: number
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function number(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function normalizeConversation(value: unknown): Conversation {
  const row = record(value)
  return {
    id: number(row.id),
    customerId: number(row.customerId ?? row.customer_id),
    sellerId: number(row.sellerId ?? row.seller_id),
    productId: number(row.productId ?? row.product_id),
    productName: text(row.productName ?? row.product_name) || 'Product conversation',
    productSlug: text(row.productSlug ?? row.product_slug),
    storeName: text(row.storeName ?? row.store_name),
    customerName: text(row.customerName ?? row.customer_name),
    status: (row.status === 'closed' || row.status === 'blocked' ? row.status : 'open') as Conversation['status'],
    unreadCount: number(row.unreadCount ?? row.unread_count),
    lastMessageAt: text(row.lastMessageAt ?? row.last_message_at) || undefined,
    lastMessage: text(row.lastMessage ?? row.last_message) || undefined,
    createdAt: text(row.createdAt ?? row.created_at),
  }
}

function normalizeMessage(value: unknown): ConversationMessage {
  const row = record(value)
  return {
    id: number(row.id),
    senderId: number(row.senderId ?? row.sender_id),
    senderName: text(row.senderName ?? row.sender_name),
    body: text(row.body),
    createdAt: text(row.createdAt ?? row.created_at),
  }
}

function normalizeThread(value: unknown): ConversationThread {
  const data = record(value)
  const rawMessages = Array.isArray(data.messages) ? data.messages : []
  return {
    conversation: normalizeConversation(data.conversation ?? data),
    messages: rawMessages.map(normalizeMessage),
    total: number(data.total ?? rawMessages.length),
  }
}

export async function getReturns() {
  const response = await api.get<ReturnRequest[]>('/customer/returns', { query: { per_page: 100 } })
  return response.data ?? []
}

export async function createReturn(orderId: number, payload: {
  reason: string
  explanation?: string
  items: Array<{ order_item_id: number; quantity: number }>
  evidence?: Array<{ path: string; name?: string; mime: string; size: number }>
}) {
  const response = await api.post<ReturnRequest>(`/orders/${orderId}/returns`, payload)
  return response.data
}

export async function getConversations(scope: 'customer' | 'seller' | 'admin' = 'customer') {
  const endpoint = scope === 'seller' ? '/sellers/conversations'
    : scope === 'admin' ? '/admin/conversations'
      : '/customer/conversations'
  const response = await api.get<unknown>(endpoint, { query: { per_page: 100 } })
  const data = response.data
  const items = Array.isArray(data) ? data : Array.isArray(record(data).items) ? record(data).items as unknown[] : []
  return items.map(normalizeConversation)
}

export async function startConversation(productId: number, variantId: number | undefined, body: string) {
  const response = await api.post<unknown>('/conversations', {
    product_id: productId,
    variant_id: variantId ?? null,
    body,
  })
  return normalizeThread(response.data)
}

export async function getConversation(id: number) {
  const response = await api.get<unknown>(`/conversations/${id}`)
  return normalizeThread(response.data)
}

export async function sendMessage(id: number, body: string) {
  const response = await api.post<unknown>(`/conversations/${id}/messages`, { body })
  return normalizeThread(response.data)
}

export async function setConversationStatus(id: number, status: 'open' | 'closed') {
  const response = await api.patch<unknown>(`/conversations/${id}/status`, { status })
  return normalizeThread(response.data)
}

export const marketplaceService = {
  getReturns,
  createReturn,
  getConversations,
  startConversation,
  getConversation,
  sendMessage,
  setConversationStatus,
}
