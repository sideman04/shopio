import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ImagePlus,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Checkbox,
  FileDropzone,
  Input,
  Select,
  Textarea,
} from '@/components/ui'
import { UniversalImagePicker } from '@/components/common/UniversalImagePicker'
import { useCategories } from '@/context'
import { PHOTOS, imgCard } from '@/content/images'
import { formatCurrency } from '@/lib/utils'
import { errorMessage } from '@/services/apiClient'
import { uploadImage } from '@/services/uploadService'
import type { ProductFormValues } from '@/context'
import type { Category, ConditionType, ProductOptionType } from '@/types'

export interface BulkProductDraft extends Omit<ProductFormValues, 'status' | 'sellerId'> {
  guidelines: boolean
}

export interface BulkProductValidation {
  draft: BulkProductDraft
  valid: boolean
}

export interface BulkProductCardHandle {
  validate: () => Promise<BulkProductValidation>
  snapshot: () => BulkProductDraft
}

interface BulkProductCardProps {
  productId: string
  productNumber: number
  expanded: boolean
  status: 'editing' | 'success' | 'failed'
  ready: boolean
  errors: string[]
  initialDraft?: BulkProductDraft
  onToggle: () => void
  onRemove: () => void
  onDuplicate: (draft: BulkProductDraft) => void
  onDraftChange: (draft: BulkProductDraft, ready: boolean) => void
}

interface FormValues {
  name: string
  brand: string
  categoryId: number
  conditionType: ConditionType
  shortDescription: string
  description: string
  price: number
  compareAtPrice: number
  sku: string
  stock: number
  lowStockThreshold: number
  guidelines: boolean
}

interface OptionDraft {
  name: string
  valuesText: string
}

const CONDITION_OPTIONS = [
  { label: 'New', value: 'new' },
  { label: 'Used', value: 'used' },
  { label: 'Refurbished', value: 'refurbished' },
]

const SHORT_DESC_MAX = 200

