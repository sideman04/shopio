import { useAuthStore } from '@/context/authStore'
import { useCartStore } from '@/context/cartStore'
import { useWishlistStore } from '@/context/wishlistStore'
import { accountService, authService, cartService } from '@/services'
import { ApiError, api } from '@/services/apiClient'
import { LOCAL_DEMO } from '@/services/localDemo'

/**
 * One-time application bootstrap.
 *
 * Restores the cookie-backed session. Public data is fetched by the page that
 * needs it; signed-in account data is hydrated after the first render.
 */

let bootstrapPromise: Promise<void> | null = null
let bootstrapped = false
let sessionHeartbeatStarted = false

const SESSION_HEARTBEAT_MS = 5 * 60 * 1000
const SESSION_ACTIVE_WINDOW_MS = 15 * 60 * 1000

function installSessionHeartbeat() {
  if (sessionHeartbeatStarted || LOCAL_DEMO) return
  sessionHeartbeatStarted = true
  let lastActivityAt = Date.now()

  const recordActivity = () => {
    lastActivityAt = Date.now()
  }
  for (const event of ['pointerdown', 'keydown', 'touchstart', 'scroll']) {
    window.addEventListener(event, recordActivity, { passive: true })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') recordActivity()
  })

  window.setInterval(() => {
    if (
      !useAuthStore.getState().session
      || document.visibilityState !== 'visible'
      || Date.now() - lastActivityAt > SESSION_ACTIVE_WINDOW_MS
    ) {
      return
    }

    void api.get('/auth/me', { anonymous: true, timeout: 10_000 }).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) return
      console.warn('[session] Keepalive failed; the session will be checked again while active.')
    })
  }, SESSION_HEARTBEAT_MS)
}

async function run() {
  const user = await authService.me()

  if (user) {
    const hydrateAccount = () => {
      void Promise.allSettled([
        cartService.fetchCart(),
        cartService.fetchWishlist(),
        accountService.fetchAddresses(),
        accountService.fetchNotifications(),
      ]).then((results) => {
        const [cart, wishlist] = results
        if (cart.status === 'rejected') {
          useCartStore.getState().setHydration(
            'error',
            cart.reason instanceof Error ? cart.reason.message : 'Your cart could not be loaded.',
          )
        } else {
          useCartStore.getState().setHydration('ready')
        }
        if (wishlist.status === 'rejected') {
          useWishlistStore.getState().setHydration(
            'error',
            wishlist.reason instanceof Error ? wishlist.reason.message : 'Your wishlist could not be loaded.',
          )
        } else {
          useWishlistStore.getState().setHydration('ready')
        }
      })
    }

    window.setTimeout(hydrateAccount, 0)
  } else {
    useCartStore.getState().setServerBacked(false)
    useCartStore.getState().setHydration('ready')
    useWishlistStore.getState().setHydration('ready')
  }
}

export function bootstrap(): Promise<void> {
  if (bootstrapped) return Promise.resolve()
  installSessionHeartbeat()
  if (!bootstrapPromise) {
    bootstrapPromise = run()
      .catch(() => {
        // The storefront must remain usable when the API is unavailable; pages
        // render their own error/empty states.
      })
      .finally(() => {
        bootstrapped = true
        useAuthStore.getState().markInitialized()
      })
  }
  return bootstrapPromise
}

/** Test/dev helper: force the next call to bootstrap again. */
export function resetBootstrap() {
  bootstrapped = false
  bootstrapPromise = null
}

export function retryBootstrap(): Promise<void> {
  resetBootstrap()
  return bootstrap()
}
