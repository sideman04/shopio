import { useEffect, useMemo, useState } from 'react'
import { Copy, ImagePlus, Trash2, Upload } from 'lucide-react'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  Input,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui'
import { useCategories } from '@/context'
import { toast } from '@/context/uiStore'
import { submitBulkSellerProducts, type BulkProductSubmitResult } from '@/services/sellerService'
import { uploadImage, formatFileSize } from '@/services/uploadService'
import type { ConditionType, Product } from '@/types'

interface BulkDraft {
  id: string
  name: string
  brand: string
  categoryId: number | null
  conditionType: ConditionType
  shortDescription: string
  description: string
  sku: string
  price: string
  compareAtPrice: string
  stock: string
  lowStockThreshold: string
  images: string[]
  weightGrams: string
}

const DRAFT_KEY = 'ragize-seller-bulk-drafts-v1'

const emptyDraft = (): BulkDraft => ({
  id: crypto?.randomUUID?.() ?? `draft-${Date.now()}-${Math.random()}`,
  name: '',
  brand: '',
  categoryId: null,
  conditionType: 'new',
  shortDescription: '',
  description: '',
  sku: '',
  price: '',
  compareAtPrice: '',
  stock: '0',
  lowStockThreshold: '5',
  images: [],
  weightGrams: '',
})

function loadDrafts(): BulkDraft[] {
  try {
    const stored = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '[]')
    return Array.isArray(stored) && stored.length ? stored : [emptyDraft()]
  } catch {
    return [emptyDraft()]
  }
}

function validationErrors(draft: BulkDraft): string[] {
  const errors: string[] = []
  if (draft.name.trim().length < 3) errors.push('Name must contain at least 3 characters.')
  if (!draft.categoryId) errors.push('Category is required.')
  if (!draft.sku.trim()) errors.push('SKU is required.')
  if (!draft.price.trim() || Number(draft.price) < 0) errors.push('Price must be zero or greater.')
  if (!draft.stock.trim() || Number(draft.stock) < 0) errors.push('Stock must be zero or greater.')
  return errors
}

