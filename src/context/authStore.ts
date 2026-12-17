import { create } from 'zustand'
import type { AuthSession, RoleCode, User } from '@/types'
import { ApiError, api, onUnauthorized, setAuthToken } from '@/services/apiClient'
import { useAccountStore } from './accountStore'
import { useCartStore } from './cartStore'
import { useOrderStore } from './orderStore'
import { usePeopleStore } from './peopleStore'
import { useSystemStore } from './systemStore'
import { useWishlistStore } from './wishlistStore'

/**
 * Authentication store.
 *
 * The authoritative session lives in an HttpOnly cookie managed by the PHP API.
 * This store only mirrors the current user for rendering and route guards.
 * Production authentication is cookie-only; the demo token exists only in
 * memory and is never written to localStorage or sessionStorage.
 */

interface AuthState {
  session: AuthSession | null
  /** Role currently being exercised (a user may hold several roles). */
  actingRole: RoleCode | null
  loading: boolean
  error: string | null
  /** True once the cookie session has been checked at boot. */
  initialized: boolean
  restoreStatus: 'pending' | 'authenticated' | 'unauthenticated' | 'unavailable'
  restoreError: string | null
  sessionExpired: boolean
  setSession: (user: User, expiresAt?: string | null) => void
  setUser: (user: User) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  clearSession: () => void
  markSessionExpired: () => void
  setRestoreUnavailable: (message: string) => void
  beginRestore: () => void
  logout: () => Promise<void>
  switchRole: (role: RoleCode) => void
  updateProfile: (patch: Partial<User>) => void
  clearError: () => void
  markInitialized: () => void
  isAuthenticated: () => boolean
}

export interface RegisterInput {
  fullName: string
  email: string
  password: string
  passwordConfirmation: string
  acceptTerms: boolean
  phone?: string
  /** Optional — when present the backend also creates a seller store. */
  storeName?: string
  storeDescription?: string
  businessCategory?: string
  regionId?: number | null
  cityId?: number | null
  address?: string
  referralCode?: string
}

const DEFAULT_TTL = 1000 * 60 * 60 * 8

function expiresToMs(value: string | null | undefined): number {
  if (!value) return Date.now() + DEFAULT_TTL
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : Date.now() + DEFAULT_TTL
}

function clearUserScopedData() {
  useCartStore.getState().clear()
  useWishlistStore.getState().clear()
  useAccountStore.getState().setAddresses([])
  useSystemStore.getState().setNotifications([])
  useOrderStore.getState().setOrders([])
  usePeopleStore.getState().setSellers([])
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  actingRole: null,
  loading: false,
  error: null,
  initialized: false,
  restoreStatus: 'pending',
  restoreError: null,
  sessionExpired: false,

  setSession(user, expiresAt = null) {
    set({
      session: {
        user,
        expiresAt: expiresToMs(expiresAt),
      },
      actingRole: user.roles[0] ?? null,
      loading: false,
      error: null,
      initialized: true,
      restoreStatus: 'authenticated',
      restoreError: null,
      sessionExpired: false,
    })
  },

  setUser(user) {
    const { session } = get()
    if (!session) return
    set({ session: { ...session, user }, actingRole: get().actingRole ?? user.roles[0] ?? null })
  },

  setLoading(loading) {
    set({ loading })
  },

  setError(error) {
    set({ error })
  },

  clearSession() {
    setAuthToken(null)
    set({
      session: null,
      actingRole: null,
      loading: false,
      error: null,
      initialized: true,
      restoreStatus: 'unauthenticated',
      restoreError: null,
      sessionExpired: false,
    })
  },

  markSessionExpired() {
    setAuthToken(null)
    set({
      session: null,
      actingRole: null,
      loading: false,
      error: null,
      initialized: true,
      restoreStatus: 'unauthenticated',
      restoreError: null,
      sessionExpired: true,
    })
    clearUserScopedData()
  },

  setRestoreUnavailable(message) {
    set({
      initialized: true,
      restoreStatus: 'unavailable',
      restoreError: message,
    })
  },

  beginRestore() {
    set({
      initialized: false,
      restoreStatus: 'pending',
      restoreError: null,
    })
  },

  async logout() {
    try {
      await api.post<null>('/auth/logout')
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) {
        throw error
      }
    }
    get().clearSession()
    clearUserScopedData()
  },

  switchRole(role) {
    const { session } = get()
    if (!session?.user.roles.includes(role)) return
    set({ actingRole: role })
  },

  updateProfile(patch) {
    const { session } = get()
    if (!session) return
    set({ session: { ...session, user: { ...session.user, ...patch } } })
  },

  clearError() {
    set({ error: null })
  },

  markInitialized() {
    set((state) => ({
      initialized: true,
      restoreStatus: state.restoreStatus === 'pending' ? 'unavailable' : state.restoreStatus,
      restoreError:
        state.restoreStatus === 'pending'
          ? 'We could not confirm your session. Check your connection and try again.'
          : state.restoreError,
    }))
  },

  isAuthenticated() {
    return get().session !== null
  },
}))

// A 401 from any protected endpoint means the server-side session expired or was
// revoked. Drop the mirrored session so the UI can redirect to sign-in.
onUnauthorized(() => {
  useAuthStore.getState().markSessionExpired()
})

/* -------------------------------------------------------------------------- */
/* Selectors & helpers                                                         */
/* -------------------------------------------------------------------------- */

export function useCurrentUser() {
  return useAuthStore((s) => s.session?.user ?? null)
}

/** The role the user is currently acting as (defaults to their first role). */
export function useActiveRole(): RoleCode | null {
  return useAuthStore((s) => s.actingRole ?? s.session?.user.roles[0] ?? null)
}

export function useIsAuthenticated() {
  return useAuthStore((s) => !!s.session)
}

/** Landing route for a given role after login. */
export function homeRouteForRole(role: RoleCode | null) {
  switch (role) {
    case 'super_admin':
      return '/super-admin'
    case 'admin':
      return '/admin'
    case 'seller':
      return '/seller/dashboard'
    case 'customer':
      return '/account'
    default:
      return '/'
  }
}

/** Seller profile id attached to the signed-in account, if any. */
export function useActingSellerId() {
  return useAuthStore((s) => s.session?.user.sellerId ?? null)
}
