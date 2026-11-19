import { useAuthStore } from '@/context/authStore'
import { useCartStore } from '@/context/cartStore'
import { useWishlistStore } from '@/context/wishlistStore'
import { accountService, authService, cartService } from '@/services'

/**
 * One-time application bootstrap.
 *
 * Restores the cookie-backed session. Public data is fetched by the page that
 * needs it; signed-in account data is hydrated after the first render.
 */

let bootstrapPromise: Promise<void> | null = null
let bootstrapped = false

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
