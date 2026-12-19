import { Link } from 'react-router-dom'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { cn, formatPercent } from '@/lib/utils'

interface StatCardProps {
  label: string
  value: string
  /** Percentage change vs the previous period. Omit to hide the delta. */
  change?: number
  /** Set true when a decrease is the desirable direction (e.g. refunds). */
  invertTrend?: boolean
  icon?: React.ReactNode
  hint?: string
  to?: string
  className?: string
  loading?: boolean
}

/**
 * Headline metric tile used across all three dashboards. Deliberately plain —
 * no gradients — to match the RAGIZE visual language.
 */
export function StatCard({
  label,
  value,
  change,
  invertTrend,
  icon,
  hint,
  to,
  className,
  loading,
}: StatCardProps) {
  const positive = change != null && change >= 0
  const good = invertTrend ? !positive : positive
  const shouldReduceMotion = useReducedMotion()

  const content = (
    <>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-medium text-ink-500">{label}</p>
        {icon && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold-50 text-gold-700 sm:h-9 sm:w-9">
            {icon}
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-3 h-8 w-24 max-w-full skeleton rounded-md sm:w-28" aria-hidden="true" />
      ) : (
        <p className="mt-2.5 min-w-0 break-words text-xl font-bold leading-tight tracking-tight text-ink sm:mt-3 sm:text-2xl">{value}</p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {change != null && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-medium',
              good ? 'bg-success-50 text-success-700' : 'bg-danger-50 text-danger-700',
            )}
          >
            {positive ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {formatPercent(Math.abs(change))}
          </span>
        )}
        {hint && <span className="min-w-0 break-words text-ink-500">{hint}</span>}
      </div>
    </>
  )

  return (
    <motion.div
      className={cn(
        'min-w-0 rounded-card border border-ink-200 bg-white shadow-card',
        to ? 'p-0 transition-colors hover:border-ink-400' : 'p-4 sm:p-5',
        className,
      )}
      initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
    >
      {to ? (
        <Link
          to={to}
          className="block rounded-[inherit] p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink/70 sm:p-5"
        >
          {content}
        </Link>
      ) : (
        content
      )}
    </motion.div>
  )
}
