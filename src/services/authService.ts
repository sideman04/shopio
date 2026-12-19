import type { AuthSession, User } from '@/types'
import { useAuthStore, type RegisterInput } from '@/context/authStore'
import { ApiError, api, errorMessage, setAuthToken } from './apiClient'
import { mapUser } from './mappers'
import { LOCAL_DEMO } from './localDemo'

/**
 * Authentication service.
 *
 * Talks to the real `/auth` API. The server owns credentials, hashing, rate
 * limiting and session revocation; nothing here validates a password locally.
 * A successful production sign-in sets an HttpOnly cookie. Local demo mode
 * uses an in-memory mock token.
 */

interface AuthPayload {
  user: User
  /** Present only in local demo mode; production sessions are cookie-only. */
  token?: string | null
  expiresAt?: string | null
  verificationRequired?: boolean
  verification_required?: boolean
}

export interface RegistrationResult {
  user: User
  session: AuthSession | null
  verificationRequired: boolean
}

const PENDING_VERIFICATION_EMAIL_KEY = 'ragize.pending-verification-email'
let sessionRestoreGeneration = 0

function invalidateSessionRestore(): void {
  sessionRestoreGeneration += 1
}

export interface LoginResult {
  session: AuthSession
  user: User
}

function applyAuthPayload(payload: AuthPayload): LoginResult {
  invalidateSessionRestore()
  const user = mapUser(payload.user as unknown as Record<string, unknown>)
  const demoToken = LOCAL_DEMO ? payload.token ?? null : null
  setAuthToken(demoToken)
  useAuthStore.getState().setSession(user, payload.expiresAt ?? null)
  const session = useAuthStore.getState().session
  if (!session) throw new Error('The server did not return a session.')
  return { session, user }
}

export async function login(email: string, password: string, remember = false): Promise<LoginResult> {
  const store = useAuthStore.getState()
  store.setLoading(true)
  store.clearError()

  try {
    const response = await api.post<AuthPayload>('/auth/login', { email, password, remember })
    return applyAuthPayload(response.data)
  } catch (error) {
    const message = errorMessage(error, 'Unable to sign in. Please try again.')
    useAuthStore.getState().setLoading(false)
    useAuthStore.getState().setError(message)
    throw error
  }
}


export async function register(input: RegisterInput): Promise<RegistrationResult> {
  const store = useAuthStore.getState()
  store.setLoading(true)
  store.clearError()

  try {
    const response = await api.post<AuthPayload>('/auth/register', {
      full_name: input.fullName,
      email: input.email,
      password: input.password,
      password_confirmation: input.passwordConfirmation,
      accept_terms: 1,
      referral_code: input.referralCode || null,
      phone: input.phone || null,
      store_name: input.storeName || null,
      store_description: input.storeDescription || null,
      business_category: input.businessCategory || null,
      contact_phone: input.storeName ? input.phone || null : null,
      region_id: input.regionId ?? null,
      city_id: input.cityId ?? null,
      address: input.address || null,
    })

    // Demo mode returns its mock token; production establishes a cookie session.
    const sessionCreated = LOCAL_DEMO
      ? Boolean(response.data?.token)
      : Boolean(response.data?.expiresAt)
    if (response.data?.user && sessionCreated) {
      const { user, session } = applyAuthPayload(response.data)
      return { user, session, verificationRequired: false }
    }

    // Email verification is required; no authenticated session exists yet.
    invalidateSessionRestore()
    setAuthToken(null)
    useAuthStore.getState().clearSession()

    if (!response.data?.user) {
      throw new Error('The server did not return the registered user.')
    }

    return {
      user: mapUser(response.data.user as unknown as Record<string, unknown>),
      session: null,
      verificationRequired:
        response.data.verificationRequired ?? response.data.verification_required ?? true,
    }
  } catch (error) {
    useAuthStore.getState().setError(
      errorMessage(error, 'We could not create your account.'),
    )
    throw error
  } finally {
    useAuthStore.getState().setLoading(false)
  }
}

export function rememberPendingVerificationEmail(email: string): void {
  try {
    window.sessionStorage.setItem(PENDING_VERIFICATION_EMAIL_KEY, email)
  } catch {
    // Navigation state still carries the address if session storage is unavailable.
  }
}

export function pendingVerificationEmail(): string {
  try {
    return window.sessionStorage.getItem(PENDING_VERIFICATION_EMAIL_KEY) ?? ''
  } catch {
    return ''
  }
}

