import { useEffect, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { Modal, Button, Alert } from '@/components/ui'
import { downloadDocument, previewDocument, releaseDocumentUrl } from '@/services/documentService'

interface DocumentPreviewProps {
  open: boolean
  title: string
  path: string
  filename: string
  onClose: () => void
  xlsxPath?: string
}

export function DocumentPreview({ open, title, path, filename, onClose, xlsxPath }: DocumentPreviewProps) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    setError(null)
    previewDocument(path, filename)
      .then((result) => {
        if (active) setUrl(result.url)
        else releaseDocumentUrl(result.url)
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'The document could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      setUrl((current) => {
        if (current) releaseDocumentUrl(current)
        return null
      })
    }
  }, [open, path, filename])

  const printDocument = () => {
    if (!url) return
    const frame = window.open(url, '_blank', 'noopener,noreferrer')
    frame?.addEventListener('load', () => frame.print())
  }

  const startDownload = async (targetPath: string, targetFilename: string) => {
    setError(null)
    try {
      await downloadDocument(targetPath, targetFilename)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The document could not be downloaded.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="xl"
      footer={
        <>
          {xlsxPath && (
            <Button
              variant="outline"
              onClick={() => void startDownload(xlsxPath, filename.replace(/\.pdf$/i, '.xlsx'))}
            >
              Export Excel
            </Button>
          )}
          <Button variant="outline" onClick={printDocument} disabled={!url}>
            <Printer className="h-4 w-4" /> Print
          </Button>
          <Button onClick={() => void startDownload(path, filename)}>
            <Download className="h-4 w-4" /> Download PDF
          </Button>
        </>
      }
    >
      {loading && <div className="flex h-[70vh] items-center justify-center text-sm text-ink-500">Preparing document…</div>}
      {error && <Alert tone="danger" title="Document unavailable">{error}</Alert>}
      {url && !loading && (
        <iframe
          title={title}
          src={url}
          className="h-[70vh] w-full rounded-md border border-ink-200 bg-white"
        />
      )}
    </Modal>
  )
}
