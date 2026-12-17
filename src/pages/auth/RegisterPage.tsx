import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff } from 'lucide-react'
import { Alert, Button, Card, CardBody, Checkbox, Input } from '@/components/ui'
import { authService, cartService, rememberPendingVerificationEmail } from '@/services'
import { useAuthStore } from '@/context'
import { toast } from '@/context/uiStore'
import { isEmail } from '@/lib/utils'

interface RegisterForm {
  fullName: string
  email: string
  phone: string
  password: string
  confirmPassword: string
  agree: boolean
}

/**
 * Customer registration. Sellers are onboarded through a separate, richer flow
 * so this form always creates a customer account.
 */
export default function RegisterPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const loading = useAuthStore((s) => s.loading)
  const clearError = useAuthStore((s) => s.clearError)

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [referralCode] = useState(() => {
    const queryCode = new URLSearchParams(window.location.search).get('ref')?.trim() ?? ''
    try {
      const storedCode = window.sessionStorage.getItem('ragize.referral-code') ?? ''
      if (queryCode) window.sessionStorage.setItem('ragize.referral-code', queryCode)
      return queryCode || storedCode
    } catch {
      return queryCode
    }
  })

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<RegisterForm>({
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
      agree: false,
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    clearError()
    try {
      const result = await authService.register({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        password: values.password,
        passwordConfirmation: values.confirmPassword,
        acceptTerms: values.agree,
        phone: values.phone.trim() || undefined,
        referralCode: referralCode || undefined,
      })
      try { window.sessionStorage.removeItem('ragize.referral-code') } catch { /* Storage is optional. */ }
      if (result.session) {
        await cartService.mergeGuestCart()
        toast.success(t('auth.accountCreated'), t('auth.accountCreatedWelcome'))
        navigate('/account', { replace: true })
      } else {
        rememberPendingVerificationEmail(result.user.email)
        navigate('/verify-email', { replace: true, state: { email: result.user.email } })
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('auth.registerError'))
    }
  })

  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">{t('auth.registerTitle')}</h1>
            <p className="text-sm text-ink-500">
              {t('auth.registerDescription')}
            </p>
          </div>

          {formError && (
            <Alert
              tone="danger"
              title={t('auth.registerErrorTitle')}
              onDismiss={() => setFormError(null)}
            >
              {formError}
            </Alert>
          )}

          <form className="space-y-4" onSubmit={onSubmit} noValidate>
            <Input
              label={t('auth.fullNameLabel')}
              type="text"
              autoComplete="name"
              placeholder={t('auth.fullNamePlaceholder')}
              error={errors.fullName?.message}
              {...register('fullName', {
                required: t('validation.nameRequired'),
                minLength: { value: 2, message: t('validation.fullNameRequired') },
              })}
            />

            <Input
              label={t('auth.emailLabel')}
              type="email"
              autoComplete="email"
              placeholder={t('auth.emailPlaceholder')}
              error={errors.email?.message}
              {...register('email', {
                required: t('validation.emailRequired'),
                validate: (value) => isEmail(value) || t('validation.invalidEmail'),
              })}
            />

            <Input
              label={t('auth.phoneLabel')}
              hint={t('auth.phoneHint')}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+255 7xx xxx xxx"
              error={errors.phone?.message}
              {...register('phone', {
                validate: (value) =>
                  !value ||
                  value.replace(/\D/g, '').length >= 9 ||
                  t('validation.phoneInvalid'),
              })}
            />

            <Input
              label={t('auth.passwordLabel')}
              hint={t('auth.passwordHint')}
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={t('auth.passwordCreatePlaceholder')}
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

            <Input
              label={t('auth.confirmPasswordLabel')}
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={t('auth.confirmPasswordPlaceholder')}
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

            <div className="space-y-2">
              <Checkbox
                label={t('auth.agreeLabel')}
                error={errors.agree?.message}
                {...register('agree', {
                  validate: (value) => value || t('validation.acceptTerms'),
                })}
              />
              <p className="text-xs text-ink-500">
                {t('auth.readTerms')}{' '}
                <Link to="/terms" className="link-underline">
                  {t('auth.termsOfService')}
                </Link>{' '}
                {t('auth.and')}{' '}
                <Link to="/privacy-policy" className="link-underline">
                  {t('auth.privacyPolicy')}
                </Link>
                .
              </p>
            </div>

            <Button type="submit" fullWidth loading={loading}>
              {t('auth.createAccountButton')}
            </Button>
          </form>

          <p className="text-sm text-ink-600">
            {t('auth.wantToSell')}{' '}
            <Link to="/seller/register" className="font-medium text-ink link-underline">
              {t('auth.registerAsSeller')}
            </Link>
            .
          </p>
        </CardBody>
      </Card>

      <p className="text-center text-sm text-ink-600">
        {t('auth.alreadyHaveAccount')}{' '}
        <Link to="/login" className="font-medium text-ink link-underline">
          {t('auth.signIn')}
        </Link>
      </p>
    </div>
  )
}
