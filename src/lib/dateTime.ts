export type DateInput = string | number | Date

export interface DateTimeFormatOptions {
  locale?: string
  timeZone?: string
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DATE_TIME_PATTERN =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/i

function isValidDatePart(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth
}

export function parseDateTime(input: DateInput): Date | null {
  if (input instanceof Date) {
    const copy = new Date(input.getTime())
    return Number.isNaN(copy.getTime()) ? null : copy
  }

  if (typeof input === 'string') {
    if (DATE_ONLY_PATTERN.test(input)) {
      if (!isValidDatePart(input)) return null
      const date = new Date(`${input}T00:00:00Z`)
      return Number.isNaN(date.getTime()) ? null : date
    }

    const match = input.match(DATE_TIME_PATTERN)
    if (match) {
      const [, datePart, timePart, fraction = '', explicitZone = 'Z'] = match
      if (!isValidDatePart(datePart)) return null

      const [hour, minute, second] = timePart.split(':').map(Number)
      if (hour > 23 || minute > 59 || second > 59) return null

      const zone = explicitZone.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2')
      const date = new Date(`${datePart}T${timePart}${fraction}${zone}`)
      return Number.isNaN(date.getTime()) ? null : date
    }
  }

  const date = new Date(input)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDate(
  input: DateInput,
  style: 'short' | 'long' | 'time' = 'short',
  options: DateTimeFormatOptions = {},
) {
  const date = parseDateTime(input)
  if (!date) return '—'

  const dateOnly = typeof input === 'string' && DATE_ONLY_PATTERN.test(input)
  const timeZone = dateOnly ? 'UTC' : options.timeZone

  if (style === 'time') {
    return new Intl.DateTimeFormat(options.locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(date)
  }

  return new Intl.DateTimeFormat(options.locale, {
    dateStyle: style === 'long' ? 'long' : 'medium',
    timeZone,
  }).format(date)
}

export function formatDateTime(input: DateInput, options: DateTimeFormatOptions = {}) {
  const date = parseDateTime(input)
  if (!date) return '—'

  return new Intl.DateTimeFormat(options.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: options.timeZone,
  }).format(date)
}

export function formatTime(input: DateInput, options: DateTimeFormatOptions = {}) {
  const date = parseDateTime(input)
  if (!date) return '—'

  return new Intl.DateTimeFormat(options.locale, {
    timeStyle: 'short',
    timeZone: options.timeZone,
  }).format(date)
}

export function formatDateInput(input: DateInput, options: DateTimeFormatOptions = {}) {
  if (typeof input === 'string' && DATE_ONLY_PATTERN.test(input)) {
    return isValidDatePart(input) ? input : ''
  }

  const date = parseDateTime(input)
  if (!date) return ''

  const parts = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: options.timeZone,
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''

  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`
}

export function dateInputToIso(input: string, endOfDay = false) {
  const match = input.match(DATE_ONLY_PATTERN)
  if (!match || !isValidDatePart(input)) return null

  const [year, month, day] = input.split('-').map(Number)
  const date = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59)
    : new Date(year, month - 1, day)

  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function relativeTime(
  input: DateInput,
  now: number | Date = Date.now(),
  locale?: string,
) {
  const date = parseDateTime(input)
  if (!date) return '—'

  const nowMs = now instanceof Date ? now.getTime() : now
  if (!Number.isFinite(nowMs)) return '—'

  const difference = date.getTime() - nowMs
  if (Math.abs(difference) <= 5_000) {
    return locale?.startsWith('sw') ? 'Sasa hivi' : 'Just now'
  }

  const future = difference > 0
  const elapsed = Math.abs(difference)
  let unit: Intl.RelativeTimeFormatUnit = 'second'
  let unitMilliseconds = 1_000
  if (elapsed >= 31_536_000_000) {
    unit = 'year'
    unitMilliseconds = 31_536_000_000
  } else if (elapsed >= 2_592_000_000) {
    unit = 'month'
    unitMilliseconds = 2_592_000_000
  } else if (elapsed >= 86_400_000) {
    unit = 'day'
    unitMilliseconds = 86_400_000
  } else if (elapsed >= 3_600_000) {
    unit = 'hour'
    unitMilliseconds = 3_600_000
  } else if (elapsed >= 60_000) {
    unit = 'minute'
    unitMilliseconds = 60_000
  }
  const amount = Math.floor(elapsed / unitMilliseconds)
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })

  return formatter.format(future ? amount : -amount, unit)
}
