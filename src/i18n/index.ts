import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en/translation.json'
import sw from './locales/sw/translation.json'
import enStorefront from './locales/en/storefront.json'
import swStorefront from './locales/sw/storefront.json'
import enCatalog from './locales/en/catalog.json'
import swCatalog from './locales/sw/catalog.json'
import enAccount from './locales/en/account.json'
import swAccount from './locales/sw/account.json'
import enSeller from './locales/en/seller.json'
import swSeller from './locales/sw/seller.json'
import enSeller2 from './locales/en/seller2.json'
import swSeller2 from './locales/sw/seller2.json'
import enAdmin from './locales/en/admin.json'
import swAdmin from './locales/sw/admin.json'
import enAdmin2 from './locales/en/admin2.json'
import swAdmin2 from './locales/sw/admin2.json'
import enLegal from './locales/en/legal.json'
import swLegal from './locales/sw/legal.json'

type TranslationTree = { [key: string]: string | TranslationTree }

/**
 * Merge domain resource files into the single `translation` namespace. Domain
 * fragments add or override keys while the shared base keeps its structure.
 */
function mergeResources(...sources: TranslationTree[]): TranslationTree {
  const result: TranslationTree = {}
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      const existing = result[key]
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        existing &&
        typeof existing === 'object'
      ) {
        result[key] = mergeResources(existing as TranslationTree, value)
      } else {
        result[key] = value
      }
    }
  }
  return result
}

const enResources = mergeResources(
  en as TranslationTree,
  enCatalog as TranslationTree,
  enStorefront as TranslationTree,
  enAccount as TranslationTree,
  enSeller as TranslationTree,
  enSeller2 as TranslationTree,
  enAdmin as TranslationTree,
  enAdmin2 as TranslationTree,
  enLegal as TranslationTree,
)
const swResources = mergeResources(
  sw as TranslationTree,
  swCatalog as TranslationTree,
  swStorefront as TranslationTree,
  swAccount as TranslationTree,
  swSeller as TranslationTree,
  swSeller2 as TranslationTree,
  swAdmin as TranslationTree,
  swAdmin2 as TranslationTree,
  swLegal as TranslationTree,
)

export type AppLanguage = 'en' | 'sw'

export interface LanguageOption {
  code: AppLanguage
  label: string
  nativeLabel: string
  region: string
  flag: string
  htmlLang: string
  intlLocale: string
}

export const LANGUAGES: LanguageOption[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    region: 'United Kingdom',
    flag: '🇬🇧',
    htmlLang: 'en',
    intlLocale: 'en-TZ',
  },
  {
    code: 'sw',
    label: 'Kiswahili',
    nativeLabel: 'Kiswahili',
    region: 'Tanzania',
    flag: '🇹🇿',
    htmlLang: 'sw',
    intlLocale: 'sw-TZ',
  },
]

export const LANGUAGE_STORAGE_KEY = 'shopio.language'
export const SUPPORTED_LANGUAGES = LANGUAGES.map((language) => language.code)

export function isAppLanguage(value: unknown): value is AppLanguage {
  return value === 'en' || value === 'sw'
}

/** Read the saved preference, ignoring unavailable or corrupted values. */
export function getStoredLanguage(): AppLanguage | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
    return isAppLanguage(stored) ? stored : null
  } catch {
    return null
  }
}

export function hasLanguagePreference(): boolean {
  return getStoredLanguage() !== null
}

export function languageOption(code: string | undefined): LanguageOption {
  return LANGUAGES.find((language) => language.code === code) ?? LANGUAGES[0]
}

/** Locale used for Intl number/date formatting. */
export function currentLocale(): string {
  return languageOption(i18n.resolvedLanguage ?? i18n.language).intlLocale
}

function applyDocumentLanguage(code: string) {
  if (typeof document === 'undefined') return
  const option = languageOption(code)
  document.documentElement.lang = option.htmlLang
  document.documentElement.dir = 'ltr'
  document.documentElement.dataset.language = option.code
}

/** Keep the page title and description in the active language. */
function applyDocumentMetadata() {
  if (typeof document === 'undefined' || !i18n.isInitialized) return
  if (document.documentElement.dataset.routeSeoManaged === 'true') return
  document.title = i18n.t('app.documentTitle')
  const description = document.querySelector('meta[name="description"]')
  if (description) description.setAttribute('content', i18n.t('app.metaDescription'))
}

/** Persist a language and apply it without a page reload. */
export async function setAppLanguage(code: AppLanguage): Promise<void> {
  await i18n.changeLanguage(code)
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code)
  } catch {
    // Private browsing or a full storage quota: the in-memory language still
    // applies for this visit.
  }
  applyDocumentLanguage(code)
}

export function clearAppLanguage(): void {
  try {
    window.localStorage.removeItem(LANGUAGE_STORAGE_KEY)
  } catch {
    // Ignore storage failures.
  }
}

const initialLanguage = getStoredLanguage() ?? 'en'

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: enResources as unknown as typeof en },
    sw: { translation: swResources as unknown as typeof sw },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  supportedLngs: SUPPORTED_LANGUAGES,
  interpolation: { escapeValue: false },
  returnNull: false,
  react: { useSuspense: false },
}).then(() => {
  applyDocumentMetadata()
})

// Keep the document metadata in sync from the very first paint. This also
// makes the correct language available to screen readers immediately.
applyDocumentLanguage(initialLanguage)
i18n.on('languageChanged', (language) => {
  applyDocumentLanguage(language)
  applyDocumentMetadata()
})

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
  }
}

export default i18n
