import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  Alert,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Checkbox,
  EmptyState,
  FileDropzone,
  Input,
  Modal,
  PageHeader,
  Radio,
  Select,
  Textarea,
} from '@/components/ui'
import { ProductCard } from '@/components/products/ProductCard'
import {
  useAuthStore,
  type ProductFormValues,
} from '@/context'
import { toast } from '@/context/uiStore'
import { categoryService, sellerService } from '@/services'
import { errorMessage } from '@/services/apiClient'
import { uploadImage } from '@/services/uploadService'
import { UniversalImagePicker } from '@/components/common/UniversalImagePicker'
import { PHOTOS, imgCard } from '@/content/images'
import type { Category, ConditionType, Product, ProductStatus } from '@/types'
import { cn, discountPercent, formatCurrency, slugify } from '@/lib/utils'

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
  status: ProductStatus
  guidelines: boolean
}

interface OptionDraft {
  name: string
  valuesText: string
}

interface ProductImageDraft {
  id?: number
  imageUrl: string
}

const CONDITION_OPTIONS = [
  { label: 'New', value: 'new' },
  { label: 'Used', value: 'used' },
  { label: 'Refurbished', value: 'refurbished' },
]

const SHORT_DESC_MAX = 200

export default function SellerProductFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.session?.user)
  const sellerId = user?.sellerId ?? null
  const parsedProductId = id ? Number(id) : null
  const productId = parsedProductId != null && Number.isInteger(parsedProductId) && parsedProductId > 0
    ? parsedProductId
    : null
  const isEdit = id !== undefined
  const [product, setProduct] = useState<Product | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [categoryPath, setCategoryPath] = useState<number[]>([])
  const [categoryPathLoading, setCategoryPathLoading] = useState(false)
  const [categoryPathError, setCategoryPathError] = useState<string | null>(null)
  const [productLoading, setProductLoading] = useState(isEdit)
  const [productLoadError, setProductLoadError] = useState<string | null>(null)
  const [categoryLoading, setCategoryLoading] = useState(true)
  const [categoryLoadError, setCategoryLoadError] = useState<string | null>(null)
  const [images, setImages] = useState<ProductImageDraft[]>([])
  const [options, setOptions] = useState<OptionDraft[]>([])
  const [imageUrlInput, setImageUrlInput] = useState('')
  const [uploadingImages, setUploadingImages] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ completed: number; total: number } | null>(null)
  const [imageUploadError, setImageUploadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const submittedRef = useRef(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const categorySelectionRequest = useRef(0)

  const loadCategories = useCallback(async () => {
    setCategoryLoading(true)
    setCategoryLoadError(null)
    try {
      const result = await categoryService.listCategories({ status: 'active', pageSize: 500 })
      setCategories(result.items)
    } catch (error) {
      setCategoryLoadError(errorMessage(error, 'Categories could not be loaded.'))
    } finally {
      setCategoryLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadCategories()
  }, [loadCategories])

  useEffect(() => {
    if (!isEdit || productId == null) {
      setProduct(null)
      setProductLoading(false)
      setProductLoadError(null)
      return
    }

    let active = true
    setProduct(null)
    setProductLoading(true)
    setProductLoadError(null)
    void sellerService.fetchSellerProduct(productId)
      .then((loadedProduct) => {
        if (active) setProduct(loadedProduct)
      })
      .catch((error) => {
        if (active) setProductLoadError(errorMessage(error, 'Product could not be loaded.'))
      })
      .finally(() => {
        if (active) setProductLoading(false)
      })

    return () => {
      active = false
    }
  }, [isEdit, productId])

  const primaryVariant = product?.variants.find((variant) => variant.isDefault) ?? product?.variants[0]
  const defaultValues = useMemo<FormValues>(
    () => ({
      name: product?.name ?? '',
      brand: product?.brand ?? '',
      categoryId: product?.categoryId ?? 0,
      conditionType: product?.conditionType ?? 'new',
      shortDescription: product?.shortDescription ?? '',
      description: product?.description ?? '',
      price: primaryVariant?.price ?? 0,
      compareAtPrice: primaryVariant?.compareAtPrice ?? 0,
      sku: primaryVariant?.sku ?? '',
      stock: product ? product.variants.reduce((sum, variant) => sum + variant.stock, 0) : 0,
      lowStockThreshold: primaryVariant?.lowStockThreshold ?? 5,
      status: product?.status ?? 'draft',
      guidelines: false,
    }),
    [primaryVariant, product],
  )

  const {
    register,
    handleSubmit,
    watch,
    reset,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({ mode: 'onTouched', defaultValues })

  useEffect(() => {
    if (isEdit && product) {
      reset(defaultValues)
      setImages(product.images.map((image) => ({ id: image.id, imageUrl: image.imageUrl })))
      setOptions(product.optionTypes.map((option) => ({ name: option.name, valuesText: option.values.join(', ') })))
    } else if (!isEdit) {
      reset(defaultValues)
      setImages([])
      setOptions([])
    }
  }, [defaultValues, isEdit, product, reset])

  useEffect(() => {
    if (!isEdit || !product?.categorySlug) {
      if (!isEdit) setCategoryPath([])
      return
    }

    let active = true
    const categorySlug = product.categorySlug
    setCategoryPathLoading(true)
    setCategoryPathError(null)
    void (async () => {
      const detail = await categoryService.getCategory(categorySlug)
      const intermediateChildren = await Promise.all(
        detail.breadcrumb.slice(0, -1).map(async (ancestor) =>
          (await categoryService.listCategories({ status: 'active', parentId: ancestor.id })).items,
        ),
      )
      if (!active) return

      const pathCategories = [
        ...detail.breadcrumb,
        ...intermediateChildren.flat(),
        ...detail.children,
      ]
      setCategories((current) => {
        const byId = new Map(current.map((category) => [category.id, category]))
        pathCategories.forEach((category) => byId.set(category.id, { ...byId.get(category.id), ...category }))
        return Array.from(byId.values())
      })
      setCategoryPath(detail.breadcrumb.map((category) => category.id))
    })()
      .catch((error: unknown) => {
        if (active) setCategoryPathError(errorMessage(error, 'The product category path could not be loaded.'))
      })
      .finally(() => {
        if (active) setCategoryPathLoading(false)
      })

    return () => {
      active = false
    }
  }, [isEdit, product])

  const nameValue = watch('name') ?? ''
  const priceValue = watch('price') || 0
  const compareAtValue = watch('compareAtPrice') || 0
  const stockValue = watch('stock') || 0
  const categoryIdValue = watch('categoryId')
  const statusValue = watch('status')
  const shortDescriptionValue = watch('shortDescription') ?? ''

  const categoryLevels = useMemo(() => {
    const levels: Category[][] = []
    let parentId: number | null = null
    const seen = new Set<number>()
    while (true) {
      const options = categories.filter((category) =>
        parentId === null ? category.parentId === null : category.parentId === parentId,
      )
      if (options.length === 0) break
      levels.push(options)
      const selectedId = categoryPath[levels.length - 1]
      if (selectedId === undefined) break
      if (seen.has(selectedId)) break
      seen.add(selectedId)
      parentId = selectedId
    }
    return levels
  }, [categories, categoryPath])

  const categorySlug = categories.find((c) => c.id === categoryIdValue)?.slug
  const photoGroup: readonly string[] =
    categorySlug && categorySlug in PHOTOS ? PHOTOS[categorySlug as keyof typeof PHOTOS] : PHOTOS.furniture
  const suggestions = photoGroup.slice(0, 8)

  const discount = discountPercent(priceValue, compareAtValue || null)

  const parsedOptions = useMemo(
    () =>
      options
        .map((option) => ({
          name: option.name.trim(),
          values: option.valuesText
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
        }))
        .filter((option) => option.name && option.values.length > 0),
    [options],
  )

  const variantPreview = useMemo(() => {
    if (parsedOptions.length === 0) {
      return [{ name: 'Default', price: priceValue, stock: stockValue }]
    }
    let combos: Array<Record<string, string>> = [{}]
    parsedOptions.forEach((option) => {
      combos = combos.flatMap((combo) => option.values.map((value) => ({ ...combo, [option.name]: value })))
    })
    const perVariant = Math.max(1, Math.floor(stockValue / combos.length))
    return combos.map((combo, index) => ({
      name: Object.values(combo).join(' / ') || 'Default',
      price: priceValue,
      stock: index === 0 ? stockValue - perVariant * (combos.length - 1) : perVariant,
    }))
  }, [parsedOptions, priceValue, stockValue])

  const completion = useMemo(() => {
    const checks = [
      nameValue.trim().length > 1,
      !!categoryIdValue,
      shortDescriptionValue.trim().length > 10,
      (watch('description') ?? '').trim().length > 20,
      priceValue > 0,
      images.length > 0,
    ]
    return Math.round((checks.filter(Boolean).length / checks.length) * 100)
  }, [nameValue, categoryIdValue, shortDescriptionValue, priceValue, images, watch])

  if (isEdit && (productLoading || (
    productId !== null && product?.id !== productId && productLoadError === null
  ))) {
    return (
      <div className="space-y-6">
        <PageHeader title="Edit product" breadcrumbs={<Breadcrumbs items={[{ label: 'Products', to: '/seller/products' }, { label: 'Edit' }]} />} />
        <div className="flex items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-4 py-12 text-sm text-ink-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading product…
        </div>
      </div>
    )
  }

  if (isEdit && (!product || product.sellerId !== sellerId)) {
    return (
      <div className="space-y-6">
        <PageHeader title="Edit product" breadcrumbs={<Breadcrumbs items={[{ label: 'Products', to: '/seller/products' }, { label: 'Edit' }]} />} />
        <EmptyState
          icon={<ImagePlus className="h-5 w-5" />}
          title={productLoadError ? 'Could not load product' : 'Product not found'}
          description={productLoadError ?? 'This product does not exist or does not belong to your store.'}
          action={{ label: 'Back to products', to: '/seller/products' }}
        />
      </div>
    )
  }

  const uploadSelectedImages = async (files: File[], source: 'camera' | 'gallery') => {
    const remaining = Math.max(0, 20 - images.length)
    if (remaining === 0) {
      setImageUploadError('A product can have at most 20 images.')
      return
    }
    setImageUploadError(null)
    setUploadingImages(true)
    try {
      const selected = files.slice(0, remaining)
      let completed = 0
      setUploadProgress({ completed, total: selected.length })
      const results = await Promise.allSettled(selected.map((file) =>
        uploadImage(file, source).finally(() => {
          completed += 1
          setUploadProgress({ completed, total: selected.length })
        }),
      ))
      const uploaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
      if (uploaded.length > 0) {
        setImages((previous) => {
          const urls = new Set(previous.map((image) => image.imageUrl))
          const uniqueUploads = uploaded.flatMap((image) => {
            if (urls.has(image.url)) return []
            urls.add(image.url)
            return [{ imageUrl: image.url }]
          })
          return [...previous, ...uniqueUploads]
        })
      }
      const failed = results.flatMap((result, index) =>
        result.status === 'rejected'
          ? [`${selected[index].name}: ${errorMessage(result.reason, 'Upload failed.')}`]
          : [],
      )
      if (files.length > remaining) failed.unshift(`Only ${remaining} additional image${remaining === 1 ? '' : 's'} can be added.`)
      setImageUploadError(failed.length ? failed.join(' ') : null)
    } finally {
      setUploadingImages(false)
      setUploadProgress(null)
    }
  }

  const addImage = (url: string) => {
    const trimmed = url.trim()
    if (!trimmed) return
    if (uploadingImages) return
    if (images.some((image) => image.imageUrl === trimmed)) return
    if (images.length >= 20) {
      setImageUploadError('A product can have at most 20 images.')
      return
    }
    setImages((prev) => [...prev, { imageUrl: trimmed }])
    setImageUploadError(null)
    setImageUrlInput('')
  }

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index))
  }

  const moveImage = (index: number, direction: -1 | 1) => {
    setImages((prev) => {
      const next = [...prev]
      const target = index + direction
      if (target < 0 || target >= next.length) return prev
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const makePrimary = (index: number) => {
    setImages((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      return [item, ...next]
    })
  }

  const addOption = () => setOptions((prev) => [...prev, { name: '', valuesText: '' }])
  const removeOption = (index: number) => setOptions((prev) => prev.filter((_, i) => i !== index))
  const updateOption = (index: number, patch: Partial<OptionDraft>) =>
    setOptions((prev) => prev.map((option, i) => (i === index ? { ...option, ...patch } : option)))

  const previewProduct: Product = {
    id: product?.id ?? -1,
    sellerId: sellerId ?? 0,
    categoryId: categoryIdValue ?? null,
    name: nameValue || 'Untitled product',
    slug: slugify(nameValue || 'preview'),
    shortDescription: watch('shortDescription') ?? null,
    description: watch('description') ?? null,
    brand: watch('brand') ?? null,
    conditionType: watch('conditionType') ?? 'new',
    status: 'active',
    currency: 'TZS',
    createdAt: product?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    categoryName: categories.find((c) => c.id === categoryIdValue)?.name,
    images: images.map(({ imageUrl: url }, index) => ({
      id: index,
      productId: -1,
      imageUrl: url,
      altText: nameValue,
      sortOrder: index,
      isPrimary: index === 0,
    })),
    variants: variantPreview.map((variant, index) => ({
      id: index,
      productId: -1,
      sku: watch('sku')?.trim() ? `${watch('sku')}-${index + 1}` : 'Auto-generated',
      variantName: variant.name,
      price: variant.price,
      compareAtPrice: compareAtValue > priceValue ? compareAtValue : null,
      costPrice: null,
      weightGrams: null,
      isDefault: index === 0,
      isActive: true,
      options: {},
      stock: variant.stock,
      lowStockThreshold: watch('lowStockThreshold') ?? 5,
    })),
    optionTypes: parsedOptions,
    rating: product?.rating ?? 0,
    reviewCount: product?.reviewCount ?? 0,
    soldCount: product?.soldCount ?? 0,
    tags: [],
  }

  const save = (status: ProductStatus) => {
    void handleSubmit(async (values) => {
      if (submittedRef.current) return
      if (!Number.isInteger(values.categoryId) || values.categoryId < 1) {
        toast.error('Choose a product category', 'Select a category with no further subcategories before saving.')
        return
      }
      if (images.length === 0) {
        toast.error('At least one image is required', 'Add a product photo before saving.')
        return
      }
      if (status !== 'draft' && !values.guidelines) {
        toast.error('Confirm the guidelines', 'Please confirm the product meets RAGIZE guidelines before publishing.')
        return
      }

      const payload: ProductFormValues = {
        name: values.name.trim(),
        categoryId: values.categoryId,
        categoryPath,
        shortDescription: values.shortDescription.trim(),
        description: values.description.trim(),
        brand: values.brand.trim(),
        conditionType: values.conditionType,
        status,
        images: images.map((image) => image.imageUrl),
        price: values.price,
        compareAtPrice:
          values.compareAtPrice && values.compareAtPrice > values.price ? values.compareAtPrice : null,
        sku: values.sku.trim(),
        stock: values.stock,
        lowStockThreshold: values.lowStockThreshold,
        options: parsedOptions,
        sellerId: sellerId ?? 0,
      }

      submittedRef.current = true
      setSaving(true)
      try {
        if (isEdit && product) {
          await sellerService.updateSellerProduct(product.id, payload, images.map((image) => ({
            id: image.id,
            imageUrl: image.imageUrl,
          })))
          toast.success('Product updated', values.name.trim())
        } else {
          await sellerService.createSellerProduct(payload)
          toast.success('Product created', values.name.trim())
        }
        navigate('/seller/products')
      } catch (error) {
        toast.error('Could not save product', errorMessage(error))
      } finally {
        submittedRef.current = false
        setSaving(false)
      }
    })()
  }

  const primaryLabel = statusValue === 'active' ? 'Publish' : statusValue === 'pending_review' ? 'Submit for review' : 'Save draft'

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit product' : 'Add product'}
        description={isEdit ? 'Update details, pricing, imagery and stock.' : 'Create a new listing for your store.'}
        breadcrumbs={
          <Breadcrumbs
            items={[{ label: 'Products', to: '/seller/products' }, { label: isEdit ? 'Edit' : 'New' }]}
          />
        }
        actions={
          <>
            {!isEdit && (
              <Button variant="outline" to="/seller/products/bulk">
                <Upload className="h-4 w-4" aria-hidden="true" />
                Bulk add products
              </Button>
            )}
            <Button variant="outline" to="/seller/products">
              Cancel
            </Button>
          </>
        }
      />

      <form className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start" onSubmit={(event) => event.preventDefault()}>
        <div className="space-y-6">
          {/* Basics */}
          <Card>
            <CardHeader>
              <CardTitle>Basics</CardTitle>
            </CardHeader>
            <CardBody className="grid gap-5 sm:grid-cols-2">
              <Input
                className="sm:col-span-2"
                label="Product name"
                placeholder="e.g. 3-Seater Fabric Sofa"
                error={errors.name?.message}
                {...register('name', {
                  required: 'A product name is required',
                  minLength: { value: 3, message: 'Use at least 3 characters' },
                })}
              />
              <Input
                label="Brand"
                placeholder="e.g. Your store name"
                error={errors.brand?.message}
                {...register('brand')}
              />
              <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {categoryLoading ? (
                  <p className="text-sm text-ink-500">Loading categories…</p>
                ) : categoryLoadError ? (
                  <p className="text-sm text-ink-500">Categories unavailable</p>
                ) : (
                  categoryLevels.map((options, levelIndex) => (
                    <Select
                      key={levelIndex}
                      label={levelIndex === 0 ? 'Main category' : `Subcategory level ${levelIndex + 1}`}
                      placeholder={levelIndex === 0 ? 'Select a main category' : 'Select a subcategory'}
                      value={categoryPath[levelIndex] ? String(categoryPath[levelIndex]) : ''}
                      onChange={async (event) => {
                        const nextId = Number(event.target.value)
                        const nextPath = categoryPath.slice(0, levelIndex)
                        const selected = options.find((category) => category.id === nextId)
                        if (!selected) {
                          categorySelectionRequest.current += 1
                          setCategoryPath(nextPath)
                          setValue('categoryId', 0, { shouldValidate: true })
                          setCategoryPathError(null)
                          return
                        }

                        nextPath.push(nextId)
                        setCategoryPath(nextPath)
                        setValue('categoryId', 0, { shouldValidate: true })
                        setCategoryPathError(null)
                        const requestId = ++categorySelectionRequest.current
                        try {
                          const children = await categoryService.listCategories({
                            status: 'active',
                            parentId: nextId,
                          })
                          if (requestId !== categorySelectionRequest.current) return
                          setCategories((current) => {
                            const byId = new Map(current.map((category) => [category.id, category]))
                            children.items.forEach((category) => byId.set(category.id, category))
                            return Array.from(byId.values())
                          })
                          setValue('categoryId', children.items.length === 0 ? nextId : 0, {
                            shouldValidate: true,
                          })
                        } catch (error) {
                          if (requestId === categorySelectionRequest.current) {
                            setCategoryPathError(errorMessage(error, 'Subcategories could not be loaded.'))
                          }
                        }
                      }}
                      options={options.map((category) => ({ label: category.name, value: String(category.id) }))}
                      error={levelIndex === categoryLevels.length - 1 ? errors.categoryId?.message : undefined}
                      disabled={options.length === 0 || categoryPathLoading}
                    />
                  ))
                )}
              </div>
              {categoryPathError && (
                <Alert tone="danger" title="Category selection could not be loaded">
                  {categoryPathError}
                </Alert>
              )}
              {categoryLoadError ? (
                <div className="sm:col-span-2">
                  <Alert tone="danger" title="Categories could not be loaded">
                    <span>{categoryLoadError} </span>
                    <button type="button" className="font-medium underline" onClick={loadCategories}>
                      Try again
                    </button>
                  </Alert>
                </div>
              ) : !categoryLoading && categories.length === 0 ? (
                <p className="sm:col-span-2 text-sm text-ink-500" role="status">
                  No active categories are available right now.
                </p>
              ) : !categoryLoading && !categoryPathLoading && product?.categoryId &&
                !categories.some((category) => category.id === product.categoryId) ? (
                <p className="sm:col-span-2 text-sm text-gold-700" role="status">
                  This product’s current category is inactive. Choose an active category before saving.
                </p>
              ) : null}
              <Select
                label="Condition"
                options={CONDITION_OPTIONS}
                error={errors.conditionType?.message}
                {...register('conditionType', { required: 'Select a condition' })}
              />
              <Input
                label="SKU (optional)"
                placeholder="e.g. MAV-SOFA-3S"
                error={errors.sku?.message}
                {...register('sku')}
              />
              <div className="sm:col-span-2">
                <Textarea
                  label="Short description"
                  rows={2}
                  placeholder="A one-line summary shown on product cards."
                  error={errors.shortDescription?.message}
                  {...register('shortDescription', {
                    maxLength: { value: SHORT_DESC_MAX, message: `Keep it under ${SHORT_DESC_MAX} characters` },
                  })}
                />
                <p
                  className={cn(
                    'mt-1.5 text-right text-xs',
                    shortDescriptionValue.length > SHORT_DESC_MAX ? 'text-danger-600' : 'text-ink-500',
                  )}
                >
                  {shortDescriptionValue.length}/{SHORT_DESC_MAX}
                </p>
              </div>
              <Textarea
                className="sm:col-span-2"
                label="Full description"
                rows={5}
                placeholder="Describe materials, dimensions and what is included."
                error={errors.description?.message}
                {...register('description')}
              />
            </CardBody>
          </Card>

          {/* Pricing */}
          <Card>
            <CardHeader>
              <CardTitle>Pricing &amp; stock</CardTitle>
            </CardHeader>
            <CardBody className="grid gap-5 sm:grid-cols-2">
              <Input
                label="Price (TZS)"
                type="number"
                inputMode="numeric"
                min={0}
                error={errors.price?.message}
                {...register('price', {
                  required: 'A price is required',
                  valueAsNumber: true,
                  min: { value: 1, message: 'Price must be greater than zero' },
                })}
              />
              <Input
                label="Compare-at price (TZS)"
                type="number"
                inputMode="numeric"
                min={0}
                hint="Optional. Shown crossed out to indicate a discount."
                error={errors.compareAtPrice?.message}
                {...register('compareAtPrice', {
                  valueAsNumber: true,
                  validate: (value) =>
                    !value || value > getValues('price') || 'Compare-at price must be higher than the price',
                })}
              />
              <Input
                label="Stock quantity"
                type="number"
                inputMode="numeric"
                min={0}
                error={errors.stock?.message}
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
                error={errors.lowStockThreshold?.message}
                {...register('lowStockThreshold', {
                  valueAsNumber: true,
                  min: { value: 0, message: 'Threshold cannot be negative' },
                })}
              />
              {discount > 0 && (
                <div className="sm:col-span-2">
                  <Alert tone="success" title={`${discount}% discount`}>
                    Customers will see {formatCurrency(priceValue)} against a {formatCurrency(compareAtValue)}{' '}
                    compare-at price.
                  </Alert>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Images */}
          <Card>
            <CardHeader>
              <CardTitle>Images</CardTitle>
              <Badge tone={images.length ? 'success' : 'warning'} size="sm">
                {images.length} added
              </Badge>
            </CardHeader>
            <CardBody className="space-y-5">
              <FileDropzone
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={uploadingImages || images.length >= 20}
                label="Upload product photos from your device"
                hint="JPG, PNG or WebP · up to 10 MB each"
                onFiles={(files) => uploadSelectedImages(files, 'gallery')}
              />
              <div className="flex justify-end">
                <Button type="button" variant="outline" disabled={uploadingImages || images.length >= 20} onClick={() => setCameraOpen(true)}>
                  <ImagePlus className="h-4 w-4" /> Take photo
                </Button>
              </div>
              <UniversalImagePicker
                open={cameraOpen}
                onClose={() => setCameraOpen(false)}
                multiple
                onFiles={(files) => uploadSelectedImages(files, 'camera')}
              />
              {uploadingImages && (
                <div className="space-y-2" role="status">
                  <p className="flex items-center gap-2 text-sm text-ink-500">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Uploading images{uploadProgress ? ` (${uploadProgress.completed}/${uploadProgress.total})` : '…'}
                  </p>
                  {uploadProgress && (
                    <progress
                      className="h-2 w-full accent-ink"
                      max={uploadProgress.total}
                      value={uploadProgress.completed}
                      aria-label="Image upload progress"
                    />
                  )}
                </div>
              )}
              {imageUploadError && <Alert tone="danger" title="Some images could not be added">{imageUploadError}</Alert>}

              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  className="flex-1"
                  label="Image URL"
                  placeholder="https://…"
                  value={imageUrlInput}
                  disabled={uploadingImages || images.length >= 20}
                  onChange={(event) => setImageUrlInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addImage(imageUrlInput)
                    }
                  }}
                />
                <Button type="button" className="sm:mt-7" variant="outline" disabled={uploadingImages || images.length >= 20} onClick={() => addImage(imageUrlInput)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add image
                </Button>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium text-ink">Suggested photos</p>
                <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
                  {suggestions.map((photo) => {
                    const url = imgCard(photo)
                    return (
                      <button
                        key={photo}
                        type="button"
                        aria-label="Add suggested image"
                        onClick={() => addImage(url)}
                        className="group relative aspect-square overflow-hidden rounded-lg border border-ink-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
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

              {images.length === 0 ? (
                <p className="rounded-lg border border-dashed border-ink-200 px-4 py-6 text-center text-sm text-ink-500">
                  No images yet. Add at least one — the first image becomes the primary.
                </p>
              ) : (
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {images.map(({ id: imageId, imageUrl: url }, index) => (
                    <li key={imageId ?? `${url}-${index}`} className="space-y-2">
                      <div className="relative aspect-square overflow-hidden rounded-lg border border-ink-200">
                        <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
                        {index === 0 && (
                          <span className="absolute left-2 top-2">
                            <Badge tone="dark" size="sm" icon={<Star className="h-3 w-3" aria-hidden="true" />}>
                              Primary
                            </Badge>
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label="Remove image"
                          onClick={() => removeImage(index)}
                          className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-danger-600 shadow-card transition hover:bg-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Move image left"
                          disabled={index === 0 || uploadingImages}
                          onClick={() => moveImage(index, -1)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-ink-200 text-ink transition hover:bg-ink-50 disabled:opacity-40"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move image right"
                          disabled={index === images.length - 1 || uploadingImages}
                          onClick={() => moveImage(index, 1)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-ink-200 text-ink transition hover:bg-ink-50 disabled:opacity-40"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        {index !== 0 && (
                          <button
                            type="button"
                            onClick={() => makePrimary(index)}
                            className="ml-auto text-xs font-medium text-ink link-underline"
                          >
                            Make primary
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <p className="text-xs text-ink-500">
                Upload JPG, PNG or WebP files up to 10 MB.
              </p>
            </CardBody>
          </Card>

          {/* Options & variants */}
          <Card>
            <CardHeader>
              <CardTitle>Options &amp; variants</CardTitle>
              <Button size="sm" variant="outline" onClick={addOption}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add option
              </Button>
            </CardHeader>
            <CardBody className="space-y-5">
              {isEdit && (
                <p className="text-xs text-ink-500">
                  Variant options belong to this product and are preserved when its category changes.
                </p>
              )}
              {options.length === 0 ? (
                <p className="text-sm text-ink-500">
                  No options. The product will have a single default variant. Add an option such as “Colour” or
                  “Size” to create variants.
                </p>
              ) : (
                <div className="space-y-4">
                  {options.map((option, index) => (
                    <div key={index} className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
                      <Input
                        label="Option name"
                        placeholder="e.g. Colour"
                        value={option.name}
                        onChange={(event) => updateOption(index, { name: event.target.value })}
                      />
                      <Input
                        label="Values (comma separated)"
                        placeholder="e.g. Stone Beige, Charcoal, Sand"
                        value={option.valuesText}
                        onChange={(event) => updateOption(index, { valuesText: event.target.value })}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remove option"
                        onClick={() => removeOption(index)}
                      >
                        <Trash2 className="h-4 w-4 text-danger-600" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-lg border border-ink-200">
                <div className="border-b border-ink-200 px-4 py-2.5">
                  <p className="text-sm font-medium text-ink">Variant preview</p>
                  <p className="text-xs text-ink-500">
                    {variantPreview.length} variant{variantPreview.length === 1 ? '' : 's'} generated from your
                    options.
                  </p>
                </div>
                <ul className="divide-y divide-ink-100">
                  {variantPreview.slice(0, 8).map((variant, index) => (
                    <li key={index} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                      <span className="truncate text-ink">{variant.name}</span>
                      <span className="flex items-center gap-4 text-ink-500">
                        <span>{formatCurrency(variant.price)}</span>
                        <span>~{variant.stock} in stock</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardBody>
          </Card>

          {/* Publish */}
          <Card>
            <CardHeader>
              <CardTitle>Publish</CardTitle>
            </CardHeader>
            <CardBody className="space-y-4">
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium text-ink">Visibility when you save</legend>
                {[
                  { value: 'draft', label: 'Save as draft', description: 'Only visible to you.' },
                  ...(isEdit
                    ? [{ value: 'pending_review', label: 'Submit for review', description: 'RAGIZE reviews it before it goes live.' }]
                    : []),
                  { value: 'active', label: 'Publish now', description: 'Immediately visible to shoppers.' },
                ].map((option) => (
                  <Radio
                    key={option.value}
                    value={option.value}
                    label={option.label}
                    description={option.description}
                    {...register('status')}
                  />
                ))}
              </fieldset>

              <div className="border-t border-ink-200 pt-4">
                <Checkbox
                  label="This product meets RAGIZE's catalogue guidelines."
                  description="Accurate description, genuine imagery and no prohibited items."
                  error={errors.guidelines?.message}
                  {...register('guidelines')}
                />
              </div>
            </CardBody>
          </Card>
        </div>

        {/* Summary */}
        <aside className="space-y-6 lg:sticky lg:top-24">
          <Card>
            <CardBody className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-ink">Listing summary</h2>
                <span className="text-sm font-medium text-ink">{completion}%</span>
              </div>
              <div className="h-2 rounded-full bg-ink-100">
                <div className="h-2 rounded-full bg-ink transition-all" style={{ width: `${completion}%` }} />
              </div>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-ink-500">Price</dt>
                  <dd className="font-medium text-ink">{priceValue > 0 ? formatCurrency(priceValue) : '—'}</dd>
                </div>
                {discount > 0 && (
                  <div className="flex items-center justify-between">
                    <dt className="text-ink-500">Discount</dt>
                    <dd className="font-medium text-success-700">{discount}% off</dd>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <dt className="text-ink-500">Variants</dt>
                  <dd className="font-medium text-ink">{variantPreview.length}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-ink-500">Images</dt>
                  <dd className="font-medium text-ink">{images.length}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          <Button variant="outline" fullWidth onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4" aria-hidden="true" />
            Preview listing
          </Button>
        </aside>
      </form>

      <div className="sticky bottom-3 z-20 ml-auto flex w-full flex-col-reverse gap-3 rounded-xl border border-ink-200 bg-white/95 p-3 shadow-lift backdrop-blur sm:w-auto sm:flex-row sm:items-center lg:max-w-md">
        <Button variant="secondary" onClick={() => save('draft')} loading={saving} disabled={uploadingImages} fullWidth>
          Save draft
        </Button>
        <Button
          onClick={() => save(statusValue === 'active' ? 'active' : statusValue)}
          loading={saving}
          disabled={uploadingImages || (!isEdit && (categoryLoading || categoryLoadError !== null || categories.length === 0))}
          fullWidth
        >
          {isEdit ? 'Save changes' : primaryLabel}
        </Button>
      </div>

      {/* Preview modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Product preview"
        description="How this listing will look in the catalogue."
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setPreviewOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="max-w-xs">
          <ProductCard product={previewProduct} />
        </div>
        <p className="mt-4 text-xs text-ink-500">
          Preview only — the live listing uses the status you choose when saving.
        </p>
      </Modal>

      <div className="flex items-center gap-2 text-sm text-ink-500">
        <Save className="h-4 w-4" aria-hidden="true" />
        <span>
          Need help? Read the{' '}
          <Link to="/faq" className="link-underline">
            seller FAQ
          </Link>
          .
        </span>
      </div>
    </div>
  )
}
