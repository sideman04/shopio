import { useTranslation } from 'react-i18next'
import { motion, useReducedMotion } from 'motion/react'
import { Logo } from '@/components/navigation/Logo'

export function BrandLoader({ label }: { label?: string }) {
  const { t } = useTranslation()
  const shouldReduceMotion = useReducedMotion()

  return (
    <div
      className="flex min-h-[42vh] flex-col items-center justify-center bg-white px-6"
      role="status"
      aria-live="polite"
    >
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      >
        <Logo className="pointer-events-none" />
      </motion.div>
      <div className="mt-2 h-1 w-24 overflow-hidden rounded-full bg-sand-100">
        <motion.span
          className="block h-full w-1/2 rounded-full bg-gold-500"
          initial={{ x: '-110%' }}
          animate={shouldReduceMotion ? { x: 0 } : { x: ['-110%', '210%'] }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>
      <span className="sr-only">{label ?? t('common.labels.loadingPage')}</span>
    </div>
  )
}
