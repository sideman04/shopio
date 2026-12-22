import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { currentLocale } from '@/i18n'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'
import {
  dateInputToIso as dateInputToIsoValue,
  formatDate as formatDateValue,
  formatDateInput as formatDateInputValue,
  formatDateTime as formatDateTimeValue,
  formatTime as formatTimeValue,
  parseDateTime,
  relativeTime as relativeTimeValue,
  type DateInput,
} from './dateTime'

export { parseDateTime }
export type { DateInput }

/** Merge conditional class names with Tailwind conflict resolution. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/* -------------------------------------------------------------------------- */
/* Currency & numbers                                                          */
/* -------------------------------------------------------------------------- */

/**
 * RAGIZE trades primarily in Tanzanian Shillings (TZS) — see the backend
 * `products.currency` / `orders.currency` columns. The symbol is configurable
 * so a future multi-currency backend can switch presentation without a rewrite.
 */
export const CURRENCY = {
  code: 'TZS',
  symbol: 'TSh',
}

export function formatCurrency(value: number, opts: { compact?: boolean } = {}) {
  const { compact = false } = opts
  if (!Number.isFinite(value)) return `${CURRENCY.symbol} 0`
  const amount = compact
    ? new Intl.NumberFormat(currentLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value)
    : new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 0 }).format(value)
  return `${CURRENCY.symbol} ${amount}`
}

export function formatNumber(value: number, compact = false) {
  if (!Number.isFinite(value)) return '0'
  return new Intl.NumberFormat(currentLocale(), {
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 1 : 0,
  }).format(value)
}

export function formatPercent(value: number, digits = 1) {
  return `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`
}

/** Percentage discount between a compare-at price and the current price. */
export function discountPercent(price: number, compareAt?: number | null) {
  if (!compareAt || compareAt <= price) return 0
  return Math.round(((compareAt - price) / compareAt) * 100)
}

/* -------------------------------------------------------------------------- */
/* Dates                                                                       */
/* -------------------------------------------------------------------------- */

export function formatDate(input: DateInput, style: 'short' | 'long' | 'time' = 'short') {
  return formatDateValue(input, style, {
    locale: currentLocale(),
    timeZone: usePlatformSettingsStore.getState().settings.general.timezone,
  })
}

export function formatDateTime(input: DateInput) {
  return formatDateTimeValue(input, {
    locale: currentLocale(),
    timeZone: usePlatformSettingsStore.getState().settings.general.timezone,
  })
}

export function formatTime(input: DateInput) {
  return formatTimeValue(input, {
    locale: currentLocale(),
    timeZone: usePlatformSettingsStore.getState().settings.general.timezone,
  })
}

export function formatDateInput(input: DateInput) {
  return formatDateInputValue(input, {
    timeZone: usePlatformSettingsStore.getState().settings.general.timezone,
  })
}

export function dateInputToIso(input: string, endOfDay = false) {
  return dateInputToIsoValue(input, endOfDay)
}

export function relativeTime(input: DateInput, now: number | Date = Date.now()) {
  return relativeTimeValue(input, now, currentLocale())
}

/* -------------------------------------------------------------------------- */
/* Strings & ids                                                               */
/* -------------------------------------------------------------------------- */

export function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function titleCase(input: string) {
  return input
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function truncate(input: string, max = 120) {
  if (input.length <= max) return input
  return `${input.slice(0, max).trimEnd()}…`
}

/** Human-friendly order number, matching the backend `order_number` column. */
export function generateOrderNumber() {
  const stamp = Date.now().toString().slice(-8)
  const rand = Math.floor(Math.random() * 900 + 100)
  return `SHP-${stamp}-${rand}`
}

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}

/* -------------------------------------------------------------------------- */
/* Arrays & misc                                                               */
/* -------------------------------------------------------------------------- */

export function unique<T>(items: T[]) {
  return Array.from(new Set(items))
}

export function groupBy<T, K extends string | number>(items: T[], key: (item: T) => K) {
  return items.reduce<Record<K, T[]>>(
    (acc, item) => {
      const k = key(item)
      ;(acc[k] ||= []).push(item)
      return acc
    },
    {} as Record<K, T[]>,
  )
}

export function sum(values: number[]) {
  return values.reduce((a, b) => a + b, 0)
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

/** Debounce for search inputs. */
export function debounce<T extends (...args: never[]) => void>(fn: T, delay = 300) {
  let timer: ReturnType<typeof setTimeout>
  return (...args: Parameters<T>) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), delay)
  }
}

/** Pause execution for a short UI transition. */
export function sleep(ms = 350) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

export function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)
}
