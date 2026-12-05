import { Link, useLocation } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { Button, Card, CardBody } from '@/components/ui'

interface VerifiedLocationState {
  email?: string
  seller?: boolean
}

export default function EmailVerifiedPage() {
  const location = useLocation()
  const state = location.state as VerifiedLocationState | null
  const seller = state?.seller === true

  return (
    <Card>
      <CardBody className="space-y-6 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success-600">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Email verified successfully</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">
            {state?.email ? (
              <>
                <span className="font-medium text-ink">{state.email}</span> is now verified. You can sign in to
                your Ragize account.
              </>
            ) : (
              'Your Ragize email address is now verified. You can sign in to continue.'
            )}
          </p>
        </div>
        {seller ? (
          <Button
            to="/login"
            fullWidth
            state={{ from: '/seller/verification', requiredRole: 'seller' }}
          >
            Continue to Business Verification
          </Button>
        ) : (
          <Button to="/login" fullWidth>
            Proceed to Login
          </Button>
        )}
        <p className="text-sm text-ink-500">
          Need help?{' '}
          <Link to="/contact" className="font-medium text-ink link-underline">
            Contact Ragize support
          </Link>
        </p>
      </CardBody>
    </Card>
  )
}
