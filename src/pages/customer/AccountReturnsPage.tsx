import { useEffect, useState } from 'react'
import { Package, RotateCcw } from 'lucide-react'
import { EmptyState, Card, CardHeader, CardTitle, CardBody, StatusBadge, Table, THead, TR, TH, TBody, TD, PageHeader } from '@/components/ui'
import { marketplaceService, type ReturnRequest } from '@/services/marketplaceService'
import { formatDate } from '@/lib/utils'

export default function AccountReturnsPage() {
  const [returns, setReturns] = useState<ReturnRequest[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void marketplaceService.getReturns().then(setReturns).finally(() => setLoading(false))
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader title="My returns" description="Track return requests and refund progress." />
      {loading ? (
        <Card><CardBody><p className="text-sm text-ink-500">Loading returns...</p></CardBody></Card>
      ) : returns.length === 0 ? (
        <EmptyState icon={<RotateCcw className="h-5 w-5" />} title="No return requests" description="Return requests for eligible delivered orders will appear here." />
      ) : (
        <Card>
          <CardHeader><CardTitle>Return history</CardTitle></CardHeader>
          <Table>
            <THead><TR><TH>Request</TH><TH>Order</TH><TH>Status</TH><TH>Reason</TH><TH>Submitted</TH></TR></THead>
            <TBody>
              {returns.map((item) => (
                <TR key={item.id}>
                  <TD className="font-medium">{item.requestNumber}</TD>
                  <TD>{item.orderNumber ?? `#${item.orderId}`}</TD>
                  <TD><StatusBadge status={item.status} kind="order" /></TD>
                  <TD>{item.reason}</TD>
                  <TD>{formatDate(item.createdAt, 'short')}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