export default function SellerBulkProductsPage() {
  const categories = useCategories()
  const [stage, setStage] = useState(0)
  const [drafts, setDrafts] = useState<BulkDraft[]>(loadDrafts)
  const [activeId, setActiveId] = useState(drafts[0]?.id)
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [reviewFilter, setReviewFilter] = useState<'all' | 'valid' | 'errors' | 'images'>('all')
  const [result, setResult] = useState<BulkProductSubmitResult | null>(null)

  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts))
  }, [drafts])

  const active = drafts.find((draft) => draft.id === activeId) ?? drafts[0]
  const validCount = drafts.filter((draft) => validationErrors(draft).length === 0).length
  const imageCount = drafts.reduce((sum, draft) => sum + draft.images.length, 0)

  const filteredDrafts = useMemo(() => drafts.filter((draft) => {
    if (reviewFilter === 'valid') return validationErrors(draft).length === 0
    if (reviewFilter === 'errors') return validationErrors(draft).length > 0
    if (reviewFilter === 'images') return draft.images.length === 0
    return true
  }), [drafts, reviewFilter])

  const updateDraft = (patch: Partial<BulkDraft>) => {
    setDrafts((items) => items.map((draft) => draft.id === active.id ? { ...draft, ...patch } : draft))
  }

  const addDraft = () => {
    const draft = emptyDraft()
    setDrafts((items) => [...items, draft])
    setActiveId(draft.id)
  }

  const removeDraft = (id: string) => {
    setDrafts((items) => {
      const next = items.filter((draft) => draft.id !== id)
      if (!next.length) next.push(emptyDraft())
      setActiveId(next[0].id)
      return next
    })
  }

  const duplicateDraft = (draft: BulkDraft) => {
    const copy = { ...draft, id: crypto?.randomUUID?.() ?? `draft-${Date.now()}`, name: `${draft.name} (copy)`, sku: '' }
    setDrafts((items) => [...items, copy])
    setActiveId(copy.id)
  }

  const uploadImages = async (files: FileList | null) => {
    if (!files?.length) return
    setUploading(true)
    try {
      for (const file of Array.from(files).slice(0, 20 - active.images.length)) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          toast.error('Unsupported image', `${file.name} is not a JPEG, PNG or WebP image.`)
          continue
        }
        if (file.size > 10 * 1024 * 1024) {
          toast.error('Image too large', `${file.name} exceeds 10 MB (${formatFileSize(file.size)}).`)
          continue
        }
        const uploaded = await uploadImage(file)
        setDrafts((items) => items.map((draft) =>
          draft.id === active.id && draft.images.length < 20
            ? { ...draft, images: [...draft.images, uploaded.url] }
            : draft,
        ))
      }
    } catch (error) {
      toast.error('Image upload failed', error instanceof Error ? error.message : 'Please try again.')
    } finally {
      setUploading(false)
    }
  }

  const submit = async () => {
    if (validCount !== drafts.length) {
      setStage(2)
      toast.error('Corrections required', 'Only valid products can be submitted.')
      return
    }
    setSubmitting(true)
    try {
      const payload = drafts.map((draft) => ({
        clientReference: draft.id,
        name: draft.name,
        category_id: draft.categoryId,
        short_description: draft.shortDescription || null,
        description: draft.description || null,
        brand: draft.brand || null,
        condition_type: draft.conditionType,
        variants: [{
          sku: draft.sku,
          variant_name: 'Default',
          price: Number(draft.price),
          compare_at_price: draft.compareAtPrice ? Number(draft.compareAtPrice) : null,
          stock: Number(draft.stock),
          low_stock_threshold: Number(draft.lowStockThreshold || 5),
          weight_grams: draft.weightGrams ? Number(draft.weightGrams) : null,
          is_default: true,
          is_active: true,
          options: {},
        }],
        images: draft.images.map((url, index) => ({
          image_url: url,
          alt_text: draft.name,
          sort_order: index,
          is_primary: index === 0,
        })),
      }))
      setResult(await submitBulkSellerProducts(payload))
      setStage(3)
      localStorage.removeItem(DRAFT_KEY)
    } catch (error) {
      toast.error('Bulk submission failed', error instanceof Error ? error.message : 'Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const stages = ['Products', 'Images', 'Review', 'Results']

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk add products"
        description="Add and submit several products in one guided, mobile-friendly workflow."
      />

      {stage < 3 && (
        <div className="grid grid-cols-4 gap-2" aria-label="Bulk product progress">
          {stages.slice(0, 3).map((label, index) => (
            <button
              key={label}
              type="button"
              onClick={() => setStage(index)}
              className={`rounded-card border px-2 py-3 text-xs font-semibold sm:text-sm ${
                stage === index ? 'border-ink bg-ink text-white' : 'border-ink-200 bg-white text-ink-700'
              }`}
            >
              {index + 1}. {label}
            </button>
          ))}
        </div>
      )}

      {stage === 0 && (
        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <Card><CardBody className="space-y-2">
            <div className="flex items-center justify-between"><strong>{drafts.length} drafts</strong><Badge tone="neutral">{drafts.length}</Badge></div>
            {drafts.map((draft, index) => (
              <button
                key={draft.id}
                type="button"
                onClick={() => setActiveId(draft.id)}
                className={`w-full rounded-card border px-3 py-3 text-left ${draft.id === active?.id ? 'border-ink bg-sand-50' : 'border-ink-100'}`}
              >
                <span className="block text-xs text-ink-500">Product {index + 1}</span>
                <span className="block truncate text-sm font-semibold">{draft.name || 'Untitled product'}</span>
              </button>
            ))}
            <Button variant="outline" size="sm" className="w-full" onClick={addDraft}>Add another product</Button>
          </CardBody></Card>

          {active && (
            <Card><CardBody className="grid gap-4 md:grid-cols-2">
              <Input label="Product name" value={active.name} onChange={(event) => updateDraft({ name: event.target.value })} required />
              <Input label="Brand" value={active.brand} onChange={(event) => updateDraft({ brand: event.target.value })} />
              <Select
                label="Category"
                value={active.categoryId ? String(active.categoryId) : ''}
                onChange={(event) => updateDraft({ categoryId: event.target.value ? Number(event.target.value) : null })}
                placeholder="Select category"
                options={categories.map((category) => ({ label: category.name, value: category.id }))}
              />
              <Select
                label="Condition"
                value={active.conditionType}
                onChange={(event) => updateDraft({ conditionType: event.target.value as ConditionType })}
                options={[
                  { label: 'New', value: 'new' },
                  { label: 'Used', value: 'used' },
                  { label: 'Refurbished', value: 'refurbished' },
                ]}
              />
              <Input label="SKU" value={active.sku} onChange={(event) => updateDraft({ sku: event.target.value })} required />
              <Input label="Price" type="number" min="0" value={active.price} onChange={(event) => updateDraft({ price: event.target.value })} required />
              <Input label="Compare-at price" type="number" min="0" value={active.compareAtPrice} onChange={(event) => updateDraft({ compareAtPrice: event.target.value })} />
              <Input label="Stock" type="number" min="0" value={active.stock} onChange={(event) => updateDraft({ stock: event.target.value })} required />
              <Input label="Low-stock threshold" type="number" min="0" value={active.lowStockThreshold} onChange={(event) => updateDraft({ lowStockThreshold: event.target.value })} />
              <Input label="Weight (grams)" type="number" min="0" value={active.weightGrams} onChange={(event) => updateDraft({ weightGrams: event.target.value })} />
              <Input label="Short description" value={active.shortDescription} onChange={(event) => updateDraft({ shortDescription: event.target.value })} />
              <div className="md:col-span-2">
                <Textarea label="Description" value={active.description} onChange={(event) => updateDraft({ description: event.target.value })} rows={5} />
              </div>
              {validationErrors(active).length > 0 && <div className="md:col-span-2"><Alert tone="danger" title="Required corrections">{validationErrors(active).join(' ')}</Alert></div>}
              <div className="flex flex-wrap gap-2 md:col-span-2">
                <Button variant="outline" onClick={() => duplicateDraft(active)}><Copy className="h-4 w-4" />Duplicate</Button>
                <Button variant="danger" onClick={() => removeDraft(active.id)}><Trash2 className="h-4 w-4" />Remove</Button>
              </div>
            </CardBody></Card>
          )}
        </div>
      )}

      {stage === 1 && (
        <Card><CardBody className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-ink">Assign images to {active?.name || 'this product'}</label>
            <input
              className="mt-2 block w-full rounded-card border border-ink-200 p-3"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              multiple
              disabled={uploading}
              onChange={(event) => void uploadImages(event.target.files)}
            />
          </div>
          {active && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {active.images.map((url, index) => (
                <div key={`${url}-${index}`} className="relative overflow-hidden rounded-card border border-ink-200">
                  <img src={url} alt="" className="aspect-square w-full object-cover" />
                  {index === 0 && <Badge tone="success" className="absolute left-2 top-2">Primary</Badge>}
                  <div className="grid grid-cols-3 gap-1 p-2">
                    <Button size="sm" variant="outline" disabled={index === 0} onClick={() => updateDraft({ images: [...active.images.slice(0, index - 1), active.images[index], active.images[index - 1], ...active.images.slice(index + 1)] })}>←</Button>
                    <Button size="sm" variant="outline" onClick={() => updateDraft({ images: [url, ...active.images.filter((image) => image !== url)] })}>Primary</Button>
                    <Button size="sm" variant="danger" onClick={() => updateDraft({ images: active.images.filter((image) => image !== url) })}><Trash2 className="mx-auto h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {uploading && <Alert tone="info" title="Uploading">Images are being optimized and uploaded one at a time.</Alert>}
        </CardBody></Card>
      )}

      {stage === 2 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card><CardBody><span className="text-xs text-ink-500">Total</span><p className="text-xl font-bold">{drafts.length}</p></CardBody></Card>
            <Card><CardBody><span className="text-xs text-ink-500">Valid</span><p className="text-xl font-bold text-success-700">{validCount}</p></CardBody></Card>
            <Card><CardBody><span className="text-xs text-ink-500">Corrections</span><p className="text-xl font-bold text-danger-700">{drafts.length - validCount}</p></CardBody></Card>
            <Card><CardBody><span className="text-xs text-ink-500">Images</span><p className="text-xl font-bold">{imageCount}</p></CardBody></Card>
          </div>
          <Select
            label="Review filter"
            value={reviewFilter}
            onChange={(event) => setReviewFilter(event.target.value as typeof reviewFilter)}
            options={[
              { label: 'All products', value: 'all' },
              { label: 'Valid products', value: 'valid' },
              { label: 'Products with errors', value: 'errors' },
              { label: 'Missing images', value: 'images' },
            ]}
          />
          <div className="grid gap-3 md:grid-cols-2">
            {filteredDrafts.map((draft) => (
              <Card key={draft.id}><CardBody className="space-y-2">
                <div className="flex items-start gap-3">
                  {draft.images[0] ? <img src={draft.images[0]} alt="" className="h-16 w-16 rounded-card object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-card bg-sand-100"><ImagePlus className="h-5 w-5 text-ink-400" /></div>}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{draft.name || 'Untitled product'}</p>
                    <p className="text-xs text-ink-500">{categories.find((category) => category.id === draft.categoryId)?.name ?? 'No category'} · {draft.price || '0'} TZS</p>
                    <p className="text-xs text-ink-500">Stock: {draft.stock || '0'} · Images: {draft.images.length}</p>
                  </div>
                  <Badge tone={validationErrors(draft).length ? 'danger' : 'success'}>{validationErrors(draft).length ? 'Corrections' : 'Valid'}</Badge>
                </div>
                {validationErrors(draft).length > 0 && <p className="text-xs text-danger-700">{validationErrors(draft).join(' ')}</p>}
                <Button size="sm" variant="outline" onClick={() => { setActiveId(draft.id); setStage(0) }}>Edit</Button>
              </CardBody></Card>
            ))}
          </div>
          <div className="flex justify-end">
            <Button disabled={validCount !== drafts.length || submitting} onClick={() => void submit()}>
              <Upload className="h-4 w-4" />{submitting ? 'Submitting...' : 'Submit All Products'}
            </Button>
          </div>
        </div>
      )}

      {stage === 3 && result && (
        <Card><CardBody className="space-y-4">
          <Alert tone="success" title="Bulk submission complete">
            {result.successful} submitted successfully. {result.rejected} require corrections or failed.
          </Alert>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card><CardBody><span className="text-xs text-ink-500">Submitted</span><p className="text-xl font-bold">{result.batchSize}</p></CardBody></Card>
            <Card><CardBody><span className="text-xs text-ink-500">Successful</span><p className="text-xl font-bold text-success-700">{result.successful}</p></CardBody></Card>
            <Card><CardBody><span className="text-xs text-ink-500">Rejected</span><p className="text-xl font-bold text-danger-700">{result.rejected}</p></CardBody></Card>
          </div>
          <div className="space-y-2">
            {result.results.map((item) => (
              <div key={item.reference} className="flex items-center justify-between rounded-card border border-ink-100 px-3 py-3">
                <span className="text-sm font-medium">{item.product?.name ?? item.reference}</span>
                <Badge tone={item.status === 'pending_moderation' ? 'success' : 'danger'}>{item.status.replace('_', ' ')}</Badge>
              </div>
            ))}
          </div>
          <Button to="/seller/products" variant="outline">Back to products</Button>
        </CardBody></Card>
      )}

      {stage < 3 && (
        <div className="flex justify-between">
          <Button variant="outline" disabled={stage === 0} onClick={() => setStage((value) => Math.max(0, value - 1))}>Back</Button>
          {stage < 2 && <Button onClick={() => setStage((value) => value + 1)}>Continue</Button>}
        </div>
      )}
    </div>
  )
}
