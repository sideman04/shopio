import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { Alert, Button, Card, CardBody, Input } from '@/components/ui'
import { authService, clearPendingVerificationEmail, pendingVerificationEmail } from '@/services'
import { errorMessage } from '@/services/apiClient'
import { isEmail } from '@/lib/utils'

interface VerificationLocationState {
  email?: string
}

const RESEND_COOLDOWN_SECONDS = 60

function cooldownStorageKey(email: string, seller: boolean): string {
  return `ragize.verification-resend:${seller ? 'seller' : 'customer'}:${email.toLowerCase()}`
}

function remainingCooldown(email: string, seller: boolean): number {
  if (!email || typeof window === 'undefined') return 0
  try {
    const retryAt = Number(window.sessionStorage.getItem(cooldownStorageKey(email, seller)) ?? 0)
    return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
  } catch {
    return 0
  }
}

export default function VerifyEmailPage({ seller = false }: { seller?: boolean }) {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const token = searchParams.get('token')
  const routeEmail = (location.state as VerificationLocationState | null)?.email
  const [email, setEmail] = useState(() => routeEmail || pendingVerificationEmail())
  const [emailInput, setEmailInput] = useState('')
  const [verificationStatus, setVerificationStatus] = useState<'idle' | 'loading' | 'error'>(
    token ? 'loading' : 'idle',
  )
  const [verificationError, setVerificationError] = useState<string | null>(null)
  const [resending, setResending] = useState(false)
  const [resendFeedback, setResendFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)
  const [cooldown, setCooldown] = useState(() => remainingCooldown(routeEmail || pendingVerificationEmail(), seller))
  const verificationRequest = useRef<{ token: string; promise: ReturnType<typeof authService.verifyEmail> } | null>(
    null,
  )
  const displayEmail = email || emailInput

  useEffect(() => {
    if (!token) return

    let active = true
    setVerificationStatus('loading')
    setVerificationError(null)
    const request =
      verificationRequest.current?.token === token
        ? verificationRequest.current.promise
        : authService.verifyEmail(token)
    verificationRequest.current = { token, promise: request }

    void request
      .then((user) => {
        if (!active) return
        clearPendingVerificationEmail()
        navigate('/email-verified', {
          replace: true,
          state: { email: user.email || email, seller },
        })
      })
      .catch((error: unknown) => {
        if (!active) return
        setVerificationError(
          errorMessage(error, 'This verification link is invalid or has expired. Request a new email below.'),
        )
        setVerificationStatus('error')
      })

    return () => {
      active = false
    }
  }, [email, navigate, seller, token])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((value) => Math.max(0, value - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown > 0])

  async function resendVerification(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setResendFeedback(null)
    const requestedEmail = email || emailInput.trim()
    if (!isEmail(requestedEmail)) {
      setResendFeedback({ tone: 'danger', text: 'Enter a valid email address to request another link.' })
      return
    }
    if (cooldown > 0 || resending) return

    setResending(true)
    try {
      await authService.resendVerification(requestedEmail)
      setEmail(requestedEmail)
      setResendFeedback({
        tone: 'success',
        text: 'If this address has an unverified Ragize account, a new verification email has been sent.',
      })
      const retryAt = Date.now() + RESEND_COOLDOWN_SECONDS * 1000
      try {
        window.sessionStorage.setItem(cooldownStorageKey(requestedEmail, seller), String(retryAt))
      } catch {
        // The server also rate-limits resends; this storage only preserves the UI timer.
      }
      setCooldown(RESEND_COOLDOWN_SECONDS)
    } catch (error) {
      setResendFeedback({
        tone: 'danger',
        text: errorMessage(error, 'We could not send another verification email. Please try again later.'),
      })
    } finally {
      setResending(false)
    }
  }

  return (
    <Card>
      <CardBody className="space-y-6">
        <div className="space-y-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gold-100 text-gold-700">
            {verificationStatus === 'loading' ? (
              <span
                className="h-5 w-5 animate-spin rounded-full border-2 border-gold-700/30 border-t-gold-700"
                aria-hidden="true"
              />
            ) : (
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            )}
          </span>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">
              {seller ? 'Verify Your Email to Continue' : 'Check Your Email'}
            </h1>
            <p className="text-sm leading-relaxed text-ink-600">
              {seller
                ? 'Your seller account has been created successfully. Before submitting your business verification documents, you need to verify your email address.'
                : "We've sent a verification link to your email address. Please check your inbox and click the verification link to activate your Ragize account."}
            </p>
          </div>
        </div>

        {displayEmail ? (
          <div className="rounded-lg border border-ink-200 bg-surface-secondary px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Email address</p>
            <p className="mt-1 break-all text-sm font-semibold text-ink">{displayEmail}</p>
          </div>
        ) : (
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            value={emailInput}
            onChange={(event) => setEmailInput(event.target.value)}
            placeholder="you@example.com"
          />
        )}

        {verificationStatus === 'loading' && (
          <p className="text-sm text-ink-500" role="status">
            Confirming your email verification link…
          </p>
        )}
        {verificationError && (
          <Alert tone="danger" title="This link could not be verified">
            {verificationError}
          </Alert>
        )}

        <div className="rounded-lg bg-sand-50 p-4">
          <p className="text-sm font-semibold text-ink">A few things to check</p>
          <ul className="mt-2 space-y-1.5 text-sm text-ink-600">
            <li>Check your inbox for the verification email.</li>
            <li>If it is missing, check your Spam or Junk folder.</li>
            <li>Make sure you entered the correct email address.</li>
          </ul>
        </div>

        <form className="space-y-3" onSubmit={(event) => void resendVerification(event)}>
          {resendFeedback && (
            <Alert tone={resendFeedback.tone} title={resendFeedback.tone === 'success' ? 'Request received' : 'Could not resend'}>
              {resendFeedback.text}
            </Alert>
          )}
          <Button
            type="submit"
            fullWidth
            variant="outline"
            loading={resending}
            disabled={cooldown > 0 || verificationStatus === 'loading'}
          >
            {resending
              ? 'Sending verification email…'
              : cooldown > 0
                ? `Resend available in ${cooldown}s`
                : 'Resend Verification Email'}
          </Button>
        </form>

        {seller ? (
          <Link
            to="/login"
            state={{ from: '/seller/verification', requiredRole: 'seller' }}
            className="block text-center text-sm font-medium text-ink link-underline"
          >
            Back to Login
          </Link>
        ) : (
          <Link to="/login" className="block text-center text-sm font-medium text-ink link-underline">
            Back to Login
          </Link>
        )}
      </CardBody>
    </Card>
  )
}
