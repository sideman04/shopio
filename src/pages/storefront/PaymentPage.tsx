import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2, ChevronLeft, Loader2, LockKeyhole, Smartphone, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { SmartImage } from '@/components/ui/SmartImage'
import { Alert } from '@/components/ui/Alert'
import { getOrder, getPaymentStatus, initiateHarakaPay } from '@/services/orderService'
import type { Order, Payment } from '@/types'
import { formatCurrency } from '@/lib/utils'

 type PageStatus = 'ready' | 'initiating' | 'pending' | 'processing' | 'succeeded' | 'failed' | 'expired' | 'cancelled' | 'unavailable'

export default function PaymentPage() {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const id = Number(orderId)
  const [order, setOrder] = useState<Order | null>(null)
  const [payment, setPayment] = useState<Payment | null>(null)
  const [phone, setPhone] = useState('')
  const [status, setStatus] = useState<PageStatus>('ready')
  const [error, setError] = useState<string | null>(null)
  const polling = useRef(false)

  useEffect(() => {
    let active = true
    void getOrder(id).then((result) => {
      if (!active) return
      setOrder(result ?? null)
      if (result?.customerPhone) setPhone(result.customerPhone)
      if (result?.paymentStatus === 'paid') setStatus('succeeded')
      if (result?.paymentStatus === 'failed') setStatus('failed')
    })
    return () => { active = false }
  }, [id])

  useEffect(() => {
    if (!payment?.id || polling.current) return

    if (!['initiated', 'pending'].includes(payment.status)) {
      setStatus(payment.status === 'succeeded' ? 'succeeded' : 'failed')
      return
    }

    polling.current = true
    let stopped = false
    const tick = async () => {
      if (stopped) return
      try {
        const latest = await getPaymentStatus(payment.id)
        setPayment(latest)
        if (latest.status === 'succeeded') {
          setStatus('succeeded')
          stopped = true
          return
        }
        if (latest.status === 'failed') {
          setStatus('failed')
          stopped = true
          return
        }
        if (latest.status === 'cancelled') {
          setStatus('cancelled')
          stopped = true
          return
        }
        setStatus('processing')
      } catch {
        setStatus('unavailable')
      }
      if (!stopped) window.setTimeout(tick, 5000)
    }

    void tick()
    return () => {
      stopped = true
      polling.current = false
    }
  }, [payment?.id, payment?.status])

  const validPhone = /^0[67]\d{8}$/.test(phone.trim())
    || /^255[67]\d{8}$/.test(phone.trim().replace(/[^0-9]/g, ''))

  const initiate = async () => {
    if (!order || !validPhone || status === 'initiating' || status === 'processing' || status === 'pending') return
    setError(null)
    setStatus('initiating')
    try {
      const result = await initiateHarakaPay(order.id, phone.trim())
      setPayment(result)
      setStatus(result.status === 'succeeded' ? 'succeeded' : result.status === 'failed' ? 'failed' : 'pending')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate payment.')
      setStatus('ready')
    }
  }

  if (!order) {
    return (
      <main className="container-page min-h-[60vh] py-12">
        <div className="mx-auto max-w-xl text-center">
          <h1 className="text-2xl font-bold text-ink">Payment order not found</h1>
          <Button className="mt-5" to="/account/orders">Return to orders</Button>
        </div>
      </main>
    )
  }

  const success = status === 'succeeded'
  const failed = ['failed', 'expired', 'cancelled'].includes(status)

  return (
    <main className="min-h-[70vh] bg-sand-50">
      <header className="border-b border-ink-100 bg-white">
        <div className="container-page flex h-16 items-center justify-between">
          <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-2 text-sm font-semibold text-ink-700 hover:text-ink">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Back
          </button>
          <Link to="/" className="text-lg font-bold text-ink">RAGIZE</Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success-700"><LockKeyhole className="h-3.5 w-3.5" /> Secure checkout</span>
        </div>
      </header>

      <div className="container-page py-8 sm:py-12">
        <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section className="rounded-card border border-ink-200 bg-white p-5 shadow-card sm:p-7">
            {success ? (
              <div className="text-center">
                <CheckCircle2 className="mx-auto h-14 w-14 text-success-700" />
                <h1 className="mt-4 text-2xl font-bold text-ink">Payment successful</h1>
                <p className="mt-2 text-sm text-ink-600">Order {order.orderNumber} has been paid.</p>
                {payment?.providerReference && <p className="mt-2 text-xs text-ink-500">Transaction: {payment.providerReference}</p>}
                <p className="mt-4 text-xl font-bold text-ink">{formatCurrency(order.grandTotal)} {order.currency}</p>
                <div className="mt-7 flex flex-wrap justify-center gap-3">
                  <Button to={`/account/orders/${order.id}`}>View order details</Button>
                  <Button to="/shop" variant="outline">Continue shopping</Button>
                </div>
              </div>
            ) : failed ? (
              <div className="text-center">
                <XCircle className="mx-auto h-14 w-14 text-error-700" />
                <h1 className="mt-4 text-2xl font-bold text-ink">Payment {status}</h1>
                <p className="mt-2 text-sm text-ink-600">Order {order.orderNumber}. No successful payment was confirmed.</p>
                {status !== 'expired' && status !== 'cancelled' && (
                  <Button className="mt-6" onClick={async () => { setPayment(null); setStatus('ready') }}>Retry payment</Button>
                )}
                <Button className="ml-3 mt-6" to={`/account/orders/${order.id}`} variant="outline">Return to order</Button>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <p className="text-xs font-semibold uppercase text-ink-400">HarakaPay</p>
                  <h1 className="mt-1 text-2xl font-bold text-ink">Complete your payment</h1>
                  <p className="mt-2 text-sm text-ink-600">Pay securely with mobile money.</p>
                </div>

                {(status === 'pending' || status === 'processing') && (
                  <Alert tone="info" title="Waiting for authorization">
                    Check your phone and approve the payment request to complete your purchase.
                  </Alert>
                )}

                {status === 'unavailable' && (
                  <Alert tone="warning" title="Verification temporarily unavailable">
                    Your payment was not cancelled. Please refresh status before trying again.
                  </Alert>
                )}

                {error && <Alert tone="danger" title="Payment could not start">{error}</Alert>}

                <div className="mt-6">
                  <label htmlFor="payment-phone" className="mb-2 block text-sm font-semibold text-ink">Mobile money number</label>
                  <div className="relative">
                    <Smartphone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
                    <Input id="payment-phone" className="pl-9" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712345678" disabled={status === 'initiating' || status === 'pending' || status === 'processing'} />
                  </div>
                  {phone.length > 0 && !validPhone && <p className="mt-2 text-xs text-error-700">Use a Tanzanian number such as 0712345678 or 255712345678.</p>}
                </div>

                <Button
                  size="lg"
                  className="mt-6 w-full"
                  disabled={!validPhone || status === 'initiating' || status === 'pending' || status === 'processing'}
                  onClick={initiate}
                >
                  {status === 'initiating' ? <><Loader2 className="h-4 w-4 animate-spin" /> Initiating payment</> : `Pay ${formatCurrency(order.grandTotal)} ${order.currency}`}
                </Button>

                {(status === 'pending' || status === 'processing') && payment && (
                  <button type="button" className="mt-4 w-full text-center text-sm font-semibold text-ink-700 underline" onClick={async () => { setStatus('processing'); try { setPayment(await getPaymentStatus(payment.id)) } catch { setStatus('unavailable') } }}>
                    Refresh status
                  </button>
                )}
              </>
            )}
          </section>

          <aside className="h-fit rounded-card border border-ink-200 bg-white p-5 shadow-card sm:p-6">
            <p className="text-xs font-semibold uppercase text-ink-400">Order summary</p>
            <p className="mt-1 text-lg font-bold text-ink">{order.orderNumber}</p>
            <ul className="mt-5 divide-y divide-ink-100">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-3 py-3">
                  <SmartImage src={item.imageUrl ?? undefined} alt={item.productName} wrapperClassName="h-14 w-14 shrink-0 rounded-lg" fallbackLabel={item.productName} />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{item.productName}</p><p className="text-xs text-ink-500">Qty {item.quantity}</p></div>
                  <span className="text-sm font-semibold text-ink">{formatCurrency(item.unitPrice * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-2 border-t border-ink-200 pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd>{formatCurrency(order.itemsSubtotal)}</dd></div>
              {order.itemsDiscount > 0 && <div className="flex justify-between"><dt className="text-ink-500">Discount</dt><dd className="text-success-700">-{formatCurrency(order.itemsDiscount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-ink-500">Shipping</dt><dd>{order.shippingTotal === 0 ? 'Free' : formatCurrency(order.shippingTotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Tax</dt><dd>{formatCurrency(order.taxTotal)}</dd></div>
              <div className="flex justify-between border-t border-ink-200 pt-3 text-base"><dt className="font-semibold">Total</dt><dd className="font-bold">{formatCurrency(order.grandTotal)} {order.currency}</dd></div>
            </dl>
          </aside>
        </div>
      </div>
    </main>
  )
}
