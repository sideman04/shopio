import { useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, FileText, Upload, X } from 'lucide-react'
import { Alert, Badge, Button, Card, CardBody, PageHeader } from '@/components/ui'
import { toast } from '@/context/uiStore'
import {
  confirmBulkSellerProducts,
  previewBulkSellerProducts,
  type BulkProductImportResult,
  type BulkProductPreview,
} from '@/services/sellerService'
import { errorMessage } from '@/services/apiClient'
import { downloadDocument } from '@/services/documentService'
import { formatFileSize } from '@/services/uploadService'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const TEMPLATE_PATH = '/sellers/products/bulk/template'

function csvCell(value: string | number): string {
  let text = String(value)
  if (typeof value === 'string' && /^[\s\x00-\x20]*[=+\-@]/.test(value)) {
    text = `'${text}`
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function displayField(field: string): string {
  const fieldLabels: Record<string, string> = {
    name: 'Product name',
    category: 'Category',
    category_id: 'Category',
    brand: 'Brand',
    condition_type: 'Condition',
    short_description: 'Short description',
    description: 'Description',
    sku: 'SKU',
    price: 'Price',
    stock: 'Stock',
    compare_at_price: 'Compare-at price',
    low_stock_threshold: 'Low-stock threshold',
    image_urls: 'Product images',
    attributes: 'Product attributes',
    images: 'Product images',
    variants: 'Product options',
    row: 'Duplicate product',
  }
  if (fieldLabels[field]) return fieldLabels[field]
  if (/^variants\.\d+\.price$/.test(field)) return 'Price'
  if (/^variants\.\d+\.stock$/.test(field)) return 'Stock'
  if (/^variants\.\d+\.sku$/.test(field)) return 'SKU'
  if (/^variants\.\d+\.compare_at_price$/.test(field)) return 'Compare-at price'
  if (/^images\.\d+\.image_url$/.test(field)) return 'Product images'
  return 'Product details'
}

function saveCsv(filename: string, rows: Array<Array<string | number>>) {
  const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function errorReportRows(preview: BulkProductPreview | null, result: BulkProductImportResult | null) {
  const rows: Array<Array<string | number>> = [['Row', 'Product', 'Field', 'Problem', 'Suggested correction']]
  preview?.preview.forEach((item) => {
    item.errors.forEach((error) => rows.push([
      item.row,
      item.data.name,
      displayField(error.field),
      error.message,
      error.suggestion,
    ]))
  })
  result?.results.forEach((item) => {
    if (item.status === 'pending_moderation') return
    if (Array.isArray(item.errors)) {
      item.errors.forEach((message) => rows.push([item.row, item.name, 'Product', message, 'Review the product information and try again.']))
      return
    }
    Object.entries(item.errors).forEach(([field, messages]) => {
      messages.forEach((message) => rows.push([
        item.row,
        item.name,
        displayField(field),
        message,
        'Correct this field before uploading the row again.',
      ]))
    })
  })
  return rows
}

function stepTone(active: boolean, complete: boolean) {
  if (active) return 'border-ink bg-ink text-white'
  if (complete) return 'border-success-200 bg-success-50 text-success-800'
  return 'border-ink-200 bg-white text-ink-600'
}

export default function SellerBulkProductsPage() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<BulkProductPreview | null>(null)
  const [result, setResult] = useState<BulkProductImportResult | null>(null)
  const [busy, setBusy] = useState<'template' | 'preview' | 'submit' | null>(null)
  const [dragging, setDragging] = useState(false)

  const selectFile = (selected: File | undefined) => {
    if (!selected) return
    const extension = selected.name.split('.').pop()?.toLowerCase()
    if (extension !== 'csv' && extension !== 'xlsx') {
      toast.error('Unsupported file', 'Choose a CSV or XLSX product spreadsheet.')
      return
    }
    if (selected.size === 0) {
      toast.error('Empty file', 'Choose a spreadsheet that contains product rows.')
      return
    }
    if (selected.size > MAX_FILE_BYTES) {
      toast.error('File too large', 'Choose a file no larger than 10 MB.')
      return
    }
    setFile(selected)
    setPreview(null)
    setResult(null)
    if (fileInput.current) fileInput.current.value = ''
  }

  const removeFile = () => {
    setFile(null)
    setPreview(null)
    setResult(null)
    if (fileInput.current) fileInput.current.value = ''
  }

  const downloadTemplate = async () => {
    setBusy('template')
    try {
      await downloadDocument(TEMPLATE_PATH, 'ragize-product-template.xlsx')
    } catch (error) {
      toast.error('Template download failed', errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const createPreview = async () => {
    if (!file) {
      toast.error('Choose a product file', 'Select a CSV or XLSX file to continue.')
      setStage(1)
      return
    }
    setBusy('preview')
    try {
      const response = await previewBulkSellerProducts(file)
      setPreview(response)
      setStage(2)
    } catch (error) {
      toast.error('Could not validate this file', errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const submitProducts = async () => {
    if (!preview || preview.invalidRows > 0 || busy !== null) return
    setBusy('submit')
    try {
      const response = await confirmBulkSellerProducts(preview.importId)
      setResult(response)
      setStage(3)
    } catch (error) {
      toast.error('Products were not submitted', errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const stages = ['Template', 'Upload file', 'Preview & validate', 'Results']
  const hasErrors = (preview?.invalidRows ?? 0) > 0 || (result?.failed ?? 0) > 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk add products"
        description="Upload a spreadsheet to add products using the same product rules as your seller dashboard."
      />

      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Bulk product upload steps">
        {stages.map((label, index) => (
          <div
            key={label}
            aria-current={stage === index ? 'step' : undefined}
            className={`rounded-card border px-3 py-3 text-xs font-semibold sm:text-sm ${stepTone(stage === index, stage > index)}`}
          >
            <span className="mr-2 opacity-70">{index + 1}</span>{label}
          </div>
        ))}
      </nav>

      {stage === 0 && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
          <Card>
            <CardBody className="space-y-5">
              <div className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sand-100 text-ink">
                  <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-ink">Start with the product template</h2>
                  <p className="mt-1 text-sm leading-6 text-ink-600">
                    The template marks required and optional columns, includes a sample row, and explains how to add images and product attributes.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button onClick={() => void downloadTemplate()} disabled={busy !== null}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {busy === 'template' ? 'Preparing template…' : 'Download Product Template'}
                </Button>
                <p className="text-xs text-ink-500">CSV or XLSX · Maximum 10 MB · Up to 20 products per upload</p>
              </div>
              <div className="rounded-card border border-ink-100 bg-sand-50 p-4">
                <p className="text-sm font-semibold text-ink">Required for each product</p>
                <p className="mt-1 text-sm leading-6 text-ink-600">
                  Product name, active category, price of at least 1 TZS, stock quantity and at least one valid image URL.
                </p>
                <p className="mt-3 text-sm leading-6 text-ink-600">
                  SKU, brand, compare-at price, low-stock threshold, descriptions, condition and attributes are optional. Blank SKU uses the existing automatic SKU behavior.
                </p>
              </div>
              <Button onClick={() => setStage(1)}>
                Continue to upload
              </Button>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-3">
              <h2 className="font-semibold text-ink">What happens next?</h2>
              <ol className="space-y-3 text-sm text-ink-600">
                <li className="flex gap-3"><span className="font-semibold text-ink">1.</span><span>Upload your completed template.</span></li>
                <li className="flex gap-3"><span className="font-semibold text-ink">2.</span><span>Review each row and correct any validation issues.</span></li>
                <li className="flex gap-3"><span className="font-semibold text-ink">3.</span><span>Confirm once to submit products through the usual seller review workflow.</span></li>
              </ol>
            </CardBody>
          </Card>
        </div>
      )}

      {stage === 1 && (
        <Card>
          <CardBody className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-ink">Upload your product file</h2>
              <p className="mt-1 text-sm text-ink-600">Use a CSV or XLSX spreadsheet no larger than 10 MB.</p>
            </div>
            <div
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                selectFile(event.dataTransfer.files[0])
              }}
              className={`rounded-card border-2 border-dashed p-6 text-center transition sm:p-10 ${
                dragging ? 'border-ink bg-sand-50' : 'border-ink-200 bg-white'
              }`}
            >
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sand-100 text-ink">
                <Upload className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-4 font-semibold text-ink">Drag and drop your spreadsheet here</p>
              <p className="mt-1 text-sm text-ink-500">CSV or XLSX · Up to 10 MB</p>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                aria-label="Choose a CSV or XLSX file"
                onChange={(event) => selectFile(event.target.files?.[0])}
              />
              <Button variant="outline" className="mt-4" onClick={() => fileInput.current?.click()}>
                Browse files
              </Button>
            </div>
            {file && (
              <div className="flex flex-wrap items-center gap-3 rounded-card border border-ink-100 px-4 py-3">
                <FileText className="h-5 w-5 shrink-0 text-ink-500" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
                  <p className="text-xs text-ink-500">{formatFileSize(file.size)}</p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Remove selected file" onClick={removeFile}>
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            )}
            <div className="flex flex-col-reverse justify-between gap-3 sm:flex-row">
              <Button variant="outline" onClick={() => setStage(0)}>Back to template</Button>
              <Button disabled={!file || busy !== null} onClick={() => void createPreview()}>
                {busy === 'preview' ? 'Checking file…' : 'Preview products'}
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {stage === 2 && preview && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card><CardBody><p className="text-sm text-ink-500">Products in file</p><p className="mt-1 text-2xl font-bold text-ink">{preview.totalRows}</p></CardBody></Card>
            <Card><CardBody><p className="text-sm text-ink-500">Ready to submit</p><p className="mt-1 text-2xl font-bold text-success-700">{preview.validRows}</p></CardBody></Card>
            <Card><CardBody><p className="text-sm text-ink-500">Needs correction</p><p className="mt-1 text-2xl font-bold text-danger-700">{preview.invalidRows}</p></CardBody></Card>
          </div>

          {preview.invalidRows > 0 && (
            <Alert tone="danger" title="Correct every row before submitting">
              No products will be submitted until all rows pass validation. Download the error report or replace the file with a corrected version.
            </Alert>
          )}
          {preview.invalidRows === 0 && (
            <Alert tone="success" title="Everything looks good">
              {preview.validRows} {preview.validRows === 1 ? 'product is' : 'products are'} ready. Confirm below to submit through the normal product approval workflow.
            </Alert>
          )}

          <Card>
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-ink">Product preview</h2>
                  <p className="text-sm text-ink-500">Review names, categories, price, stock and optional SKUs.</p>
                </div>
                {preview.invalidRows > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => saveCsv('ragize-product-upload-errors.csv', errorReportRows(preview, null))}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />Download error report
                  </Button>
                )}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-ink-200 text-xs uppercase tracking-wide text-ink-500">
                      <th className="px-3 py-3">Row</th>
                      <th className="px-3 py-3">Product</th>
                      <th className="px-3 py-3">Category</th>
                      <th className="px-3 py-3">Price</th>
                      <th className="px-3 py-3">Stock</th>
                      {preview.preview.some((item) => item.data.sku) && <th className="px-3 py-3">SKU</th>}
                      <th className="px-3 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {preview.preview.map((item) => (
                      <tr key={item.row} className="align-top">
                        <td className="px-3 py-3 text-ink-500">{item.row}</td>
                        <td className="max-w-56 px-3 py-3 font-medium text-ink">{item.data.name || 'Unnamed product'}</td>
                        <td className="px-3 py-3 text-ink-600">{item.data.category || '—'}</td>
                        <td className="px-3 py-3 text-ink-600">{item.data.price || '—'}</td>
                        <td className="px-3 py-3 text-ink-600">{item.data.stock || '—'}</td>
                        {preview.preview.some((row) => row.data.sku) && <td className="px-3 py-3 text-ink-600">{item.data.sku || '—'}</td>}
                        <td className="px-3 py-3">
                          <Badge tone={item.valid ? 'success' : 'danger'}>{item.valid ? 'Ready' : 'Fix row'}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {preview.preview.map((item) => (
                  <article key={item.row} className="rounded-card border border-ink-100 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-ink-500">Spreadsheet row {item.row}</p>
                        <p className="break-words font-semibold text-ink">{item.data.name || 'Unnamed product'}</p>
                      </div>
                      <Badge tone={item.valid ? 'success' : 'danger'}>{item.valid ? 'Ready' : 'Fix row'}</Badge>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      <div><dt className="text-xs text-ink-500">Category</dt><dd className="break-words text-ink">{item.data.category || '—'}</dd></div>
                      <div><dt className="text-xs text-ink-500">Price</dt><dd className="text-ink">{item.data.price || '—'}</dd></div>
                      <div><dt className="text-xs text-ink-500">Stock</dt><dd className="text-ink">{item.data.stock || '—'}</dd></div>
                      {item.data.sku && <div><dt className="text-xs text-ink-500">SKU</dt><dd className="break-words text-ink">{item.data.sku}</dd></div>}
                    </dl>
                  </article>
                ))}
              </div>

              {preview.invalidRows > 0 && (
                <div className="space-y-3">
                  <h3 className="font-semibold text-ink">Validation details</h3>
                  {preview.preview.filter((item) => !item.valid).map((item) => (
                    <div key={item.row} className="rounded-card border border-danger-200 bg-danger-50/50 p-4">
                      <p className="font-semibold text-danger-800">Row {item.row}: {item.data.name || 'Unnamed product'}</p>
                      <ul className="mt-2 space-y-2">
                        {item.errors.map((error, index) => (
                          <li key={`${error.field}-${index}`} className="text-sm">
                            <p className="font-medium text-danger-800">{displayField(error.field)}: {error.message}</p>
                            <p className="text-ink-600">Suggested correction: {error.suggestion}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <div className="flex flex-col-reverse justify-between gap-3 sm:flex-row">
            <Button variant="outline" onClick={() => setStage(1)}>Replace file</Button>
            <Button disabled={preview.invalidRows > 0 || busy !== null} onClick={() => void submitProducts()}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              {busy === 'submit' ? 'Submitting products…' : `Submit ${preview.validRows} products`}
            </Button>
          </div>
        </div>
      )}

      {stage === 3 && result && (
        <div className="space-y-5">
          <Card>
            <CardBody className="space-y-5">
              <div className="flex items-start gap-3">
                {result.failed === 0
                  ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-success-700" aria-hidden="true" />
                  : <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-danger-700" aria-hidden="true" />}
                <div>
                  <h2 className="text-lg font-semibold text-ink">{result.failed === 0 ? 'Upload complete' : 'Upload finished with some issues'}</h2>
                  <p className="mt-1 text-sm text-ink-600">
                    {result.successful} {result.successful === 1 ? 'product was' : 'products were'} submitted successfully.
                    {result.failed > 0 && ` ${result.failed} ${result.failed === 1 ? 'product needs' : 'products need'} attention.`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-card bg-sand-50 p-4"><p className="text-sm text-ink-500">Processed</p><p className="mt-1 text-2xl font-bold text-ink">{result.totalRows}</p></div>
                <div className="rounded-card bg-success-50 p-4"><p className="text-sm text-success-800">Submitted</p><p className="mt-1 text-2xl font-bold text-success-800">{result.successful}</p></div>
                <div className="rounded-card bg-danger-50 p-4"><p className="text-sm text-danger-800">Failed</p><p className="mt-1 text-2xl font-bold text-danger-800">{result.failed}</p></div>
              </div>

              {hasErrors && (
                <Button
                  variant="outline"
                  onClick={() => saveCsv('ragize-product-upload-errors.csv', errorReportRows(preview, result))}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />Download error report
                </Button>
              )}

              <div className="divide-y divide-ink-100 rounded-card border border-ink-100">
                {result.results.map((item) => {
                  const successful = item.status === 'pending_moderation'
                  const statusLabel = item.productStatus === 'active'
                    ? 'Live'
                    : item.productStatus === 'pending_review'
                      ? 'Pending review'
                      : successful ? 'Submitted' : 'Failed'
                  return (
                    <div key={`${item.row}-${item.name}`} className="space-y-2 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs text-ink-500">Row {item.row}</p>
                          <p className="font-medium text-ink">{item.name}</p>
                        </div>
                        <Badge tone={successful ? 'success' : 'danger'}>{statusLabel}</Badge>
                      </div>
                      {!successful && (
                        <div className="space-y-1 text-sm text-danger-700">
                          {Array.isArray(item.errors)
                            ? item.errors.map((message, index) => <p key={index}>{message}</p>)
                            : Object.entries(item.errors).flatMap(([field, messages]) =>
                              messages.map((message, index) => <p key={`${field}-${index}`}><strong>{displayField(field)}:</strong> {message}</p>),
                            )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <Button variant="outline" to="/seller/products">Back to products</Button>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  )
}
