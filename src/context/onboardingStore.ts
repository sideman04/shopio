import { create } from 'zustand'
import { hasLanguagePreference } from '@/i18n'
import { readCookieConsent } from '@/services/cookieConsentService'
import { useInstallStore } from './installStore'

export type OnboardingModal = 'language' | 'cookie' | 'cookie-preferences' | 'pwa' | null

const PROGRESS_KEY = 'shopio:onboarding-progress'
const PWA_DISMISS_KEY = 'shopio:pwa-install-dismissed-until'

function isPwaCoolingDown(): boolean {
  try {
    const until = Number(window.localStorage.getItem(PWA_DISMISS_KEY) ?? 0)
    return Number.isFinite(until) && Date.now() < until
  } catch {
    return false
  }
}

interface OnboardingProgress {
  activeSeconds: number
  pageViews: string[]
  pwaCooldownUntil?: number
}

function readProgress(): OnboardingProgress {
  if (typeof window === 'undefined') return { activeSeconds: 0, pageViews: [] }
  try {
    const value = JSON.parse(window.sessionStorage.getItem(PROGRESS_KEY) ?? '{}') as Partial<OnboardingProgress>
    return {
      activeSeconds: Number.isFinite(value.activeSeconds) ? Math.max(0, Number(value.activeSeconds)) : 0,
      pageViews: Array.isArray(value.pageViews) ? value.pageViews.filter((item): item is string => typeof item === 'string') : [],
      pwaCooldownUntil: typeof value.pwaCooldownUntil === 'number' ? value.pwaCooldownUntil : undefined,
    }
  } catch {
    return { activeSeconds: 0, pageViews: [] }
  }
}

function saveProgress(progress: OnboardingProgress) {
  try {
    window.sessionStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
  } catch {
    // Onboarding remains functional if session storage is unavailable.
  }
}

interface OnboardingState {
  activeModal: OnboardingModal
  activeSeconds: number
  pageViews: string[]
  manualCookiePreferences: boolean
  recordPageView: (path: string) => void
  tickActiveSecond: () => void
  completeLanguage: () => void
  completeCookie: () => void
  openCookiePreferences: () => void
  closeCookiePreferences: () => void
  openPwa: () => void
  dismissPwa: () => void
  evaluate: () => void
  initialize: () => void
}

const progress = readProgress()

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  activeModal: null,
  activeSeconds: progress.activeSeconds,
  pageViews: progress.pageViews,
  manualCookiePreferences: false,

  initialize: () => {
    get().evaluate()
  },

  recordPageView: (path) => {
    const normalized = path === '/' ? '/' : path.split('?')[0].split('#')[0]
    const current = get()
    if (current.pageViews.includes(normalized)) return
    const pageViews = [...current.pageViews, normalized]
    set({ pageViews })
    saveProgress({ activeSeconds: current.activeSeconds, pageViews, pwaCooldownUntil: readProgress().pwaCooldownUntil })
    get().evaluate()
  },

  tickActiveSecond: () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    const current = get()
    const activeSeconds = current.activeSeconds + 1
    set({ activeSeconds })
    saveProgress({ activeSeconds, pageViews: current.pageViews, pwaCooldownUntil: readProgress().pwaCooldownUntil })
    get().evaluate()
  },

  completeLanguage: () => {
    set({ activeModal: null })
    get().evaluate()
  },

  completeCookie: () => {
    set({ activeModal: null, manualCookiePreferences: false })
    get().evaluate()
  },

  openCookiePreferences: () => {
    set({ activeModal: 'cookie-preferences', manualCookiePreferences: true })
  },

  closeCookiePreferences: () => {
    set({ activeModal: null, manualCookiePreferences: false })
    get().evaluate()
  },

  openPwa: () => {
    const install = useInstallStore.getState()
    if (install.isStandalone) return

    install.show()
    set({ activeModal: 'pwa', manualCookiePreferences: false })
  },

  dismissPwa: () => {
    const pwaCooldownUntil = Date.now() + 7 * 24 * 60 * 60 * 1000
    try {
      window.localStorage.setItem(PWA_DISMISS_KEY, String(pwaCooldownUntil))
    } catch {
      // Session progress still prevents immediate repetition.
    }
    saveProgress({ activeSeconds: get().activeSeconds, pageViews: get().pageViews, pwaCooldownUntil })
    set({ activeModal: null })
  },

  evaluate: () => {
    const current = get()
    if (current.manualCookiePreferences || current.activeModal === 'cookie-preferences') return

    if (!hasLanguagePreference()) {
      if (current.activeModal !== 'language') set({ activeModal: 'language' })
      return
    }

    if (!readCookieConsent() && (current.pageViews.length >= 2 || current.activeSeconds >= 30)) {
      if (current.activeModal !== 'cookie') set({ activeModal: 'cookie' })
      return
    }

    if (current.activeModal === 'language' || current.activeModal === 'cookie') {
      set({ activeModal: null })
    }

    const consent = readCookieConsent()
    const install = useInstallStore.getState()
    if (
      consent &&
      current.pageViews.length >= 3 &&
      current.activeSeconds >= 90 &&
      !install.isStandalone &&
      !install.visible &&
      !isPwaCoolingDown() &&
      (install.canInstall || install.isIos)
    ) {
      set({ activeModal: 'pwa' })
      return
    }

  },
}))
