import { useEffect, useState } from 'react'
import i18n, { languageOption } from '@/i18n'

/**
 * Politely announces language changes to screen-reader users. It is mounted
 * once near the application root and renders a visually hidden live region.
 */
export function LanguageAnnouncer() {
  const [message, setMessage] = useState('')

  useEffect(() => {
    let mounted = true
    const onChange = (language: string) => {
      if (!mounted) return
      const option = languageOption(language)
      setMessage(
        i18n.t('language.changed', {
          language: option.nativeLabel,
          defaultValue: 'Language changed',
        }),
      )
    }
    i18n.on('languageChanged', onChange)
    return () => {
      mounted = false
      i18n.off('languageChanged', onChange)
    }
  }, [])

  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  )
}
