import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Check, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { Logo } from '@/components/navigation/Logo'
import { Button } from '@/components/ui/Button'
import { LANGUAGES, setAppLanguage, type AppLanguage } from '@/i18n'
import { useOnboardingStore } from '@/context/onboardingStore'

/** The first-visit language chooser. Returning shoppers never see it. */
export function LanguageGate() {
  const { t } = useTranslation()
  const needed = useOnboardingStore((state) => state.activeModal === 'language')
  const completeLanguage = useOnboardingStore((state) => state.completeLanguage)
  const [selected, setSelected] = useState<AppLanguage>(() => {
    if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('sw')) return 'sw'
    return 'en'
  })
  const [saving, setSaving] = useState(false)
  const shouldReduceMotion = useReducedMotion()
  const firstOptionRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (needed) firstOptionRef.current?.focus()
  }, [needed])

  // Keep keyboard focus inside the dialog and stop the page behind it from
  // scrolling while a first-time visitor chooses a language.
  useEffect(() => {
    if (!needed) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [needed])

  if (!needed) return null

  const onDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    if (!focusable || focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const continueIn = async (language: AppLanguage) => {
    setSaving(true)
    try {
      await setAppLanguage(language)
      completeLanguage()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      ref={dialogRef}
      onKeyDown={onDialogKeyDown}
      className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-ink/55 p-4 backdrop-blur-sm"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="language-gate-title"
        aria-describedby="language-gate-description"
        initial={shouldReduceMotion ? false : { opacity: 0, y: 16, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="form-animations relative w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-lift"
      >
        <div className="border-b border-ink-100 bg-sand-50 px-6 pb-5 pt-7 text-center sm:px-9 sm:pt-8">
          <div className="flex justify-center">
            <Logo />
          </div>
          <div className="mx-auto mt-3 inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-500">
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            {t('language.chooseLanguage')}
          </div>
          <h1 id="language-gate-title" className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-[28px]">
            {t('language.welcomeTitle')}
          </h1>
          <p id="language-gate-description" className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-500">
            {t('language.welcomeDescription')}
          </p>
        </div>

        <div className="px-6 py-6 sm:px-9 sm:py-7">
          <div role="radiogroup" aria-label={t('language.selectAria')} className="grid gap-3 sm:grid-cols-2">
            {LANGUAGES.map((language, index) => {
              const isSelected = selected === language.code
              return (
                <button
                  key={language.code}
                  ref={index === 0 ? firstOptionRef : undefined}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelected(language.code)}
                  className={cn(
                    'group relative flex items-center gap-3 rounded-xl border p-4 text-left transition-all duration-200',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 focus-visible:ring-offset-2',
                    isSelected
                      ? 'border-ink bg-ink text-white shadow-card'
                      : 'border-ink-200 bg-white text-ink hover:-translate-y-0.5 hover:border-ink-400 hover:shadow-card',
                  )}
                >
                  <span className="text-2xl leading-none" aria-hidden="true">{language.flag}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{language.nativeLabel}</span>
                    <span className={cn('block text-xs', isSelected ? 'text-white/70' : 'text-ink-500')}>
                      {language.code === 'en' ? t('language.englishRegion') : t('language.kiswahiliRegion')}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                      isSelected ? 'border-white bg-white text-ink' : 'border-ink-300 text-transparent',
                    )}
                  >
                    <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                  </span>
                </button>
              )
            })}
          </div>

          <Button
            type="button"
            size="lg"
            fullWidth
            loading={saving}
            className="mt-5"
            onClick={() => void continueIn(selected)}
          >
            {t('language.continue')}
          </Button>
          <p className="mt-3 text-center text-xs text-ink-400">{t('language.saved')}</p>
        </div>
      </motion.div>
    </div>
  )
}
