import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Mail } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { toast } from '@/context/uiStore'
import { api, errorMessage } from '@/services/apiClient'
import { isEmail } from '@/lib/utils'

/**
 * Newsletter sign-up. Campaign messages are sent only to opted-in subscribers.
 */
export function NewsletterForm({ className }: { className?: string }) {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [loading, setLoading] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!isEmail(email)) {
      setError(t('validation.invalidEmail'))
      return
    }
    setError(undefined)
    setLoading(true)
    try {
      await api.post<{ email: string; subscribed: boolean }>(
        '/newsletter/subscribe',
        { email: email.trim() },
      )
      setEmail('')
      toast.success(t('toast.subscribed.title'), t('toast.subscribed.description'))
    } catch (err) {
      toast.error(t('toast.couldNotSubscribe'), errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className={className} noValidate>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Input
          type="email"
          name="newsletter-email"
          autoComplete="email"
          placeholder={t('home.newsletterEmailPlaceholder')}
          aria-label={t('home.newsletterEmailLabel')}
          value={email}
          error={error}
          leadingIcon={<Mail className="h-4 w-4" />}
          onChange={(e) => {
            setEmail(e.target.value)
            if (error) setError(undefined)
          }}
          className="sm:max-w-sm"
        />
        <Button type="submit" loading={loading} className="sm:mt-0">
          {t('home.newsletterSubscribe')}
        </Button>
      </div>
    </form>
  )
}
