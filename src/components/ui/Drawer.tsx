import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '@/lib/utils'
import { Button } from './Button'
import { useOverlay, Modal } from './Modal'

interface DrawerProps {
  open: boolean
  onClose: () => void
  title?: string
  description?: string
  children?: React.ReactNode
  footer?: React.ReactNode
  side?: 'left' | 'right' | 'bottom'
  width?: 'sm' | 'md' | 'lg'
  className?: string
}

const WIDTHS = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-lg' } as const

/**
 * Slide-over panel. Used for the mobile navigation, the mobile filter drawer
 * and any secondary task that should not steal the whole screen.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  side = 'right',
  width = 'md',
  className,
}: DrawerProps) {
  const { t } = useTranslation()
  const panelRef = useOverlay(open, onClose)

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[70] flex"
          initial="hidden"
          animate="visible"
          exit="hidden"
          variants={{
            hidden: { opacity: 0 },
            visible: { opacity: 1 },
          }}
        >
          <motion.div
            className="absolute inset-0 bg-ink/50"
            variants={{ hidden: { opacity: 0 }, visible: { opacity: 1 } }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            initial={
              side === 'right' ? { x: '100%' } : side === 'left' ? { x: '-100%' } : { y: '100%' }
            }
            animate={side === 'bottom' ? { y: 0 } : { x: 0 }}
            exit={
              side === 'right' ? { x: '100%' } : side === 'left' ? { x: '-100%' } : { y: '100%' }
            }
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              'relative z-10 flex h-full w-full flex-col bg-white shadow-lift',
              side === 'right' && cn('ml-auto', WIDTHS[width]),
              side === 'left' && cn('mr-auto', WIDTHS[width]),
              side === 'bottom' && 'mt-auto h-auto max-h-[85vh] w-full rounded-t-2xl',
              className,
            )}
          >
            <div className="flex items-start justify-between gap-4 border-b border-ink-200 px-4 py-3.5 sm:px-5 sm:py-4">
              <div>
                {title && <h2 className="text-base font-semibold text-ink">{title}</h2>}
                {description && <p className="mt-0.5 text-sm text-ink-500">{description}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.aria.closePanel')}
                className="-mr-1 inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-500 transition hover:bg-ink-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="nice-scroll flex-1 overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5">{children}</div>

            {footer && (
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink-200 bg-ink-50/50 px-5 py-4">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/* -------------------------------------------------------------------------- */
/* Confirm dialog                                                              */
/* -------------------------------------------------------------------------- */

export interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
  loading?: boolean
  children?: React.ReactNode
}

/**
 * Confirmation dialog for destructive or irreversible actions. Always used
 * before deletes, suspensions, rejections and status changes that affect data.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'default',
  loading,
  children,
}: ConfirmDialogProps) {
  const { t } = useTranslation()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {cancelLabel ?? t('common.actions.cancel')}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} data-autofocus>
            {confirmLabel ?? t('common.actions.confirm')}
          </Button>
        </>
      }
    >
      {children ?? (
        <p className="text-sm text-ink-600">
          {t('common.confirm.cannotUndo')}
        </p>
      )}
    </Modal>
  )
}
