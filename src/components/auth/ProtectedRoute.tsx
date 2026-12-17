import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import type { RoleCode } from '@/types'
import { Alert, Button } from '@/components/ui'
import { Card } from '@/components/ui/Card'
import { homeRouteForRole, useActiveRole, useAuthStore } from '@/context/authStore'
import { retryBootstrap } from '@/app/bootstrap'

function SessionRestoreFailure() {
  const error = useAuthStore((s) => s.restoreError)
  const [retrying, setRetrying] = useState(false)

  async function retry() {
    setRetrying(true)
    try {
      await retryBootstrap()
    } finally {
      setRetrying(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <Card className="space-y-5 p-8 text-center">
        <div>
          <h1 className="text-lg font-semibold text-ink">We couldn’t check your session</h1>
          <p className="mt-2 text-sm text-ink-500">
            Your session has not been cleared. Check your connection and retry before signing in again.
          </p>
        </div>
        {error && <Alert tone="warning" title="Session check unavailable">{error}</Alert>}
        <Button type="button" onClick={() => void retry()} loading={retrying}>
          Retry session check
        </Button>
      </Card>
    </div>
  )
}

const ROLE_LABEL: Record<RoleCode, string> = {
  customer: 'customer account',
  seller: 'seller account',
  admin: 'administrator',
  super_admin: 'Super Administrator',
}

/**
 * Route guard for the three dashboards.
 *
 * Client-side routing convenience only. This hides pages from the wrong role
 * in the UI; it is not a security boundary. The PHP backend authenticates the
 * session and authorises every request server-side, so nothing here should be
 * treated as protecting data.
 */
export function ProtectedRoute({ role, children }: { role: RoleCode; children: React.ReactNode }) {
  const location = useLocation()
  const initialized = useAuthStore((s) => s.initialized)
  const restoreStatus = useAuthStore((s) => s.restoreStatus)
  const sessionExpired = useAuthStore((s) => s.sessionExpired)
  const authenticated = useAuthStore((s) => !!s.session)
  const user = useAuthStore((s) => s.session?.user ?? null)
  const activeRole = useActiveRole()
  const switchRole = useAuthStore((s) => s.switchRole)
  const hasRole = !!user?.roles.includes(role)

  // A user may hold several roles; keep the acting role in step with the area
  // they are viewing. Done in an effect so we never update the store mid-render.
  useEffect(() => {
    if (initialized && hasRole && activeRole !== role) switchRole(role)
  }, [initialized, hasRole, activeRole, role, switchRole])

  if (!initialized) {
    return <div className="px-4 py-10 text-center text-sm text-ink-500">Checking your session…</div>
  }

  if (!authenticated) {
    if (restoreStatus === 'unavailable') return <SessionRestoreFailure />
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname, requiredRole: role, sessionExpired }}
      />
    )
  }

  if (!hasRole) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Card className="p-8 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="text-lg font-semibold text-ink">This area needs a {ROLE_LABEL[role]}</h1>
          <p className="mt-2 text-sm text-ink-500">
            You are signed in as <span className="font-medium text-ink">{user?.email}</span>, which does not
            include the {role} role.
          </p>
          <div className="mt-6 flex flex-col items-center gap-3">
            {role === 'seller' && user?.roles.includes('customer') && (
              <Button to="/seller/register" variant="primary">
                Open a store
              </Button>
            )}
            <Button to={homeRouteForRole(activeRole)} variant={role === 'seller' ? 'outline' : 'primary'}>
              Go to my dashboard
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  return <>{children}</>
}

/** Convenience wrapper for pages that just need any signed-in user. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const initialized = useAuthStore((s) => s.initialized)
  const restoreStatus = useAuthStore((s) => s.restoreStatus)
  const sessionExpired = useAuthStore((s) => s.sessionExpired)
  const authenticated = useAuthStore((s) => !!s.session)
  if (!initialized) {
    return <div className="px-4 py-10 text-center text-sm text-ink-500">Checking your session…</div>
  }
  if (!authenticated) {
    if (restoreStatus === 'unavailable') return <SessionRestoreFailure />
    return <Navigate to="/login" replace state={{ from: location.pathname, sessionExpired }} />
  }
  return <>{children}</>
}