export function clearPendingVerificationEmail(): void {
  try {
    window.sessionStorage.removeItem(PENDING_VERIFICATION_EMAIL_KEY)
  } catch {
    // The address is only a convenience for the current browser session.
  }
}

export async function logout() {
  invalidateSessionRestore()
  await useAuthStore.getState().logout()
}

/** Restore the cookie-backed session at application boot. */
export async function me(): Promise<User | null> {
  const restoreGeneration = sessionRestoreGeneration
  useAuthStore.getState().beginRestore()

  if (LOCAL_DEMO) {
    try {
      const response = await api.get<AuthPayload>('/auth/me', { anonymous: true })
      if (restoreGeneration !== sessionRestoreGeneration) {
        return currentUser()
      }
      if (!response.data) {
        useAuthStore.getState().clearSession()
        return null
      }
      const user = mapUser(response.data as unknown as Record<string, unknown>)
      useAuthStore.getState().setSession(user, null)
      return user
    } catch (error) {
      if (restoreGeneration !== sessionRestoreGeneration) {
        return currentUser()
      }
      if (error instanceof ApiError && error.status === 401) {
        useAuthStore.getState().clearSession()
      } else {
        useAuthStore.getState().setRestoreUnavailable(
          errorMessage(error, 'We could not check your session. Check your connection and try again.'),
        )
      }
      return null
    } finally {
      if (restoreGeneration === sessionRestoreGeneration) {
        useAuthStore.getState().markInitialized()
      }
    }
  }

  try {
    // The server-managed HttpOnly cookie is authoritative; the readable CSRF
    // cookie is not an authentication credential and has a deployment-specific name.
    const response = await api.get<Record<string, unknown>>('/auth/me', {
      anonymous: true,
      skipUnauthorizedHandler: true,
    })
    if (restoreGeneration !== sessionRestoreGeneration) {
      return currentUser()
    }
    const user = mapUser(response.data)
    useAuthStore.getState().setSession(user, null)
    return user
  } catch (error) {
    if (restoreGeneration !== sessionRestoreGeneration) {
      return currentUser()
    }
    if (error instanceof ApiError && error.status === 401) {
      useAuthStore.getState().clearSession()
    } else {
      useAuthStore.getState().setRestoreUnavailable(
        errorMessage(error, 'We could not check your session. Check your connection and try again.'),
      )
    }
    return null
  } finally {
    if (restoreGeneration === sessionRestoreGeneration) {
      useAuthStore.getState().markInitialized()
    }
  }
}

export async function updateProfile(patch: { fullName?: string; phone?: string | null }): Promise<User> {
  const response = await api.patch<Record<string, unknown>>('/customers/profile', {
    full_name: patch.fullName,
    phone: patch.phone,
  })
  const user = mapUser(response.data)
  useAuthStore.getState().setUser(user)
  return user
}

export async function requestPasswordReset(email: string) {
  const response = await api.post<null>('/auth/forgot-password', { email })
  return { email, message: response.message }
}

export async function resetPassword(token: string, password: string, passwordConfirmation: string) {
  invalidateSessionRestore()
  const response = await api.post<null>('/auth/reset-password', {
    token,
    password,
    password_confirmation: passwordConfirmation,
  })
  setAuthToken(null)
  useAuthStore.getState().clearSession()
  return { message: response.message }
}

export async function changePassword(
  currentPassword: string,
  password: string,
  passwordConfirmation: string,
) {
  const response = await api.post<null>('/auth/change-password', {
    current_password: currentPassword,
    password,
    password_confirmation: passwordConfirmation,
  })
  return { message: response.message }
}

export async function deleteAccount(password: string): Promise<{ message: string }> {
  const response = await api.post<null>('/auth/delete-account', {
    password,
    confirmation: 'DELETE',
  })
  setAuthToken(null)
  useAuthStore.getState().clearSession()
  return { message: response.message }
}

export async function verifyEmail(token: string) {
  const response = await api.post<Record<string, unknown>>('/auth/verify-email', { token })
  return mapUser(response.data)
}

export async function resendVerification(email: string) {
  const response = await api.post<null>('/auth/resend-verification', { email })
  return { message: response.message }
}

export function currentUser() {
  return useAuthStore.getState().session?.user ?? null
}

export function isAuthenticated() {
  return useAuthStore.getState().isAuthenticated()
}
