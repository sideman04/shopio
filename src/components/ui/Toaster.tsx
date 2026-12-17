import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToastStore, type ToastVariant } from '@/context/uiStore'

const VARIANTS: Record<ToastVariant, { icon: React.ReactNode; accent: string }> = {
  success: { icon: <CheckCircle2 className="h-5 w-5 text-success-600" />, accent: 'border-l-success-600' },
  error: { icon: <AlertCircle className="h-5 w-5 text-danger-600" />, accent: 'border-l-danger-600' },
  info: { icon: <Info className="h-5 w-5 text-info-600" />, accent: 'border-l-info-600' },
  warning: { icon: <TriangleAlert className="h-5 w-5 text-gold-600" />, accent: 'border-l-gold-500' },
}

/**
 * Global toast viewport. Mounted once in the app shell; anything can push a
 * toast through `useToastStore` or the imperative `toast` helper.
 */
export function Toaster() {
  const { t } = useTranslation()
  const toasts = useToastStore((s) => s.toasts)
  const dismiss = useToastStore((s) => s.dismiss)

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex flex-col items-center gap-2 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-0 sm:top-0 sm:bottom-auto sm:items-end sm:p-4"
      role="region"
      aria-label={t('common.aria.notifications')}
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const config = VARIANTS[toast.variant]
          return (
            <motion.div
              key={toast.id}
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card border border-ink-200 border-l-4 bg-white p-3.5 shadow-lift',
                config.accent,
              )}
            >
              <span className="mt-0.5 shrink-0">{config.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{toast.title}</p>
                {toast.description && <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{toast.description}</p>}
                {toast.action && (
                  <Link
                    to={toast.action.href}
                    onClick={() => dismiss(toast.id)}
                    className="mt-1.5 inline-block text-xs font-semibold text-ink underline underline-offset-2"
                  >
                    {toast.action.label}
                  </Link>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label={t('common.aria.dismissNotification')}
                className="shrink-0 rounded p-1 text-ink-400 transition hover:bg-ink-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>,
    document.body,
  )
}
