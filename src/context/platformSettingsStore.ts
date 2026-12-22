import { create } from 'zustand'

export interface PlatformSettings {
  general: {
    siteName: string
    supportEmail: string
    supportPhone: string
    currency: 'TZS'
    timezone: string
    country: string
  }
  shipping: {
    freeShippingThreshold: number
    flatShippingFee: number
    vatRate: number
    taxInclusive: boolean
    carrier: string
  }
  payments: {
    provider: 'harakapay' | null
    methods: string[]
  }
  maintenanceMode: boolean
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  general: {
    siteName: 'RAGIZE',
    supportEmail: 'support@ragize.com',
    supportPhone: '+255 700 000 001',
    currency: 'TZS',
    timezone: 'Africa/Dar_es_Salaam',
    country: 'TZ',
  },
  shipping: {
    freeShippingThreshold: 150_000,
    flatShippingFee: 12_000,
    vatRate: 18,
    taxInclusive: true,
    carrier: 'RAGIZE Express',
  },
  payments: {
    provider: null,
    methods: [],
  },
  maintenanceMode: false,
}

interface PlatformSettingsState {
  settings: PlatformSettings
  loaded: boolean
  loadError: string | null
  setSettings: (settings: PlatformSettings) => void
  setLoadError: (message: string) => void
}

export const usePlatformSettingsStore = create<PlatformSettingsState>((set) => ({
  settings: DEFAULT_PLATFORM_SETTINGS,
  loaded: false,
  loadError: null,
  setSettings(settings) {
    set({ settings, loaded: true, loadError: null })
  },
  setLoadError(loadError) {
    set({ loaded: true, loadError })
  },
}))
