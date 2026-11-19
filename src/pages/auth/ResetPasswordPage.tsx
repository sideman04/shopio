import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
import { Alert, Button, Card, CardBody, Input } from '@/components/ui'
import { authService } from '@/services'
import { cn } from '@/lib/utils'

interface ResetForm {
  password: string
  confirmPassword: string
}

interface Strength {
  tier: 1 | 2 | 3
  label: 'Weak' | 'Fair' | 'Strong'
  bar: string
  text: string
}

/** Derive a simple, transparent strength rating from length and variety. */
function evaluateStrength(password: string): Strength {
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length
  let score = 0
  if (password.length >= 8) score += 1
  if (password.length >= 12) score += 1
  if (variety >= 2) score += 1
  if (variety >= 3) score += 1

  if (score <= 1) return { tier: 1, label: 'Weak', bar: 'bg-danger-600', text: 'text-danger-600' }
  if (score <= 3) return { tier: 2, label: 'Fair', bar: 'bg-gold-500', text: 'text-gold-600' }
  return { tier: 3, label: 'Strong', bar: 'bg-success-600', text: 'text-success-600' }
}

/**
 * Choose-a-new-password screen. The token is issued by the backend's
 * `/auth/forgot-password` flow and verified when the reset is submitted.
 */
export default function ResetPasswordPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')

  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const {
    register,
    handleSubmit,
    watch,
    getValues,
    formState: { errors },
  } = useForm<ResetForm>({ defaultValues: { password: '', confirmPassword: '' } })

  const password = watch('password')
  const strength = evaluateStrength(password)

  const onSubmit = handleSubmit(async (values) => {
    if (!token) {
      setError(t('auth.missingToken'))
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await authService.resetPassword(token, values.password, values.confirmPassword)
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.resetError'))
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">{t('auth.resetTitle')}</h1>
            <p className="text-sm text-ink-500">
              {t('auth.resetDescription')}
            </p>
          </div>

          {!token && (
            <Alert tone="warning" title={t('auth.resetLinkIncomplete')}>
              {t('auth.resetLinkIncompleteDescription')}
            </Alert>
          )}

          {error && (
            <Alert tone="danger" title={t('auth.resetErrorTitle')} onDismiss={() => setError(null)}>
              {error}
            </Alert>
          )}

          {done ? (
            <div className="space-y-5">
              <Alert tone="success" title={t('auth.passwordUpdated')}>
                {t('auth.passwordUpdatedDescription')}
              </Alert>
              <Button to="/login" fullWidth>
                {t('auth.signInNewPassword')}
              </Button>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              <div>
                <Input
                  label={t('auth.newPassword')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t('auth.newPasswordPlaceholder')}
                  leadingIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                  error={errors.password?.message}
                  trailingAddon={
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showPassword}
                      className="rounded-md p-1 text-ink-500 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  }
                  {...register('password', {
                    required: t('validation.passwordRequired'),
                    minLength: { value: 10, message: t('validation.passwordMin') },
                    validate: (value) =>
                      (/[A-Za-z]/.test(value) && /\d/.test(value)) ||
                      t('validation.passwordComplexity'),
                  })}
                />

                {password && (
                  <div className="mt-2">
                    <div className="flex gap-1.5" aria-hidden="true">
                      {[1, 2, 3].map((segment) => (
                        <span
                          key={segment}
                          className={cn(
                            'h-1.5 flex-1 rounded-full',
                            segment <= strength.tier ? strength.bar : 'bg-ink-200',
                          )}
                        />
                      ))}
                    </div>
                    <p role="status" className={cn('mt-1 text-xs font-medium', strength.text)}>
                      {t('auth.strength', { label: t(`auth.${strength.label.toLowerCase()}`) })}
                    </p>
                  </div>
                )}
              </div>

              <Input
                label={t('auth.confirmNewPassword')}
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder={t('auth.confirmNewPasswordPlaceholder')}
                error={errors.confirmPassword?.message}
                trailingAddon={
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? t('auth.hidePassword') : t('auth.showPassword')}
                    aria-pressed={showConfirm}
                    className="rounded-md p-1 text-ink-500 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                }
                {...register('confirmPassword', {
                  required: t('validation.confirmPasswordRequired'),
                  validate: (value) =>
                    value === getValues('password') || t('validation.passwordsDoNotMatch'),
                })}
              />

              <Button type="submit" fullWidth loading={submitting}>
                {t('auth.resetPassword')}
              </Button>

              <p className="text-center text-sm text-ink-600">
                {t('auth.changedMind')}{' '}
                <Link to="/login" className="font-medium text-ink link-underline">
                  {t('common.actions.backToSignIn')}
                </Link>
              </p>
            </form>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
