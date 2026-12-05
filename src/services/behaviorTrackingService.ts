import { api } from './apiClient'
import { LOCAL_DEMO } from './localDemo'
import { readCookieConsent } from './cookieConsentService'

export type BehaviorEventType =
  | 'product_view'
  | 'category_view'
  | 'search'
  | 'add_to_cart'
  | 'remove_from_cart'
  | 'add_to_wishlist'
  | 'remove_from_wishlist'
  | 'purchase'
  | 'product_click'
  | 'filter_selection'
  | 'brand_interaction'

export interface BehaviorEvent {
  event_type: BehaviorEventType
  product_id?: number
  category_id?: number | null
  search_query?: string
  session_id?: string
}

const queue: BehaviorEvent[] = []
let timer: number | null = null

function sessionIdentifier(): string {
  const key = 'ragize_discovery_session'
  let value = sessionStorage.getItem(key)
  if (!value) {
    value = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `session-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
    sessionStorage.setItem(key, value)
  }
  return value
}

export function trackBehavior(event: BehaviorEvent): void {
  if (LOCAL_DEMO || typeof window === 'undefined') return
  const consent = readCookieConsent()
  if (!consent?.analytics && !consent?.marketing) return

  queue.push({ ...event, session_id: sessionIdentifier() })
  if (queue.length >= 10) {
    void flushBehaviorEvents()
    return
  }
  if (timer === null) {
    timer = window.setTimeout(() => void flushBehaviorEvents(), 3000)
  }
}

export async function flushBehaviorEvents(): Promise<void> {
  if (timer !== null) {
    window.clearTimeout(timer)
    timer = null
  }
  if (queue.length === 0) return

  const consent = readCookieConsent()
  if (!consent?.analytics && !consent?.marketing) {
    queue.splice(0)
    return
  }

  const batch = queue.splice(0, 50)
  try {
    await api.post('/behavior/events', { events: batch })
  } catch {
    // Optional analytics must never affect browsing or checkout behavior.
  }
}
