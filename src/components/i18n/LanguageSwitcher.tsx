import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { LANGUAGES, type AppLanguage } from '@/i18n'
import { useAppLanguage } from '@/i18n/useAppLanguage'

interface LanguageSwitcherProps {
  className?: string
  /** `compact` keeps the label hidden on narrow viewports. */
  variant?: 'default' | 'compact' | 'plain'
  align?: 'left' | 'right'
}

/**
 * Accessible language menu used in the storefront header and the dashboard
 * top bars. Changing the language never reloads the page or resets state.
 */
export function LanguageSwitcher({ className, variant = 'default', align = 'right' }: LanguageSwitcherProps) {
  const { t } = useTranslation()
  const { language, option, changeLanguage } = useAppLanguage()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(() => LANGUAGES.findIndex((item) => item.code === language))
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const menuId = useId()
  const labelId = useId()

  useEffect(() => {
    if (!open) return

    const onClickOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  useEffect(() => {
    if (open) {
      const index = LANGUAGES.findIndex((item) => item.code === language)
      setActiveIndex(index)
      window.setTimeout(() => optionRefs.current[index]?.focus(), 20)
    }
  }, [open, language])

  const choose = async (code: AppLanguage) => {
    setOpen(false)
    await changeLanguage(code)
    triggerRef.current?.focus()
  }

  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = (activeIndex + 1) % LANGUAGES.length
      setActiveIndex(next)
      optionRefs.current[next]?.focus()
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      const next = (activeIndex - 1 + LANGUAGES.length) % LANGUAGES.length
      setActiveIndex(next)
      optionRefs.current[next]?.focus()
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
      optionRefs.current[0]?.focus()
    }
    if (event.key === 'End') {
      event.preventDefault()
      const last = LANGUAGES.length - 1
      setActiveIndex(last)
      optionRefs.current[last]?.focus()
    }
  }

  const iconOnly = variant === 'plain'

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${t('language.menuLabel')}. ${t('language.current', { language: option.nativeLabel })}`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium text-ink transition-colors',
          'hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70',
          iconOnly ? 'h-10 w-10' : 'h-10 px-2.5',
          open && 'bg-ink-100',
        )}
      >
        {iconOnly ? (
          <Globe className="h-5 w-5" aria-hidden="true" />
        ) : (
          <span className="text-base leading-none" aria-hidden="true">{option.flag}</span>
        )}
        {!iconOnly && (
          <span className={cn('whitespace-nowrap', variant === 'compact' && 'hidden sm:inline')}>
            {option.nativeLabel}
          </span>
        )}
        {!iconOnly && (
          <ChevronDown
            className={cn('h-3.5 w-3.5 text-ink-400 transition-transform duration-200', open && 'rotate-180')}
            aria-hidden="true"
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="listbox"
            aria-labelledby={labelId}
            onKeyDown={onMenuKeyDown}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              'absolute z-[60] mt-2 w-60 overflow-hidden rounded-card border border-ink-200 bg-white p-1 shadow-lift',
              align === 'right' ? 'right-0' : 'left-0',
            )}
          >
            <p id={labelId} className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-ink-400">
              {t('language.selectAria')}
            </p>
            {LANGUAGES.map((item, index) => {
              const selected = item.code === language
              return (
                <button
                  key={item.code}
                  ref={(node) => { optionRefs.current[index] = node }}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  aria-label={t('language.optionAria', { language: item.nativeLabel })}
                  onClick={() => void choose(item.code)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                    'focus:outline-none focus-visible:bg-ink-50',
                    selected ? 'bg-ink-50 font-medium text-ink' : 'text-ink-700 hover:bg-ink-50',
                  )}
                >
                  <span className="text-lg leading-none" aria-hidden="true">{item.flag}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.nativeLabel}</span>
                    <span className="block text-xs font-normal text-ink-400">
                      {item.code === 'en' ? t('language.englishRegion') : t('language.kiswahiliRegion')}
                    </span>
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />}
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
