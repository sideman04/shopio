import { useState } from 'react'
import { Gift, ShieldCheck } from 'lucide-react'
import { Alert, Button, Card, CardBody, CardHeader, CardTitle, Input, PageHeader, Textarea } from '@/components/ui'
import { api } from '@/services/apiClient'

export default function AdminRewardsPage() {
  const [userId, setUserId] = useState('')
  const [points, setPoints] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const adjust = async () => {
    setSaving(true)
    setError(null)
    setResult(null)
    try {
      const response = await api.post<{ reference: string; availablePoints: string }>('/admin/rewards/adjust', {
        user_id: Number(userId),
        points: Number(points),
        reason,
      })
      setResult(`${response.data.reference} — balance ${response.data.availablePoints} points`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The reward adjustment could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Rewards management" description="Review and manually adjust customer reward balances with an audit reason." />
      {error && <Alert tone="danger" title="Adjustment failed">{error}</Alert>}
      {result && <Alert tone="success" title="Adjustment saved">{result}</Alert>}
      <Card>
        <CardHeader><CardTitle><span className="flex items-center gap-2"><Gift className="h-4 w-4" /> Manual balance adjustment</span></CardTitle></CardHeader>
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Input label="Customer user ID" type="number" min="1" value={userId} onChange={(event) => setUserId(event.target.value)} />
          <Input label="Points adjustment" type="number" step="0.0001" value={points} onChange={(event) => setPoints(event.target.value)} hint="Use negative values to remove points." />
          <div className="sm:col-span-2">
            <Textarea label="Mandatory reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button onClick={() => void adjust()} loading={saving} disabled={!userId || !points || !reason.trim()}>
              <ShieldCheck className="h-4 w-4" /> Apply adjustment
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
