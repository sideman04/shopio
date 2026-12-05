import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Mail, RefreshCw, Send } from 'lucide-react'
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Input, PageHeader, Textarea } from '@/components/ui'
import { adminService } from '@/services'
import type { NewsletterCampaign, NewsletterDashboard } from '@/services/adminService'
import { errorMessage } from '@/services/apiClient'

function formatTime(value: string): string {
  const date = new Date(value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z'))
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function campaignTone(status: NewsletterCampaign['status']): 'neutral' | 'info' | 'success' | 'warning' {
  if (status === 'sent') return 'success'
  if (status === 'sending') return 'info'
  if (status === 'sent_with_errors') return 'warning'
  return 'neutral'
}

export default function AdminNewsletterPage() {
  const { t } = useTranslation()
  const [dashboard, setDashboard] = useState<NewsletterDashboard | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const result = await adminService.fetchNewsletterDashboard()
      setDashboard(result)
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error) || t('admin.newsletter.loadError'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const isSending = dashboard?.campaigns.some(
    (campaign) => campaign.status === 'queued' || campaign.status === 'sending',
  ) ?? false

  useEffect(() => {
    if (!isSending) return
    const timer = window.setInterval(() => void refresh(), 15000)
    return () => window.clearInterval(timer)
  }, [isSending, refresh])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFeedback(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      const campaign = await adminService.createNewsletterCampaign(subject.trim(), message.trim())
      setSubject('')
      setMessage('')
      setFeedback(t('admin.newsletter.queued', { count: campaign.audienceCount }))
      await refresh()
    } catch (error) {
      setSubmitError(errorMessage(error) || t('admin.newsletter.sendError'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin.newsletter.title')}
        description={t('admin.newsletter.description')}
        actions={
          <Button variant="outline" onClick={() => void refresh()} loading={loading}>
            <RefreshCw className="h-4 w-4" />
            {t('common.actions.refresh')}
          </Button>
        }
      />

      <div role="note" className="rounded-card border border-gold-500/30 bg-gold-500/10 p-4 text-sm leading-6 text-ink-700">
        {t('admin.newsletter.audienceNotice')} {t('admin.newsletter.smtpNotice')} {t('admin.newsletter.cronNotice')}
      </div>

      {loadError && (
        <div role="alert" className="rounded-card border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700">
          <p className="font-semibold">{t('admin.newsletter.loadError')}</p>
          <p className="mt-1">{loadError}</p>
        </div>
      )}
      {feedback && (
        <div role="status" className="rounded-card border border-success-100 bg-success-50 p-4 text-sm text-success-700">
          {feedback}
        </div>
      )}
      {submitError && (
        <div role="alert" className="rounded-card border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700">
          <p className="font-semibold">{t('admin.newsletter.sendError')}</p>
          <p className="mt-1">{submitError}</p>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t('admin.newsletter.title')}</CardTitle>
          <Badge tone="info">
            <Mail className="mr-1 inline h-3.5 w-3.5" />
            {dashboard?.subscribedCount ?? '—'} {t('admin.newsletter.audience')}
          </Badge>
        </CardHeader>
        <CardBody>
          <form onSubmit={submit} className="max-w-3xl space-y-5">
            <Input
              label={t('admin.newsletter.subject')}
              placeholder={t('admin.newsletter.subjectPlaceholder')}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              maxLength={180}
              required
            />
            <Textarea
              label={t('admin.newsletter.message')}
              hint={t('admin.newsletter.messagePlaceholder')}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={10000}
              rows={9}
              required
            />
            <Button type="submit" loading={submitting} disabled={!dashboard?.subscribedCount}>
              <Send className="h-4 w-4" />
              {t('admin.newsletter.queue')}
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t('admin.newsletter.history')}</CardTitle>
        </CardHeader>
        <CardBody>
          {loading && !dashboard ? (
            <p className="text-sm text-ink-500">{t('admin.newsletter.loading')}</p>
          ) : !dashboard?.campaigns.length ? (
            <p className="text-sm text-ink-500">{t('admin.newsletter.noCampaigns')}</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {dashboard.campaigns.map((campaign) => (
                <li key={campaign.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-ink">{campaign.subject}</p>
                    <p className="mt-1 text-xs text-ink-500">{formatTime(campaign.createdAt)}</p>
                    <p className="mt-1 text-sm text-ink-600">
                      {t('admin.newsletter.sentCount', { sent: campaign.sentCount, total: campaign.audienceCount })}
                      {campaign.failedCount > 0 && ` · ${t('admin.newsletter.failedCount', { count: campaign.failedCount })}`}
                    </p>
                  </div>
                  <Badge tone={campaignTone(campaign.status)}>
                    {t(`admin.newsletter.status.${campaign.status}`)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
