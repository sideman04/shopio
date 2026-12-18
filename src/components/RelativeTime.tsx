import { useEffect, useState } from 'react'
import { cn, formatDateTime, parseDateTime, relativeTime, type DateInput } from '@/lib/utils'

interface RelativeTimeProps {
  value: DateInput
  className?: string
}

export function RelativeTime({ value, className }: RelativeTimeProps) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  const date = parseDateTime(value)

  return (
    <time
      dateTime={date?.toISOString()}
      title={formatDateTime(value)}
      className={cn(className)}
    >
      {relativeTime(value, now)}
    </time>
  )
}
