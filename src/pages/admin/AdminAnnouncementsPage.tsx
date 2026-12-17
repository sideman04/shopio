import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, Mail, Megaphone, RefreshCw, Send } from 'lucide-react'
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui'
import { adminService } from '@/services'
import type {
  Announcement,
  AnnouncementAudience,
  AnnouncementDashboard,
  AnnouncementDetail,
} from '@/services/adminService'
import { errorMessage } from '@/services/apiClient'

function formatTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z'))
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function statusTone(status: Announcement['status']): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  if (status === 'completed') return 'success'
  if (status === 'sending') return 'info'
  if (status === 'completed_with_failures') return 'warning'
  if (status === 'failed') return 'danger'
  return 'neutral'
}

export default function AdminAnnouncementsPage() {
  const { t } = useTranslation()
  const idempotencyKey = useRef(crypto.randomUUID())
  const previewVersion = useRef(0)
  const [dashboard, setDashboard] = useState<AnnouncementDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [subject, setSubject] = useState('')
  const [heading, setHeading] = useState('')
  const [message, setMessage] = useState('')
  const [audience, setAudience] = useState<AnnouncementAudience>('service')
  const [ctaText, setCtaText] = useState('')
  const [ctaUrl, setCtaUrl] = useState('')
  const [preview, setPreview] = useState<{ html: string; text: string } | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [detail, setDetail] = useState<AnnouncementDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setDashboard(await adminService.fetchAnnouncementDashboard())
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error) || t('admin.announcements.loadError'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const hasActiveQueue = dashboard?.announcements.some(
    (announcement) => announcement.status === 'queued' || announcement.status === 'sending',
  ) ?? false

  useEffect(() => {
    if (!hasActiveQueue) return
    const timer = window.setInterval(() => void refresh(), 15000)
    return () => window.clearInterval(timer)
  }, [hasActiveQueue, refresh])

  const recipientCount = useMemo(() => {
    if (!dashboard) return 0
    return audience === 'marketing'
      ? dashboard.recipients.uniqueMarketingRecipients
      : dashboard.recipients.uniqueServiceRecipients
  }, [audience, dashboard])

  const resetDraftPreview = () => {
    previewVersion.current += 1
    setPreview(null)
    idempotencyKey.current = crypto.randomUUID()
  }

  const renderPreview = async () => {
    setSubmitError(null)
    setPreviewing(true)
    const requestVersion = previewVersion.current
    try {
      const result = await adminService.previewAnnouncement(
        {
          heading: heading.trim(),
          message: message.trim(),
          cta_text: ctaText.trim() || null,
          cta_url: ctaUrl.trim() || null,
        },
        audience === 'marketing' || (dashboard?.recipients.newsletterSubscribers ?? 0) > 0,
      )
      if (requestVersion === previewVersion.current) {
        setPreview(result)
        setPreviewOpen(true)
      }
    } catch (error) {
      setSubmitError(errorMessage(error) || t('admin.announcements.previewError'))
    } finally {
      setPreviewing(false)
    }
  }

  const queueAnnouncement = async () => {
    setSubmitError(null)
    setFeedback(null)
    setSubmitting(true)
    try {
      const created = await adminService.createAnnouncement({
        subject: subject.trim(),
        heading: heading.trim(),
        message: message.trim(),
        audience_type: audience,
        cta_text: ctaText.trim() || null,
        cta_url: ctaUrl.trim() || null,
      }, idempotencyKey.current)
      idempotencyKey.current = crypto.randomUUID()
      setConfirmOpen(false)
      setSubject('')
      setHeading('')
      setMessage('')
      setCtaText('')
      setCtaUrl('')
      setPreview(null)
      setFeedback(t('admin.announcements.queued', {
        id: created.id,
        count: created.uniqueRecipientCount,
      }))
      await refresh()
    } catch (error) {
      setSubmitError(errorMessage(error) || t('admin.announcements.queueError'))
      setConfirmOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  const showDetail = async (id: number) => {
    setDetail(null)
    setDetailError(null)
    setDetailLoading(true)
    try {
      setDetail(await adminService.fetchAnnouncementDetail(id))
    } catch (error) {
      setDetailError(errorMessage(error) || t('admin.announcements.detailError'))
    } finally {
      setDetailLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin.announcements.title')}
        description={t('admin.announcements.description')}
        actions={
          <Button variant="outline" onClick={() => void refresh()} loading={loading}>
            <RefreshCw className="h-4 w-4" />
            {t('common.actions.refresh')}
          </Button>
        }
      />

      <div role="note" className="rounded-card border border-gold-500/30 bg-gold-500/10 p-4 text-sm leading-6 text-ink-700">
        <p><strong>{t('admin.announcements.serviceLabel')}:</strong> {t('admin.announcements.serviceNotice')}</p>
        <p className="mt-1"><strong>{t('admin.announcements.marketingLabel')}:</strong> {t('admin.announcements.marketingNotice')}</p>
        <p className="mt-1">{t('admin.announcements.workerNotice')}</p>
      </div>

      {loadError && (
        <div role="alert" className="rounded-card border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700">
          <p className="font-semibold">{t('admin.announcements.loadError')}</p>
          <p className="mt-1">{loadError}</p>
        </div>
      )}
      {feedback && (
        <div role="status" aria-live="polite" className="rounded-card border border-success-100 bg-success-50 p-4 text-sm text-success-700">
          {feedback}
        </div>
      )}
      {submitError && (
        <div role="alert" className="rounded-card border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700">
          <p className="font-semibold">{t('admin.announcements.actionError')}</p>
          <p className="mt-1">{submitError}</p>
        </div>
      )}

      <section aria-label={t('admin.announcements.recipientStatistics')} className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.registeredUsers')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.recipients.registeredUsers.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.subscribers')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.recipients.newsletterSubscribers.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.serviceUnique')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.recipients.uniqueServiceRecipients.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.marketingUnique')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.recipients.uniqueMarketingRecipients.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.emailsQueued')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.deliveryTotals.emailsQueued.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.emailsSent')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.deliveryTotals.emailsSent.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.emailsFailed')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.deliveryTotals.emailsFailed.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.emailsPending')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.deliveryTotals.emailsPending.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.emailsProcessing')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.deliveryTotals.emailsProcessing.toLocaleString() ?? '—'}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-ink-500">{t('admin.announcements.emailsRemaining')}</p><p className="mt-2 text-2xl font-bold">{dashboard?.deliveryTotals.emailsRemaining.toLocaleString() ?? '—'}</p></CardBody></Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t('admin.announcements.compose')}</CardTitle>
          <Badge tone="info"><Mail className="h-3.5 w-3.5" />{t('admin.announcements.estimated', { count: recipientCount.toLocaleString() })}</Badge>
        </CardHeader>
        <CardBody>
          <form
            className="max-w-3xl space-y-5"
            onSubmit={(event) => {
              event.preventDefault()
              if (preview) setConfirmOpen(true)
            }}
          >
            <Select
              label={t('admin.announcements.audience')}
              value={audience}
              onChange={(event) => {
                setAudience(event.target.value as AnnouncementAudience)
                resetDraftPreview()
              }}
              options={[
                { value: 'service', label: t('admin.announcements.serviceAudience') },
                { value: 'marketing', label: t('admin.announcements.marketingAudience') },
              ]}
            />
            <Input
              label={t('admin.announcements.subject')}
              value={subject}
              onChange={(event) => {
                setSubject(event.target.value)
                resetDraftPreview()
              }}
              maxLength={180}
              required
            />
            <Input
              label={t('admin.announcements.heading')}
              value={heading}
              onChange={(event) => {
                setHeading(event.target.value)
                resetDraftPreview()
              }}
              maxLength={180}
              required
            />
            <Textarea
              label={t('admin.announcements.message')}
              hint={t('admin.announcements.plainTextHint')}
              value={message}
              onChange={(event) => {
                setMessage(event.target.value)
                resetDraftPreview()
              }}
              maxLength={10000}
              rows={8}
              required
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('admin.announcements.ctaText')}
                value={ctaText}
                onChange={(event) => {
                  setCtaText(event.target.value)
                  resetDraftPreview()
                }}
                maxLength={80}
              />
              <Input
                label={t('admin.announcements.ctaUrl')}
                type="url"
                placeholder="https://"
                value={ctaUrl}
                onChange={(event) => {
                  setCtaUrl(event.target.value)
                  resetDraftPreview()
                }}
                maxLength={2048}
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" loading={previewing} onClick={() => void renderPreview()}
                disabled={!heading.trim() || !message.trim() || !subject.trim() || (ctaText.trim() !== '') !== (ctaUrl.trim() !== '')}>
                <Eye className="h-4 w-4" />
                {t('admin.announcements.preview')}
              </Button>
              <Button type="submit" disabled={!preview || recipientCount === 0}>
                <Send className="h-4 w-4" />
                {t('admin.announcements.reviewQueue')}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t('admin.announcements.history')}</CardTitle>
          <p className="text-xs text-ink-500">
            {t('admin.announcements.lastBroadcast', { date: formatTime(dashboard?.lastBroadcastAt ?? null) })}
          </p>
        </CardHeader>
        <CardBody>
          {loading && !dashboard ? (
            <p className="text-sm text-ink-500">{t('admin.announcements.loading')}</p>
          ) : !dashboard?.announcements.length ? (
            <p className="text-sm text-ink-500">{t('admin.announcements.empty')}</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {dashboard.announcements.map((announcement) => (
                <li key={announcement.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-ink">{announcement.subject}</p>
                    <p className="mt-1 text-xs text-ink-500">
                      {formatTime(announcement.createdAt)} · {t(`admin.announcements.audienceTypes.${announcement.audienceType}`)}
                    </p>
                    <p className="mt-1 text-sm text-ink-600">
                      {t('admin.announcements.deliveryCounts', {
                        sent: announcement.sentCount,
                        total: announcement.uniqueRecipientCount,
                        failed: announcement.failedCount,
                        skipped: announcement.skippedCount,
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={statusTone(announcement.status)}>
                      {t(`admin.announcements.status.${announcement.status}`)}
                    </Badge>
                    <Button size="sm" variant="outline" onClick={() => void showDetail(announcement.id)}>
                      {t('admin.announcements.viewDetails')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={t('admin.announcements.previewTitle')}
        description={t('admin.announcements.previewDescription')}
        size="xl"
        footer={<Button variant="outline" onClick={() => setPreviewOpen(false)}>{t('common.actions.close')}</Button>}
      >
        {preview && (
          <div className="space-y-4">
            <div className="rounded-lg border border-ink-200 bg-ink-50/60 px-4 py-3 text-sm">
              <p><strong>{t('admin.announcements.from')}:</strong> no-reply@ragize.com</p>
              <p className="mt-1 break-words"><strong>{t('admin.announcements.subject')}:</strong> {subject}</p>
            </div>
            <iframe
              title={t('admin.announcements.previewTitle')}
              sandbox=""
              srcDoc={preview.html}
              className="h-[min(65vh,600px)] w-full rounded-lg border border-ink-200 bg-sand-50"
            />
            <details>
              <summary className="cursor-pointer text-sm font-medium text-ink">{t('admin.announcements.plainTextPreview')}</summary>
              <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-ink-50 p-4 text-xs leading-5 text-ink-700">{preview.text}</pre>
            </details>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('admin.announcements.confirmTitle')}
        description={t('admin.announcements.confirmDescription')}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={submitting}>
              {t('common.actions.cancel')}
            </Button>
            <Button loading={submitting} onClick={() => void queueAnnouncement()}>
              <Megaphone className="h-4 w-4" />
              {t('admin.announcements.confirmQueue')}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-ink-700">
          <p><strong>{t('admin.announcements.subject')}:</strong> {subject}</p>
          <p><strong>{t('admin.announcements.audience')}:</strong> {t(`admin.announcements.audienceTypes.${audience}`)}</p>
          <p><strong>{t('admin.announcements.estimatedCount')}:</strong> {recipientCount.toLocaleString()}</p>
          <p>{t('admin.announcements.confirmWarning')}</p>
        </div>
      </Modal>

      <Modal
        open={detail !== null || detailLoading || detailError !== null}
        onClose={() => {
          setDetail(null)
          setDetailError(null)
        }}
        title={detail ? t('admin.announcements.detailsTitle', { id: detail.id }) : t('admin.announcements.detailsTitle', { id: '' })}
        description={t('admin.announcements.detailDescription')}
        size="md"
      >
        {detailLoading && <p className="text-sm text-ink-500">{t('admin.announcements.loading')}</p>}
        {detailError && <p role="alert" className="text-sm text-danger-700">{detailError}</p>}
        {detail && (
          <div className="space-y-3 text-sm">
            <p><strong>{t('admin.announcements.statusLabel')}:</strong> {t(`admin.announcements.status.${detail.status}`)}</p>
            <p><strong>{t('admin.announcements.created')}:</strong> {formatTime(detail.createdAt)}</p>
            <p><strong>{t('admin.announcements.started')}:</strong> {formatTime(detail.startedAt)}</p>
            <p><strong>{t('admin.announcements.completed')}:</strong> {formatTime(detail.completedAt)}</p>
            {detail.status === 'queued' && detail.startedAt === null && (
              <p role="status" className="rounded-lg border border-gold-500/30 bg-gold-500/10 p-3 text-ink-700">
                {t('admin.announcements.workerPending')}
              </p>
            )}
            <p><strong>{t('admin.announcements.uniqueRecipients')}:</strong> {detail.uniqueRecipientCount.toLocaleString()}</p>
            <p><strong>{t('admin.announcements.deliveryCounts', {
              sent: detail.sentCount,
              total: detail.uniqueRecipientCount,
              failed: detail.failedCount,
              skipped: detail.skippedCount,
            })}</strong></p>
            <ul className="space-y-1 border-t border-ink-100 pt-3">
              {detail.recipientStatuses.map((row) => (
                <li key={row.status} className="flex justify-between">
                  <span>{t(`admin.announcements.recipientStatuses.${row.status}`)}</span>
                  <span>{row.count.toLocaleString()}</span>
                </li>
              ))}
            </ul>
            {detail.deliveryErrors.length > 0 && (
              <div className="space-y-2 border-t border-ink-100 pt-3">
                <p className="font-medium">{t('admin.announcements.deliveryErrors')}</p>
                <ul className="space-y-1">
                  {detail.deliveryErrors.map((row) => (
                    <li key={row.code} className="flex justify-between gap-3">
                      <span>{t(`admin.announcements.errorCodes.${row.code}`, { defaultValue: row.code })}</span>
                      <span>{row.count.toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
