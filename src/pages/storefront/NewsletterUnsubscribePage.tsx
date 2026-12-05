import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Mail, XCircle } from 'lucide-react'
import { Button, Card, CardBody } from '@/components/ui'
import { api, errorMessage } from '@/services/apiClient'

export default function NewsletterUnsubscribePage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const [status, setStatus] = useState<'ready' | 'loading' | 'done' | 'error'>('ready')
  const [error, setError] = useState('')

  const unsubscribe = async () => {
    setStatus('loading')
    setError('')
    try {
      const response = await api.post<{ unsubscribed: boolean }>('/newsletter/unsubscribe', { token })
      if (!response.data?.unsubscribed) {
        setStatus('error')
        setError('This unsubscribe link is invalid or has already been used.')
        return
      }
      setStatus('done')
    } catch (cause) {
      setStatus('error')
      setError(errorMessage(cause))
    }
  }

  return (
    <main className="container-page flex min-h-[65vh] items-center justify-center py-12">
      <Card className="w-full max-w-xl">
        <CardBody className="p-8 text-center sm:p-10">
          {status === 'done' ? (
            <CheckCircle2 className="mx-auto h-12 w-12 text-success-600" aria-hidden="true" />
          ) : status === 'error' ? (
            <XCircle className="mx-auto h-12 w-12 text-danger-600" aria-hidden="true" />
          ) : (
            <Mail className="mx-auto h-12 w-12 text-gold-600" aria-hidden="true" />
          )}
          <h1 className="mt-5 text-2xl font-semibold text-ink">
            {status === 'done' ? 'You are unsubscribed' : 'Manage newsletter emails'}
          </h1>
          <p className="mt-3 text-sm leading-6 text-ink-600">
            {status === 'done'
              ? 'You will no longer receive RAGIZE newsletter campaigns at this address.'
              : status === 'error'
                ? error
                : !token
                  ? 'This unsubscribe link is missing its token. Use the link from a RAGIZE newsletter email.'
                : 'Confirm that you want to stop receiving RAGIZE newsletter emails.'}
          </p>
          {status === 'ready' && token && (
            <Button className="mt-6" onClick={() => void unsubscribe()} disabled={!token}>
              Unsubscribe
            </Button>
          )}
          {status === 'loading' && (
            <p role="status" className="mt-6 text-sm text-ink-500">Updating your email preference…</p>
          )}
        </CardBody>
      </Card>
    </main>
  )
}
