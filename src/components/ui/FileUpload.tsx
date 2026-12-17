import { useRef, useState } from 'react'
import { Camera, ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ImagePlus, Loader2, Trash2, UploadCloud } from 'lucide-react'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/apiClient'
import { uploadImage } from '@/services/uploadService'
import { Button } from './Button'
import { UniversalImagePicker } from '@/components/common/UniversalImagePicker'

/* -------------------------------------------------------------------------- */
/* Dropzone                                                                    */
/* -------------------------------------------------------------------------- */

export interface FileDropzoneProps {
  accept?: string
  multiple?: boolean
  disabled?: boolean
  label?: string
  hint?: string
  /** Maximum size per file in bytes. */
  maxSize?: number
  className?: string
  compact?: boolean
  onFiles: (files: File[]) => void | Promise<void>
}

/**
 * Accessible drag-and-drop file picker. Validation is intentionally minimal
 * (size/selection); the API re-validates MIME type and size server-side.
 */
export function FileDropzone({
  accept = 'image/jpeg,image/png,image/webp',
  multiple = false,
  disabled = false,
  label,
  hint,
  maxSize = 10 * 1024 * 1024,
  className,
  compact = false,
  onFiles,
}: FileDropzoneProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const resolvedLabel = label ?? t('upload.uploadFile')

  const handleFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return
    const files = Array.from(list)
    const tooLarge = files.find((file) => file.size > maxSize)
    if (tooLarge) {
      setError(t('upload.tooLarge', { name: tooLarge.name, size: Math.round(maxSize / 1024 / 1024) }))
      return
    }

    setError(null)
    setBusy(true)
    try {
      await onFiles(multiple ? files : files.slice(0, 1))
    } catch (err) {
      setError(errorMessage(err, t('upload.failed')))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled && !busy) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (!disabled && !busy) void handleFiles(event.dataTransfer.files)
        }}
        className={cn(
          'group flex w-full flex-col items-center justify-center rounded-card border-2 border-dashed text-center transition',
          compact ? 'gap-1.5 px-4 py-5' : 'gap-2 px-6 py-8',
          dragging
            ? 'border-ink bg-ink-50'
            : 'border-ink-200 bg-white hover:border-ink-300 hover:bg-ink-50/40',
          (disabled || busy) && 'cursor-not-allowed opacity-60',
        )}
        aria-label={resolvedLabel}
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink-100 text-ink-500 group-hover:bg-ink-200">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-5 w-5" aria-hidden="true" />}
        </span>
        <span className="text-sm font-medium text-ink">
          {busy ? t('upload.uploading') : resolvedLabel}
        </span>
        {!compact && (
          <span className="text-xs text-ink-500">
            {t('upload.dragDrop')}
            {hint ? ` · ${hint}` : ''}
          </span>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled || busy}
        className="sr-only"
        onChange={(event) => void handleFiles(event.target.files)}
      />
      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-danger-600">
          {error}
        </p>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Single image                                                                */
/* -------------------------------------------------------------------------- */

export interface ImageUploadProps {
  value?: string | null
  onChange: (url: string | null) => void
  label?: string
  hint?: string
  error?: string
  disabled?: boolean
  className?: string
  previewClassName?: string
}

export function ImageUpload({
  value,
  onChange,
  label,
  hint,
  error,
  disabled,
  className,
  previewClassName,
}: ImageUploadProps) {
  const { t } = useTranslation()
  const [cameraOpen, setCameraOpen] = useState(false)
  return (
    <div className={cn('space-y-2', className)}>
      {value ? (
        <div className={cn('relative overflow-hidden rounded-card border border-ink-200 bg-ink-50', previewClassName)}>
          <img src={value} alt={t('upload.preview')} className="h-full w-full object-cover" />
          <div className="absolute right-2 top-2 flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="bg-white/95"
              onClick={() => onChange(null)}
              disabled={disabled}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('upload.remove')}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={() => setCameraOpen(true)} disabled={disabled}>
          <Camera className="h-4 w-4" /> Camera
        </Button>
      </div>
      <FileDropzone
        label={value ? t('upload.replaceImage') : (label ?? t('upload.uploadImage'))}
        hint={hint ?? t('upload.hint')}
        disabled={disabled}
        compact={Boolean(value)}
        onFiles={async (files) => {
          const uploaded = await uploadImage(files[0], 'gallery')
          onChange(uploaded.url)
        }}
      />
      <UniversalImagePicker
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onFiles={async (files) => {
          const uploaded = await uploadImage(files[0], 'camera')
          onChange(uploaded.url)
        }}
      />
      {error && (
        <p role="alert" className="text-xs font-medium text-danger-600">
          {error}
        </p>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Multiple images                                                             */
/* -------------------------------------------------------------------------- */

export interface MultiImageUploadProps {
  values: string[]
  onChange: (urls: string[]) => void
  max?: number
  label?: string
  hint?: string
  disabled?: boolean
  className?: string
}

export function MultiImageUpload({
  values,
  onChange,
  max = 8,
  label,
  hint,
  disabled,
  className,
}: MultiImageUploadProps) {
  const { t } = useTranslation()
  const [uploading, setUploading] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const remaining = Math.max(0, max - values.length)

  return (
    <div className={cn('space-y-3', className)}>
      {values.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {values.map((url, index) => (
            <div key={`${url}-${index}`} className="group relative overflow-hidden rounded-card border border-ink-200 bg-ink-50">
              <img src={url} alt={t('upload.imageAlt', { index: index + 1 })} className="aspect-square h-full w-full object-cover" />
              {index === 0 && (
                <span className="absolute left-2 top-2 rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                  {t('upload.primary')}
                </span>
              )}
              <div className="absolute bottom-2 left-2 flex gap-1">
                {index > 0 && <button type="button" onClick={() => {
                  const reordered = [...values]
                  ;[reordered[index - 1], reordered[index]] = [reordered[index], reordered[index - 1]]
                  onChange(reordered)
                }} className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/95 shadow-sm" aria-label="Move image earlier"><ChevronLeft className="h-3.5 w-3.5" /></button>}
                {index < values.length - 1 && <button type="button" onClick={() => {
                  const reordered = [...values]
                  ;[reordered[index], reordered[index + 1]] = [reordered[index + 1], reordered[index]]
                  onChange(reordered)
                }} className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/95 shadow-sm" aria-label="Move image later"><ChevronRight className="h-3.5 w-3.5" /></button>}
              </div>
              <button
                type="button"
                onClick={() => onChange(values.filter((_, i) => i !== index))}
                disabled={disabled}
                className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-danger-600 shadow-sm transition hover:bg-danger-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger-500 disabled:opacity-50"
                aria-label={t('upload.removeImage', { index: index + 1 })}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-end">
        {remaining > 0 && <Button type="button" variant="outline" size="sm" onClick={() => setCameraOpen(true)} disabled={disabled || uploading}>
          <Camera className="h-4 w-4" /> Camera
        </Button>}
      </div>
      {remaining > 0 && (
        <FileDropzone
          label={values.length ? t('upload.addMoreImages') : (label ?? t('upload.uploadImages'))}
          hint={hint ?? t('upload.maxHint', { max })}
          multiple
          disabled={disabled || uploading}
          compact={values.length > 0}
          onFiles={async (files) => {
            setUploading(true)
            try {
              const selected = files.slice(0, remaining)
              const uploaded = await Promise.all(selected.map((file) => uploadImage(file, 'gallery')))
              onChange([...values, ...uploaded.map((item) => item.url)])
            } finally {
              setUploading(false)
            }
          }}
        />
      )}

      <UniversalImagePicker
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        multiple
        onFiles={async (files) => {
          setUploading(true)
          try {
            const selected = files.slice(0, remaining)
            const uploaded = await Promise.all(selected.map((file) => uploadImage(file, 'camera')))
            onChange([...values, ...uploaded.map((item) => item.url)])
          } finally {
            setUploading(false)
          }
        }}
      />
      {values.length === 0 && (
        <p className="flex items-center gap-1.5 text-xs text-ink-500">
          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('upload.firstImageHint')}
        </p>
      )}
    </div>
  )
}
