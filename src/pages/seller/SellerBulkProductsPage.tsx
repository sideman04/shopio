import { useEffect, useRef, useState } from 'react'
import { Plus, Send } from 'lucide-react'
import { Alert, Badge, Button, PageHeader } from '@/components/ui'
import { useAuthStore, type ProductFormValues } from '@/context'
import { toast } from '@/context/uiStore'
import { errorMessage } from '@/services/apiClient'
import { createBulkSellerProducts, type BulkProductBatchResult } from '@/services/sellerService'
import { BulkProductCard, type BulkProductCardHandle, type BulkProductDraft } from './SellerBulkProductCard'

const MAX_PRODUCTS = 20

interface ProductEntry {
  id: string
  draft: BulkProductDraft
  ready: boolean
  status: 'editing' | 'success' | 'failed'
  errors: string[]
}

function newId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `product-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function blankDraft(): BulkProductDraft {
  return {
    name: '',
    brand: '',
    categoryId: 0,
    conditionType: 'new',
    shortDescription: '',
    description: '',
    price: 0,
    compareAtPrice: 0,
    sku: '',
    stock: 0,
    lowStockThreshold: 5,
    images: [],
    options: [],
    guidelines: false,
  }
}

function newEntry(draft = blankDraft()): ProductEntry {
  return { id: newId(), draft, ready: false, status: 'editing', errors: [] }
}

function errorMessages(result: BulkProductBatchResult['results'][number]): string[] {
  if (!result.errors) return ['The product could not be created. Please review the details and try again.']
  if (Array.isArray(result.errors)) return result.errors
  return Object.entries(result.errors as Record<string, string[]>).flatMap(([field, messages]) =>
    messages.map((message) => `${field.replace(/_/g, ' ')}: ${message}`),
  )
}

export default function SellerBulkProductsPage() {
  const sellerId = useAuthStore((state) => state.session?.user.sellerId ?? 0)
  const [entries, setEntries] = useState<ProductEntry[]>(() => [newEntry()])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [hasResults, setHasResults] = useState(false)
  const [batchError, setBatchError] = useState<string | null>(null)
  const cardRefs = useRef(new Map<string, BulkProductCardHandle>())
  const attemptRef = useRef<{ fingerprint: string; key: string } | null>(null)

  useEffect(() => {
    setExpandedId((current) => current ?? entries[0]?.id ?? null)
  }, [entries])

  useEffect(() => {
    if (!expandedId) return
    document.getElementById(`bulk-product-${expandedId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [expandedId, entries.length])

  const addProduct = () => {
    if (entries.length >= MAX_PRODUCTS) {
      toast.error('Batch limit reached', `Add up to ${MAX_PRODUCTS} products in one session.`)
      return
    }
    const entry = newEntry()
    setEntries((current) => [...current, entry])
    setExpandedId(entry.id)
    setHasResults(false)
  }

  const duplicateProduct = (draft: BulkProductDraft) => {
    if (entries.length >= MAX_PRODUCTS) {
      toast.error('Batch limit reached', `Add up to ${MAX_PRODUCTS} products in one session.`)
      return
    }
    const copy = newEntry({
      ...draft,
      name: draft.name ? `${draft.name} (Copy)` : '',
      sku: '',
      images: [...draft.images],
      options: draft.options.map((option) => ({ ...option, values: [...option.values] })),
      guidelines: false,
    })
    setEntries((current) => [...current, copy])
    setExpandedId(copy.id)
    setHasResults(false)
  }

  const removeProduct = (id: string) => {
    const index = entries.findIndex((entry) => entry.id === id)
    const remaining = entries.filter((entry) => entry.id !== id)
    setEntries(remaining)
    if (expandedId === id) setExpandedId(remaining[Math.min(index, remaining.length - 1)]?.id ?? null)
    setHasResults(false)
  }

  const updateDraft = (id: string, draft: BulkProductDraft, ready: boolean) => {
    setEntries((current) => current.map((entry) => {
      if (entry.id !== id || entry.status === 'success') return entry
      const changed = JSON.stringify(entry.draft) !== JSON.stringify(draft)
      return {
        ...entry,
        draft,
        ready,
        status: changed && entry.status === 'failed' ? 'editing' : entry.status,
        errors: changed ? [] : entry.errors,
      }
    }))
  }

  const submitProducts = async () => {
    if (submitting) return
    setBatchError(null)
    setSubmitting(true)
    setHasResults(true)

    const pending = entries.filter((entry) => entry.status !== 'success')
    const validations = await Promise.all(pending.map(async (entry) => {
      const card = cardRefs.current.get(entry.id)
      if (!card) return { entry, draft: entry.draft, valid: false }
      return { entry, ...await card.validate() }
    }))

    const validProducts = validations.filter((item) => item.valid)
    const firstLocalInvalid = validations.find((item) => !item.valid)
    if (firstLocalInvalid) setExpandedId(firstLocalInvalid.entry.id)
    setEntries((current) => current.map((entry) => {
      const validation = validations.find((item) => item.entry.id === entry.id)
      if (!validation) return entry
      if (!validation.valid) {
        return { ...entry, draft: validation.draft, ready: false, status: 'failed', errors: ['Complete the highlighted fields before submitting this product.'] }
      }
      return { ...entry, draft: validation.draft, ready: true, status: 'editing', errors: [] }
    }))

    if (validProducts.length === 0) {
      setExpandedId(validations[0]?.entry.id ?? null)
      setSubmitting(false)
      return
    }

    const products = validProducts.map(({ entry, draft }) => ({
      clientReference: entry.id,
      values: {
        ...draft,
        status: 'pending_review',
        sellerId,
        guidelines: undefined,
      } as ProductFormValues,
    }))
    const fingerprint = JSON.stringify(products)
    if (attemptRef.current?.fingerprint !== fingerprint) {
      attemptRef.current = { fingerprint, key: newId() }
    }

    try {
      const response = await createBulkSellerProducts(products, attemptRef.current.key)
      attemptRef.current = null
      const byReference = new Map(response.results.map((result) => [result.reference, result]))
      setEntries((current) => current.map((entry) => {
        const result = byReference.get(entry.id)
        if (!result) return entry
        if (result.status === 'pending_moderation') {
          return { ...entry, status: 'success', errors: [] }
        }
        return { ...entry, status: 'failed', errors: errorMessages(result) }
      }))
      const firstFailed = response.results.find((result) => result.status !== 'pending_moderation')
      if (firstFailed) setExpandedId(firstFailed.reference)
    } catch (error) {
      setBatchError(errorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  const successfulCount = entries.filter((entry) => entry.status === 'success').length
  const errorCount = entries.filter((entry) => entry.status === 'failed' || (!entry.ready && entry.status !== 'success')).length
  const validCount = entries.length - errorCount

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk Add Products"
        description="Add multiple products to your store in one simple session."
      />

      <section aria-label="Product preparation summary" className="grid gap-3 border-y border-ink-100 py-4 sm:grid-cols-3">
        <div><p className="text-xs font-medium uppercase text-ink-500">Products prepared</p><p className="mt-1 text-xl font-semibold text-ink">{entries.length}</p></div>
        <div><p className="text-xs font-medium uppercase text-ink-500">Valid products</p><p className="mt-1 text-xl font-semibold text-success-700">{validCount}</p></div>
        <div><p className="text-xs font-medium uppercase text-ink-500">Products with errors</p><p className="mt-1 text-xl font-semibold text-danger-700">{errorCount}</p></div>
      </section>

      {batchError && <Alert tone="danger" title="Products were not submitted">{batchError} Your product details are still here; submit again to retry.</Alert>}

      {hasResults && (
        <Alert tone={errorCount === 0 ? 'success' : 'warning'} title={errorCount === 0 ? 'Submission complete' : 'Review products that need attention'}>
          {successfulCount > 0 && `${successfulCount} ${successfulCount === 1 ? 'product was' : 'products were'} submitted to the normal review process. `}
          {errorCount > 0 && `${errorCount} ${errorCount === 1 ? 'product needs' : 'products need'} correction or retry.`}
          {successfulCount > 0 && ' Successful products will not be sent again.'}
        </Alert>
      )}

      <div className="space-y-4">
        {entries.map((entry, index) => (
          <BulkProductCard
            key={entry.id}
            ref={(instance) => {
              if (instance) cardRefs.current.set(entry.id, instance)
              else cardRefs.current.delete(entry.id)
            }}
            productId={entry.id}
            productNumber={index + 1}
            expanded={expandedId === entry.id}
            status={entry.status}
            ready={entry.ready}
            errors={entry.errors}
            initialDraft={entry.draft}
            onToggle={() => setExpandedId((current) => current === entry.id ? null : entry.id)}
            onRemove={() => removeProduct(entry.id)}
            onDuplicate={duplicateProduct}
            onDraftChange={(draft, ready) => updateDraft(entry.id, draft, ready)}
          />
        ))}
      </div>

      <div className="flex flex-col justify-between gap-3 border-t border-ink-100 pt-5 sm:flex-row sm:items-center">
        <Button variant="outline" onClick={addProduct} disabled={entries.length >= MAX_PRODUCTS || submitting}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Add Another Product
        </Button>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
          <span className="text-sm text-ink-500">{entries.length} of {MAX_PRODUCTS} products</span>
          <Button onClick={() => void submitProducts()} loading={submitting} disabled={entries.every((entry) => entry.status === 'success')}>
            <Send className="h-4 w-4" aria-hidden="true" /> Submit All Products
          </Button>
        </div>
      </div>

      {hasResults && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-5">
          <div className="flex items-center gap-2 text-sm text-ink-600">
            {successfulCount > 0 && <><Badge tone="success">{successfulCount} submitted</Badge><span>Awaiting the usual product review.</span></>}
            {successfulCount === 0 && <span>Review the product results above.</span>}
          </div>
          <Button variant="outline" to="/seller/products">Return to product list</Button>
        </div>
      )}
    </div>
  )
}