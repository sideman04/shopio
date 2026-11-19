import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  languageOption,
  setAppLanguage,
  type AppLanguage,
  type LanguageOption,
} from './index'

export interface AppLanguageState {
  /** Currently active language code. */
  language: AppLanguage
  /** Metadata for the active language. */
  option: LanguageOption
  /** Whether the interface is currently switching languages. */
  changing: boolean
  /** Change the language and persist it. */
  changeLanguage: (code: AppLanguage) => Promise<void>
}

/**
 * Single access point for language state. Kept deliberately small so every
 * component uses the same persistence and document-metadata behaviour.
 */
export function useAppLanguage(): AppLanguageState {
  const { i18n } = useTranslation()
  const [changing, setChanging] = useState(false)
  const language = languageOption(i18n.resolvedLanguage ?? i18n.language).code

  const changeLanguage = useCallback(async (code: AppLanguage) => {
    if (code === language) return
    setChanging(true)
    try {
      await setAppLanguage(code)
    } finally {
      setChanging(false)
    }
  }, [language])

  return {
    language,
    option: languageOption(language),
    changing,
    changeLanguage,
  }
}
