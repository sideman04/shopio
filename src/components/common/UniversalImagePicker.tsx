import { useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, Loader2, RotateCcw, UploadCloud } from 'lucide-react'
import { Modal, Button } from '@/components/ui'
import { toast } from '@/context/uiStore'
import { errorMessage } from '@/services/apiClient'

interface UniversalImagePickerProps {
  open: boolean
  onClose: () => void
  onFiles: (files: File[]) => void | Promise<void>
  multiple?: boolean
  facingMode?: 'environment' | 'user'
}

export function UniversalImagePicker({
  open,
  onClose,
  onFiles,
  multiple = false,
  facingMode = 'environment',
}: UniversalImagePickerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const captureInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [videoReady, setVideoReady] = useState(false)
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)
  const [captured, setCaptured] = useState<string | null>(null)
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null)
  const [rotation, setRotation] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [useFileFallback, setUseFileFallback] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploaded, setUploaded] = useState(false)
  const [pendingFiles, setPendingFiles] = useState<File[]>([])

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setCameraStream(null)
    setCameraActive(false)
  }

  useEffect(() => {
    if (cameraActive && cameraStream && videoRef.current) {
      videoRef.current.srcObject = cameraStream
      void videoRef.current.play().catch(() => {
        setError('The webcam could not start its preview. Choose a photo instead.')
        stopCamera()
        setUseFileFallback(true)
      })
    }
  }, [cameraActive, cameraStream])

  useEffect(() => {
    if (open) {
      setError(null)
      setCaptured(null)
      setCapturedBlob(null)
      setPendingFiles([])
      setUploaded(false)
      setUploading(false)
      setUseFileFallback(false)
    }
    if (!open) stopCamera()
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [open])

  const startCamera = async () => {
    setError(null)
    setUploaded(false)
    setUseFileFallback(false)
    setVideoReady(false)
    setCaptured(null)
    setCapturedBlob(null)

    const mobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    if (mobileDevice) {
      captureInputRef.current?.click()
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(window.isSecureContext ? 'Webcam is not supported by this browser.' : 'Webcam access requires HTTPS.')
      setUseFileFallback(true)
      return
    }
    if (!window.isSecureContext) {
      setError('Webcam access requires HTTPS.')
      setUseFileFallback(true)
      return
    }
    try {
      stopCamera()
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraStream(stream)
      setCameraActive(true)
    } catch (cause) {
      const errorName = cause instanceof DOMException ? cause.name : ''
      if (errorName === 'NotAllowedError' || errorName === 'SecurityError') {
        setError('Webcam access is blocked. Allow camera access in your browser settings, or choose a photo instead.')
      } else if (errorName === 'NotFoundError' || errorName === 'OverconstrainedError') {
        setError('No webcam was found. Choose a photo instead.')
      } else if (errorName === 'NotReadableError' || errorName === 'AbortError') {
        setError('The webcam is busy in another app. Close it or choose a photo instead.')
      } else {
        setError('The webcam could not be opened. Choose a photo instead.')
      }
      setUseFileFallback(true)
    }
  }

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0 || uploading) return
    setPendingFiles(files)
    setError(null)
    setUploaded(false)
    setUploading(true)
    try {
      await onFiles(files)
      setUploaded(true)
      toast.success('Photo uploaded', files.length === 1 ? 'The image has been added.' : `${files.length} images have been added.`)
    } catch (cause) {
      const message = errorMessage(cause, 'The image could not be uploaded. Please try again.')
      setError(message)
      toast.error('Photo upload failed', message)
    } finally {
      setUploading(false)
    }
  }

  const capturePhoto = () => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || video.readyState < 2) return

    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) return
      setCapturedBlob(blob)
      setCaptured(URL.createObjectURL(blob))
      setRotation(0)
      void uploadFiles([new File([blob], `ragize-camera-${Date.now()}.webp`, { type: 'image/webp' })])
    }, 'image/webp', 0.86)
  }

  const retryCapturedUpload = () => {
    if (pendingFiles.length > 0) {
      void uploadFiles(pendingFiles)
      return
    }
    if (capturedBlob) {
      void uploadFiles([new File([capturedBlob], `ragize-camera-${Date.now()}.webp`, { type: 'image/webp' })])
    }
  }

  const handleGalleryFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const selected = Array.from(files).slice(0, multiple ? undefined : 1)
    setCaptured(URL.createObjectURL(selected[0]))
    await uploadFiles(selected)
  }

  return (
    <Modal open={open} onClose={onClose} title="Add image" size="lg">
      <div className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700">{error}</p>}

        {!captured ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-ink-950">
            {cameraActive ? (
              <video
                ref={videoRef}
                muted
                playsInline
                onCanPlay={() => setVideoReady(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-center text-sm text-white/70">
                Camera is off until you select Start camera.
              </div>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>
        ) : (
          <div className="overflow-hidden rounded-card border border-ink-200 bg-ink-50">
            <img src={captured} alt="Captured preview" className="mx-auto max-h-[60vh] object-contain" style={{ transform: `rotate(${rotation}deg)` }} />
          </div>
        )}

        {uploading && (
          <div role="status" aria-live="polite" className="space-y-2 rounded-lg bg-ink-50 p-3 text-sm text-ink-700">
            <div className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Uploading photo…</div>
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-200">
              <div className="h-full w-1/3 animate-pulse rounded-full bg-ink-700" />
            </div>
          </div>
        )}
        {uploaded && !uploading && (
          <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-lg bg-success-50 px-3 py-2 text-sm text-success-800">
            <CheckCircle2 className="h-4 w-4" /> Photo uploaded and added to this product.
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-2">
          {uploaded ? (
            <Button type="button" onClick={onClose}>Done</Button>
          ) : !captured ? (
            cameraActive ? (
              <Button type="button" onClick={capturePhoto} disabled={!videoReady || uploading}>
                <Camera className="h-4 w-4" /> Capture photo
              </Button>
            ) : useFileFallback ? (
              <Button type="button" onClick={() => galleryInputRef.current?.click()} disabled={uploading}>
                <UploadCloud className="h-4 w-4" /> Choose photo instead
              </Button>
            ) : (
              <Button type="button" onClick={() => void startCamera()} disabled={uploading}>
                <Camera className="h-4 w-4" /> Take or choose photo
              </Button>
            )
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => setRotation((value) => value - 90)} disabled={uploading}>
                <RotateCcw className="h-4 w-4" /> Rotate
              </Button>
              {error && <Button type="button" variant="outline" onClick={retryCapturedUpload} disabled={uploading}>Retry upload</Button>}
              <Button type="button" variant="outline" onClick={() => { setCaptured(null); setCapturedBlob(null); setPendingFiles([]); setRotation(0); setError(null); setUploaded(false) }} disabled={uploading}>
                Retake
              </Button>
            </>
          )}
        </div>

        {!cameraActive && !captured && !useFileFallback && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="text-sm font-medium text-ink-600 underline underline-offset-2 hover:text-ink"
            >
              Choose from gallery
            </button>
          </div>
        )}
        <input
          ref={captureInputRef}
          type="file"
          accept="image/*"
          capture={facingMode}
          className="sr-only"
          onChange={(event) => void handleGalleryFiles(event.target.files)}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple={multiple}
          className="sr-only"
          onChange={(event) => void handleGalleryFiles(event.target.files)}
        />
      </div>
    </Modal>
  )
}
