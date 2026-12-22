import { DEFAULT_PLATFORM_SETTINGS, usePlatformSettingsStore, type PlatformSettings } from '@/context/platformSettingsStore'
import { api } from './apiClient'

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

function parseSettings(value: unknown): PlatformSettings {
  const data = record(value)
  const general = record(data.general)
  const shipping = record(data.shipping)
  const payments = record(data.payments)
  const methods = Array.isArray(payments.methods)
    ? payments.methods.filter((method): method is string => method === 'Mobile Money')
    : []
  const provider = payments.provider === 'harakapay' && methods.length > 0 ? 'harakapay' : null

  return {
    general: {
      siteName: stringValue(general.siteName, DEFAULT_PLATFORM_SETTINGS.general.siteName),
      supportEmail: stringValue(general.supportEmail, DEFAULT_PLATFORM_SETTINGS.general.supportEmail),
      supportPhone: stringValue(general.supportPhone, DEFAULT_PLATFORM_SETTINGS.general.supportPhone),
      currency: 'TZS',
      timezone: stringValue(general.timezone, DEFAULT_PLATFORM_SETTINGS.general.timezone),
      country: /^[A-Z]{2}$/.test(stringValue(general.country, ''))
        ? stringValue(general.country, DEFAULT_PLATFORM_SETTINGS.general.country)
        : DEFAULT_PLATFORM_SETTINGS.general.country,
    },
    shipping: {
      freeShippingThreshold: numberValue(shipping.freeShippingThreshold, DEFAULT_PLATFORM_SETTINGS.shipping.freeShippingThreshold),
      flatShippingFee: numberValue(shipping.flatShippingFee, DEFAULT_PLATFORM_SETTINGS.shipping.flatShippingFee),
      vatRate: numberValue(shipping.vatRate, DEFAULT_PLATFORM_SETTINGS.shipping.vatRate),
      taxInclusive: typeof shipping.taxInclusive === 'boolean'
        ? shipping.taxInclusive
        : DEFAULT_PLATFORM_SETTINGS.shipping.taxInclusive,
      carrier: stringValue(shipping.carrier, DEFAULT_PLATFORM_SETTINGS.shipping.carrier),
    },
    payments: {
      provider,
      methods: provider ? methods : [],
    },
    maintenanceMode: data.maintenanceMode === true,
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const response = await api.get<unknown>('/storefront/settings', { anonymous: true })
  const settings = parseSettings(response.data)
  usePlatformSettingsStore.getState().setSettings(settings)
  return settings
}
