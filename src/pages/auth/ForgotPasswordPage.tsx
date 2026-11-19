import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Trans, useTranslation } from 'react-i18next'
import { MailCheck } from 'lucide-react'
import { Alert, Button, Card, CardBody, Input } from '@/components/ui'
import { authService } from '@/services'
import { isEmail } from '@/lib/utils'

interface ForgotForm {
  email: string
}

/**
 * Password reset request. The API sends a single-use link when the account
 * exists, without revealing whether the address is registered.
 */
export default function ForgotPasswordPage() {
  const { t } = useTranslation()
  const [submitting, setSubmitting] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<ForgotForm>({ defaultValues: { email: '' } })

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const { email } = await authService.requestPasswordReset(values.email.trim())
      setSentTo(email)
    } catch {
      // Keep the same neutral confirmation for network failures so the page
      // never reveals whether an address is registered.
      setSentTo(values.email.trim())
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">{t('auth.forgotTitle')}</h1>
            <p className="text-sm text-ink-500">
              {t('auth.forgotDescription')}
            </p>
          </div>

          {sentTo ? (
            <div className="space-y-5">
              <Alert tone="success" title={t('auth.checkInbox')}>
                <p>
                  <Trans i18nKey="auth.resetSent" values={{ email: sentTo }} />
                </p>
              </Alert>

              <div className="flex flex-col gap-3">
                <Button to="/reset-password" fullWidth>
                  {t('auth.continueReset')}
                </Button>
                <Button to="/login" variant="outline" fullWidth>
                  {t('common.actions.backToSignIn')}
                </Button>
              </div>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              <Input
                label={t('auth.emailLabel')}
                type="email"
                autoComplete="email"
                placeholder={t('auth.emailPlaceholder')}
                leadingIcon={<MailCheck className="h-4 w-4" aria-hidden="true" />}
                error={errors.email?.message}
                {...register('email', {
                  required: t('validation.emailRequired'),
                  validate: (value) => isEmail(value) || t('validation.invalidEmail'),
                })}
              />

              <Button type="submit" fullWidth loading={submitting}>
                {t('auth.sendResetLink')}
              </Button>

              <p className="text-center text-sm text-ink-600">
                {t('auth.rememberedIt')}{' '}
                <Link to="/login" className="font-medium text-ink link-underline">
                  {t('common.actions.backToSignIn')}
                </Link>
              </p>
            </form>
          )}
        </CardBody>
      </Card>

      {sentTo && (
        <p className="text-center text-xs text-ink-500">
          {t('auth.requestedFor', { email: getValues('email') })}
        </p>
      )}
    </div>
  )
}
