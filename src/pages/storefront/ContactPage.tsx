import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Clock, Mail, MapPin, Phone } from 'lucide-react'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea } from '@/components/ui/Input'
import { Alert } from '@/components/ui/Alert'
import { accountService } from '@/services'
import { toast } from '@/context/uiStore'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'

interface ContactForm {
  name: string
  email: string
  subject: string
  message: string
}

const SUBJECTS = [
  { translationKey: 'subjectOrder', value: 'order' },
  { translationKey: 'subjectReturns', value: 'returns' },
  { translationKey: 'subjectSeller', value: 'seller' },
  { translationKey: 'subjectTechnical', value: 'technical' },
  { translationKey: 'subjectOther', value: 'other' },
]

/** Contact page with a validated support form backed by the support API. */
export default function ContactPage() {
  const { t } = useTranslation()
  const supportEmail = usePlatformSettingsStore((s) => s.settings.general.supportEmail)
  const supportPhone = usePlatformSettingsStore((s) => s.settings.general.supportPhone)
  const country = usePlatformSettingsStore((s) => s.settings.general.country)
  const countryName = new Intl.DisplayNames(['en'], { type: 'region' }).of(country) ?? country
  const channels = [
    { icon: Mail, titleKey: 'emailSupport', value: supportEmail, descriptionKey: 'replyWithinDay' },
    { icon: Phone, titleKey: 'phone', value: supportPhone, descriptionKey: 'replyWithinDay' },
    { icon: MapPin, titleKey: 'headOffice', value: countryName, descriptionKey: 'appointmentOnly' },
  ]
  const [sent, setSent] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactForm>({ defaultValues: { subject: 'order' } })

  const onSubmit = handleSubmit(async (values) => {
    try {
      await accountService.submitSupport({
        name: values.name,
        email: values.email,
        subject: t(`contact.${SUBJECTS.find((s) => s.value === values.subject)?.translationKey ?? 'subjectOther'}`),
        message: values.message,
      })
      reset({ name: '', email: '', subject: 'order', message: '' })
      setSent(true)
      toast.success(t('contact.messageSent'), t('contact.messageSentDescription'))
    } catch (error) {
      toast.error(t('contact.messageNotSent'), error instanceof Error ? error.message : t('errors.networkRetry'))
    }
  })

  return (
    <div className="pb-16">
      <div className="border-b border-ink-200 bg-sand-50">
        <div className="container-page py-8 sm:py-10">
          <Breadcrumbs items={[{ label: t('nav.contact') }]} />
          <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{t('contact.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-600">
            {t('contact.intro')}
          </p>
        </div>
      </div>

      <div className="container-page grid gap-10 py-10 lg:grid-cols-[1fr_360px]">
        {/* Form */}
        <div className="rounded-card border border-ink-200 bg-white p-6 shadow-card">
          <h2 className="text-base font-semibold text-ink">{t('contact.formTitle')}</h2>

          {sent && (
            <Alert tone="success" className="mt-4" onDismiss={() => setSent(false)}>
              {t('contact.successAlert')}
            </Alert>
          )}

          <form onSubmit={onSubmit} className="mt-4 space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('contact.yourName')}
                autoComplete="name"
                error={errors.name?.message}
                {...register('name', { required: t('contact.nameRequired') })}
              />
              <Input
                label={t('common.labels.email')}
                type="email"
                autoComplete="email"
                error={errors.email?.message}
                {...register('email', {
                  required: t('contact.emailRequired'),
                  pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, message: t('validation.invalidEmail') },
                })}
              />
            </div>

            <Select
              label={t('contact.subjectLabel')}
              options={SUBJECTS.map((subject) => ({
                value: subject.value,
                label: t(`contact.${subject.translationKey}`),
              }))}
              error={errors.subject?.message}
              {...register('subject', { required: t('contact.subjectRequired') })}
            />

            <Textarea
              label={t('contact.messageLabel')}
              rows={6}
              placeholder={t('contact.messagePlaceholder')}
              error={errors.message?.message}
              {...register('message', {
                required: t('contact.messageRequired'),
                minLength: { value: 15, message: t('contact.messageMinLength') },
              })}
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" loading={isSubmitting}>
                {t('contact.send')}
              </Button>
              <p className="text-xs text-ink-500">
                {t('contact.replyNote')}
              </p>
            </div>
          </form>
        </div>

        {/* Channels */}
        <aside className="space-y-6">
          <ul className="space-y-4">
            {channels.map((channel) => (
              <li key={channel.titleKey} className="flex gap-4 rounded-card border border-ink-200 bg-white p-5 shadow-card">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-ink">
                  <channel.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-ink">{t(`contact.${channel.titleKey}`)}</h3>
                  <p className="mt-0.5 text-sm font-medium text-ink-700">{channel.value}</p>
                  <p className="mt-0.5 text-xs text-ink-500">{t(`contact.${channel.descriptionKey}`)}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="rounded-card border border-ink-200 bg-sand-100 p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Clock className="h-4 w-4 text-ink-500" aria-hidden="true" />
              {t('contact.supportHours')}
            </h3>
            <dl className="mt-3 space-y-1.5 text-sm text-ink-600">
              <div className="flex justify-between">
                <dt>{t('contact.weekdays')}</dt>
                <dd className="font-medium text-ink">{t('contact.hoursWeekdays')}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{t('contact.saturday')}</dt>
                <dd className="font-medium text-ink">{t('contact.hoursSaturday')}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{t('contact.sunday')}</dt>
                <dd className="font-medium text-ink">{t('contact.closed')}</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  )
}
