import { api } from './apiClient'

/**
 * File uploads.
 *
 * Uploads are stored by the PHP API outside the document root and returned as
 * relative `/media/...` paths. Validators require absolute URLs, so callers get
 * an absolute URL while the original path is kept for reference.
 */

export interface UploadedImage {
  url: string
  path: string
  mimeType: string
  sizeBytes?: number
  width?: number
  height?: number
}

export interface UploadedDocument {
  url: string
  path: string
  mimeType: string
  sizeBytes?: number
  originalName?: string
}

export function absoluteMediaUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  if (typeof window === 'undefined') return url
  return new URL(url.startsWith('/') ? url : `/${url}`, window.location.origin).toString()
}

async function optimizeCameraImage(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') return file

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return file
  }

  const maxDimension = 1920
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    return file
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82))
  if (!blob || (blob.size >= file.size && file.size <= 4 * 1024 * 1024)) return file
  const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp'
  return new File([blob], `ragize-camera-${Date.now()}.${extension}`, { type: blob.type })
}

export async function uploadImage(file: File, source: 'camera' | 'gallery' = 'gallery'): Promise<UploadedImage> {
  const form = new FormData()
  const uploadFile = source === 'camera' || file.size > 4 * 1024 * 1024
    ? await optimizeCameraImage(file)
    : file
  form.append('file', uploadFile)
  const response = await api.upload<UploadedImage>('/uploads/images', form, { headers: { 'X-Upload-Source': source } })
  return { ...response.data, url: absoluteMediaUrl(response.data.url) }
}

export async function uploadDocument(file: File): Promise<UploadedDocument> {
  const form = new FormData()
  form.append('file', file)
  const response = await api.upload<UploadedDocument>('/uploads/documents', form)
  return { ...response.data, url: absoluteMediaUrl(response.data.url) }
}

/** Human-readable file size. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
