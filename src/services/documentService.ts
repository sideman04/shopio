import { API_BASE_URL, getAuthToken } from './apiClient'

export type DocumentScope = 'customer' | 'seller' | 'admin'

async function fetchDocument(path: string, download = false): Promise<{ blob: Blob; filename: string | null }> {
  const separator = path.includes('?') ? '&' : '?'
  const url = `${API_BASE_URL}${path}${download ? `${separator}download=1` : ''}`
  const headers = new Headers()
  const token = getAuthToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(url, {
    method: 'GET',
    headers,
    credentials: 'include',
  })

  if (!response.ok) {
    let message = 'The document could not be generated.'
    try {
      const payload = await response.json() as { message?: string }
      if (payload.message) message = payload.message
    } catch {
      // Keep the generic document error for non-JSON responses.
    }
    throw new Error(message)
  }

  return {
    blob: await response.blob(),
    filename: filenameFromDisposition(response.headers.get('Content-Disposition'), '') || null,
  }
}

function filenameFromDisposition(disposition: string | null, fallback: string): string {
  const match = disposition?.match(/filename="([^"]+)"/i)
  return match?.[1] ?? fallback
}

export async function openDocument(path: string, fallbackName: string): Promise<{ url: string; filename: string }> {
  const { blob } = await fetchDocument(path)
  const url = URL.createObjectURL(blob)
  return { url, filename: fallbackName }
}

export async function downloadDocument(path: string, fallbackName: string): Promise<void> {
  const { blob, filename } = await fetchDocument(path, true)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename ?? fallbackName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function releaseDocumentUrl(url: string): void {
  URL.revokeObjectURL(url)
}

export async function previewDocument(path: string, fallbackName: string) {
  return openDocument(path, filenameFromDisposition(null, fallbackName))
}