function emptyDraft(): BulkProductDraft {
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

function toFormValues(draft?: BulkProductDraft): FormValues {
  const initial = draft ?? emptyDraft()
  return {
    name: initial.name,
    brand: initial.brand,
    categoryId: initial.categoryId,
    conditionType: initial.conditionType,
    shortDescription: initial.shortDescription,
    description: initial.description,
    price: initial.price,
    compareAtPrice: initial.compareAtPrice ?? 0,
    sku: initial.sku,
    stock: initial.stock,
    lowStockThreshold: initial.lowStockThreshold ?? 5,
    guidelines: initial.guidelines,
  }
}

export const BulkProductCard = forwardRef<BulkProductCardHandle, BulkProductCardProps>(function BulkProductCard(
  {
    productId,
    productNumber,
    expanded,
    status,
    ready,
    errors,
    initialDraft,
    onToggle,
    onRemove,
    onDuplicate,
    onDraftChange,
  },
  ref,
) {
  const categories = useCategories()
  const [categoryPath, setCategoryPath] = useState<number[]>(
    initialDraft?.categoryId ? [initialDraft.categoryId] : [],
  )
  const [images, setImages] = useState<string[]>(initialDraft?.images ?? [])
  const [options, setOptions] = useState<OptionDraft[]>(
    initialDraft?.options.map((option) => ({ name: option.name, valuesText: option.values.join(', ') })) ?? [],
  )
  const [imageUrlInput, setImageUrlInput] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const [guidelinesError, setGuidelinesError] = useState<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState<{ completed: number; total: number } | null>(null)
  const [uploadFailures, setUploadFailures] = useState<string[]>([])
  const disabled = status === 'success'

  const {
    register,
    trigger,
    getValues,
    setValue,
    watch,
    formState: { errors: fieldErrors, isValid },
  } = useForm<FormValues>({ mode: 'onChange', defaultValues: toFormValues(initialDraft) })

  const values = watch()
  useEffect(() => {
    const selectedId = Number(values.categoryId)
    if (!selectedId || categories.length === 0) return
    const path: number[] = []
    let current = categories.find((category) => category.id === selectedId)
    const seen = new Set<number>()
    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      path.unshift(current.id)
      current = current.parentId === null
        ? undefined
        : categories.find((category) => category.id === current?.parentId)
    }
    setCategoryPath(path)
  }, [categories, values.categoryId])
  const categoryLevels = useMemo(() => {
    const levels: Category[][] = []
    let parentId: number | null = null
    while (true) {
      const options = categories.filter((category) =>
        parentId === null ? category.parentId === null : category.parentId === parentId,
      )
      if (options.length === 0) break
      levels.push(options)
      const selectedId = categoryPath[levels.length - 1]
      if (selectedId === undefined) break
      parentId = selectedId
    }
    return levels
  }, [categories, categoryPath])
  const categorySlug = categories.find((category) => category.id === values.categoryId)?.slug
  const photoGroup: readonly string[] =
    categorySlug && categorySlug in PHOTOS ? PHOTOS[categorySlug as keyof typeof PHOTOS] : PHOTOS.furniture
  const suggestions = photoGroup.slice(0, 8)

  const parsedOptions = useMemo(
    () =>
      options
        .map((option) => ({
          name: option.name.trim(),
          values: option.valuesText.split(',').map((value) => value.trim()).filter(Boolean),
        }))
        .filter((option) => option.name && option.values.length > 0),
    [options],
  )

  const variantPreview = useMemo(() => {
    if (parsedOptions.length === 0) return [{ name: 'Default', stock: values.stock || 0 }]
    let combinations: Array<Record<string, string>> = [{}]
    parsedOptions.forEach((option) => {
      combinations = combinations.flatMap((combination) =>
        option.values.map((value) => ({ ...combination, [option.name]: value })),
      )
    })
    const perVariant = Math.max(1, Math.floor((values.stock || 0) / combinations.length))
    return combinations.map((combination, index) => ({
      name: Object.values(combination).join(' / ') || 'Default',
      stock: index === 0 ? (values.stock || 0) - perVariant * (combinations.length - 1) : perVariant,
    }))
  }, [parsedOptions, values.stock])

  const snapshot = (): BulkProductDraft => {
    const formValues = getValues()
    return {
      name: formValues.name ?? '',
      brand: formValues.brand ?? '',
      categoryId: Number.isFinite(formValues.categoryId) ? formValues.categoryId : 0,
      conditionType: formValues.conditionType ?? 'new',
      shortDescription: formValues.shortDescription ?? '',
      description: formValues.description ?? '',
      price: Number.isFinite(formValues.price) ? formValues.price : 0,
      compareAtPrice: Number.isFinite(formValues.compareAtPrice) ? formValues.compareAtPrice : 0,
      sku: formValues.sku ?? '',
      stock: Number.isFinite(formValues.stock) ? formValues.stock : 0,
      lowStockThreshold: Number.isFinite(formValues.lowStockThreshold) ? formValues.lowStockThreshold : 5,
      images: [...images],
      options: parsedOptions,
      guidelines: Boolean(formValues.guidelines),
    }
  }

  const cardReady = isValid && Number(values.categoryId) > 0 && images.length > 0 && Boolean(values.guidelines)

  useEffect(() => {
    onDraftChange(snapshot(), cardReady)
  }, [
    values.name,
    values.brand,
    values.categoryId,
    values.conditionType,
    values.shortDescription,
    values.description,
    values.price,
    values.compareAtPrice,
    values.sku,
    values.stock,
    values.lowStockThreshold,
    values.guidelines,
    images,
    parsedOptions,
    cardReady,
  ])

  useImperativeHandle(ref, () => ({
    async validate() {
      const fieldsValid = await trigger()
      const current = snapshot()
      setImageError(current.images.length ? null : 'At least one valid product image is required.')
      setGuidelinesError(current.guidelines ? null : 'Confirm that this product meets RAGIZE catalogue guidelines.')
      return { draft: current, valid: fieldsValid && current.images.length > 0 && current.guidelines }
    },
    snapshot,
  }))

  const uploadFiles = async (files: File[], source: 'camera' | 'gallery' = 'gallery') => {
    setUploadFailures([])
    setUploadProgress({ completed: 0, total: files.length })
    for (const [index, file] of files.entries()) {
      try {
        const uploaded = await uploadImage(file, source)
        setImages((current) => current.includes(uploaded.url) ? current : [...current, uploaded.url])
        setImageError(null)
      } catch (error) {
        setUploadFailures((current) => [...current, `${file.name}: ${errorMessage(error)}`])
      } finally {
        setUploadProgress({ completed: index + 1, total: files.length })
      }
    }
    setUploadProgress(null)
  }

  const addImage = (url: string) => {
    const trimmed = url.trim()
    if (!trimmed) return
    setImages((current) => current.includes(trimmed) ? current : [...current, trimmed])
    setImageUrlInput('')
    setImageError(null)
  }

  const removeImage = (index: number) => setImages((current) => current.filter((_, itemIndex) => itemIndex !== index))

  const moveImage = (index: number, direction: -1 | 1) => {
    setImages((current) => {
      const next = [...current]
      const target = index + direction
      if (target < 0 || target >= next.length) return current
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const makePrimary = (index: number) => {
    setImages((current) => {
      const next = [...current]
      const [image] = next.splice(index, 1)
      return [image, ...next]
    })
  }

  const addOption = () => setOptions((current) => [...current, { name: '', valuesText: '' }])
  const removeOption = (index: number) => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))
  const updateOption = (index: number, patch: Partial<OptionDraft>) =>
    setOptions((current) => current.map((option, itemIndex) => itemIndex === index ? { ...option, ...patch } : option))

  const validationLabel = status === 'success'
    ? 'Submitted for review'
    : status === 'failed'
      ? 'Needs attention'
      : ready
        ? 'Ready to submit'
        : 'Incomplete'

  return (
    <article id={`bulk-product-${productId}`} className="scroll-mt-24">
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              aria-label={`${expanded ? 'Collapse' : 'Expand'} product ${productNumber}`}
              aria-expanded={expanded}
              onClick={onToggle}
            >
              <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? '' : '-rotate-90'}`} />
            </Button>
            <button type="button" className="min-w-0 text-left" onClick={onToggle}>
              <span className="block text-xs font-medium uppercase text-ink-500">Product {productNumber}</span>
              <span className="block truncate font-semibold text-ink">{values.name.trim() || 'New product'}</span>
            </button>
            <Badge tone={status === 'success' || ready ? 'success' : status === 'failed' ? 'danger' : 'warning'}>
              {validationLabel}
            </Badge>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label={`Duplicate product ${productNumber}`} onClick={() => onDuplicate(snapshot())}>
              <Copy className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove product ${productNumber}`}
              disabled={disabled}
              onClick={onRemove}
            >
              <Trash2 className="h-4 w-4 text-danger-600" />
            </Button>
          </div>
          {!expanded && (
            <dl className="grid w-full grid-cols-2 gap-x-4 gap-y-1 border-t border-ink-100 pt-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-ink-500">Category</dt><dd className="truncate text-ink">{categories.find((category) => category.id === values.categoryId)?.name || 'Not selected'}</dd></div>
              <div><dt className="text-xs text-ink-500">Price</dt><dd className="text-ink">{values.price > 0 ? formatCurrency(values.price) : 'Not set'}</dd></div>
              <div><dt className="text-xs text-ink-500">Stock</dt><dd className="text-ink">{values.stock || 0}</dd></div>
              <div><dt className="text-xs text-ink-500">Images</dt><dd className="text-ink">{images.length} added</dd></div>
            </dl>
          )}
        </CardHeader>

        {expanded && (
          <CardBody className="space-y-6">
            {errors.length > 0 && (
              <Alert tone="danger" title="This product needs attention">
                <ul className="list-inside list-disc space-y-1">{errors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul>
              </Alert>
            )}

            <section>
              <h3 className="mb-4 text-sm font-semibold text-ink">Basics</h3>
              <div className="grid gap-5 sm:grid-cols-2">
                <Input
                  className="sm:col-span-2"
                  label="Product name"
                  placeholder="e.g. 3-Seater Fabric Sofa"
                  error={fieldErrors.name?.message}
                  disabled={disabled}
                  {...register('name', {
                    required: 'A product name is required',
                    minLength: { value: 3, message: 'Use at least 3 characters' },
                  })}
                />
                <Input label="Brand" placeholder="e.g. Your store name" disabled={disabled} {...register('brand')} />
                <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {categoryLevels.map((options, levelIndex) => (
                    <Select
                      key={levelIndex}
                      label={levelIndex === 0 ? 'Main category' : `Subcategory level ${levelIndex + 1}`}
                      placeholder={levelIndex === 0 ? 'Select a main category' : 'Select a subcategory'}
                      value={categoryPath[levelIndex] ? String(categoryPath[levelIndex]) : ''}
                      onChange={(event) => {
                        const nextId = Number(event.target.value)
                        const nextPath = categoryPath.slice(0, levelIndex)
                        if (Number.isInteger(nextId) && nextId > 0) nextPath.push(nextId)
                        setCategoryPath(nextPath)
                        setValue('categoryId', nextId, { shouldValidate: true })
                      }}
                      options={options.map((category) => ({ label: category.name, value: String(category.id) }))}
                      disabled={disabled}
                    />
                  ))}
                </div>
                <Select label="Condition" options={CONDITION_OPTIONS} disabled={disabled} {...register('conditionType')} />
                <Input label="SKU (optional)" placeholder="e.g. MAV-SOFA-3S" disabled={disabled} {...register('sku')} />
                <div className="sm:col-span-2">
                  <Textarea
                    label="Short description"
                    rows={2}
                    placeholder="A one-line summary shown on product cards."
                    error={fieldErrors.shortDescription?.message}
                    disabled={disabled}
                    {...register('shortDescription', {
                      maxLength: { value: SHORT_DESC_MAX, message: `Keep it under ${SHORT_DESC_MAX} characters` },
                    })}
                  />
                  <p className="mt-1.5 text-right text-xs text-ink-500">{(values.shortDescription ?? '').length}/{SHORT_DESC_MAX}</p>
                </div>
                <Textarea
                  className="sm:col-span-2"
                  label="Full description"
                  rows={5}
                  placeholder="Describe the product and what is included."
                  disabled={disabled}
                  {...register('description')}
                />
              </div>
            </section>

            <section>
              <h3 className="mb-4 text-sm font-semibold text-ink">Pricing &amp; stock</h3>
              <div className="grid gap-5 sm:grid-cols-2">
                <Input
                  label="Price (TZS)"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  error={fieldErrors.price?.message}
                  disabled={disabled}
                  {...register('price', {
                    required: 'A price is required',
                    valueAsNumber: true,
                    min: { value: 1, message: 'Price must be at least 1 TZS' },
                  })}
                />
                <Input
                  label="Compare-at price (TZS)"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  hint="Optional. Shown crossed out to indicate a discount."
                  error={fieldErrors.compareAtPrice?.message}
                  disabled={disabled}
                  {...register('compareAtPrice', {
                    valueAsNumber: true,
                    validate: (value) => !value || value > getValues('price') || 'Compare-at price must be higher than the price',
                  })}
                />
                <Input
                  label="Stock quantity"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  error={fieldErrors.stock?.message}
                  disabled={disabled}
                  {...register('stock', {
                    required: 'Stock is required',
                    valueAsNumber: true,
                    min: { value: 0, message: 'Stock cannot be negative' },
                  })}
                />
                <Input
                  label="Low-stock threshold"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  hint="Alert when stock falls to this level."
                  error={fieldErrors.lowStockThreshold?.message}
                  disabled={disabled}
                  {...register('lowStockThreshold', {
                    valueAsNumber: true,
                    min: { value: 0, message: 'Threshold cannot be negative' },
                  })}
                />
              </div>
            </section>

            <section>
              <div className="mb-4 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-ink">Images</h3>
                <Badge tone={images.length ? 'success' : 'warning'} size="sm">{images.length} added</Badge>
              </div>
              <div className="space-y-4">
                <FileDropzone
                  disabled={disabled}
                  multiple
                  label="Upload product photos from your device"
                  hint="JPG, PNG or WebP · up to 10 MB each"
                  onFiles={(files) => uploadFiles(files)}
                />
                {uploadProgress && (
                  <div aria-live="polite" className="space-y-2">
                    <div className="flex justify-between text-xs text-ink-600">
                      <span>Uploading images</span><span>{uploadProgress.completed} of {uploadProgress.total}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                      <div className="h-full bg-ink transition-all" style={{ width: `${(uploadProgress.completed / uploadProgress.total) * 100}%` }} />
                    </div>
                  </div>
                )}
                {uploadFailures.length > 0 && (
                  <Alert tone="danger" title="Some images could not be uploaded">
                    <ul className="list-inside list-disc space-y-1">{uploadFailures.map((failure) => <li key={failure}>{failure}</li>)}</ul>
                  </Alert>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button type="button" variant="outline" disabled={disabled} onClick={() => setCameraOpen(true)}>
                    <ImagePlus className="h-4 w-4" /> Take photo
                  </Button>
                  <UniversalImagePicker
                    open={cameraOpen}
                    onClose={() => setCameraOpen(false)}
                    multiple
                    onFiles={(files) => uploadFiles(files, 'camera')}
                  />
                  <span className="text-xs text-ink-500">JPG, PNG or WebP · 10 MB maximum each</span>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <Input
                    className="flex-1"
                    label="Image URL (optional)"
                    placeholder="https://…"
                    value={imageUrlInput}
                    disabled={disabled}
                    onChange={(event) => setImageUrlInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        addImage(imageUrlInput)
                      }
                    }}
                  />
                  <Button type="button" variant="outline" disabled={disabled} onClick={() => addImage(imageUrlInput)}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add image
                  </Button>
                </div>
                {suggestions.length > 0 && (
                  <div>
                    <p className="mb-2 text-sm font-medium text-ink">Suggested photos</p>
                    <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
                      {suggestions.map((photo) => {
                        const url = imgCard(photo)
                        return (
                          <button
                            key={photo}
                            type="button"
                            disabled={disabled}
                            aria-label="Add suggested image"
                            onClick={() => addImage(url)}
                            className="group relative aspect-square overflow-hidden rounded-lg border border-ink-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 disabled:opacity-60"
                          >
                            <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
                            <span className="absolute inset-0 flex items-center justify-center bg-ink/0 text-white opacity-0 transition group-hover:bg-ink/40 group-hover:opacity-100">
                              <Plus className="h-5 w-5" aria-hidden="true" />
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                {images.length === 0 ? (
                  <div>
                    <p className={`rounded-lg border border-dashed px-4 py-6 text-center text-sm ${imageError ? 'border-danger-300 text-danger-700' : 'border-ink-200 text-ink-500'}`}>
                      No images yet. Add at least one product photo.
                    </p>
                    {imageError && <p role="alert" className="mt-1 text-xs text-danger-600">{imageError}</p>}
                  </div>
                ) : (
                  <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                    {images.map((url, index) => (
                      <li key={`${url}-${index}`} className="space-y-2">
                        <div className="relative aspect-square overflow-hidden rounded-lg border border-ink-200">
                          <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
                          {index === 0 && <span className="absolute left-2 top-2"><Badge tone="dark" size="sm" icon={<Star className="h-3 w-3" />}>Primary</Badge></span>}
                          <button type="button" aria-label="Remove image" disabled={disabled} onClick={() => removeImage(index)} className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-danger-600 shadow-card disabled:opacity-50">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button type="button" aria-label="Move image left" disabled={disabled || index === 0} onClick={() => moveImage(index, -1)} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-ink-200 text-ink disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                          <button type="button" aria-label="Move image right" disabled={disabled || index === images.length - 1} onClick={() => moveImage(index, 1)} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-ink-200 text-ink disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
                          {index !== 0 && <button type="button" disabled={disabled} onClick={() => makePrimary(index)} className="ml-auto text-xs font-medium text-ink underline underline-offset-2 disabled:opacity-50">Make primary</button>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-ink">Options &amp; variants</h3>
                <Button size="sm" variant="outline" disabled={disabled} onClick={addOption}><Plus className="h-3.5 w-3.5" /> Add option</Button>
              </div>
              {options.length === 0 ? (
                <p className="text-sm text-ink-500">No options. The product will have a single default variant. Add options such as colour or size to create variants.</p>
              ) : (
                <div className="space-y-4">
                  {options.map((option, index) => (
                    <div key={index} className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
                      <Input label="Option name" placeholder="e.g. Colour" value={option.name} disabled={disabled} onChange={(event) => updateOption(index, { name: event.target.value })} />
                      <Input label="Values (comma separated)" placeholder="e.g. Stone Beige, Charcoal" value={option.valuesText} disabled={disabled} onChange={(event) => updateOption(index, { valuesText: event.target.value })} />
                      <Button variant="ghost" size="icon" disabled={disabled} aria-label="Remove option" onClick={() => removeOption(index)}><Trash2 className="h-4 w-4 text-danger-600" /></Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-4 rounded-lg border border-ink-200">
                <div className="border-b border-ink-200 px-4 py-2.5">
                  <p className="text-sm font-medium text-ink">Variant preview</p>
                  <p className="text-xs text-ink-500">{variantPreview.length} variant{variantPreview.length === 1 ? '' : 's'} generated from your options.</p>
                </div>
                <ul className="divide-y divide-ink-100">
                  {variantPreview.slice(0, 8).map((variant, index) => (
                    <li key={index} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                      <span className="truncate text-ink">{variant.name}</span>
                      <span className="flex items-center gap-4 text-ink-500"><span>{values.price > 0 ? formatCurrency(values.price) : '—'}</span><span>~{variant.stock} in stock</span></span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="border-t border-ink-100 pt-5">
              <Checkbox
                label="This product meets RAGIZE's catalogue guidelines."
                description="Accurate details, genuine imagery and no prohibited items. Products are submitted for review."
                error={guidelinesError ?? undefined}
                disabled={disabled}
                {...register('guidelines')}
              />
            </section>
          </CardBody>
        )}
      </Card>
    </article>
  )
})