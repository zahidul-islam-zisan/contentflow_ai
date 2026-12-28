import { useEffect, useState, type ChangeEvent } from 'react'
import { FileText, Film, Link2, Plus, Upload } from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import { Button, Field, Input, Select, Tabs } from '@/components/ui/primitives'
import { isMockMode } from '@/services/api-client'
import type { UploadMediaFileInput } from '@/services/media.service'
import { cn } from '@/lib/utils'
import { formatBytes } from '../lib/content-meta'
import type { CreateMediaAssetInput, MediaAsset, MediaType } from '../types'

interface RegisterMediaModalProps {
  open: boolean
  onClose: () => void
  submitting?: boolean
  onRegister: (input: CreateMediaAssetInput) => Promise<MediaAsset | void>
  onUpload?: (input: UploadMediaFileInput) => Promise<MediaAsset | void>
  defaults?: Partial<CreateMediaAssetInput>
  defaultFile?: File | null
}

function inferMediaType(mimeType: string, fileName: string): MediaType {
  const m = mimeType.toLowerCase()
  const f = fileName.toLowerCase()
  if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/.test(f)) {
    return 'IMAGE'
  }
  if (m.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/.test(f)) {
    return 'VIDEO'
  }
  return 'DOCUMENT'
}

function isValidMediaUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  if (isMockMode && trimmed.startsWith('data:image/')) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function RegisterMediaModal({
  open,
  onClose,
  submitting = false,
  onRegister,
  onUpload,
  defaults,
  defaultFile = null,
}: RegisterMediaModalProps) {
  const [mode, setMode] = useState<'upload' | 'url'>(onUpload ? 'upload' : 'url')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [filePreviewUrl, setFilePreviewUrl] = useState('')
  const [url, setUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [mimeType, setMimeType] = useState('image/jpeg')
  const [mediaType, setMediaType] = useState<MediaType>('IMAGE')
  const [sizeBytes, setSizeBytes] = useState('245760')
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [altText, setAltText] = useState('')
  const [storageKey, setStorageKey] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    return () => {
      if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl)
    }
  }, [filePreviewUrl])

  const loadFileMetadata = (file: File) => {
    if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl)
    const inferredMime = file.type || 'application/octet-stream'
    const inferredType = inferMediaType(inferredMime, file.name)
    setSelectedFile(file)
    setFileName(file.name)
    setMimeType(inferredMime)
    setMediaType(inferredType)
    setSizeBytes(String(Math.max(1, file.size)))
    setErrors((prev) => ({
      ...prev,
      file: '',
      fileName: '',
      mimeType: '',
      sizeBytes: '',
    }))

    if (inferredType === 'IMAGE') {
      const objectUrl = URL.createObjectURL(file)
      setFilePreviewUrl(objectUrl)
      const img = new Image()
      img.onload = () => {
        setWidth(String(img.naturalWidth))
        setHeight(String(img.naturalHeight))
      }
      img.src = objectUrl
    } else {
      setFilePreviewUrl('')
      setWidth('')
      setHeight('')
    }
  }

  useEffect(() => {
    if (!open) return
    setErrors({})
    setUrl(defaults?.url ?? '')
    setFileName(defaults?.fileName ?? '')
    setMimeType(defaults?.mimeType ?? 'image/jpeg')
    setMediaType(defaults?.mediaType ?? 'IMAGE')
    setSizeBytes(String(defaults?.sizeBytes ?? 245760))
    setWidth(defaults?.width ? String(defaults.width) : '')
    setHeight(defaults?.height ? String(defaults.height) : '')
    setAltText(defaults?.altText ?? '')
    setStorageKey(defaults?.storageKey ?? '')
    if (defaultFile && onUpload) {
      setMode('upload')
      loadFileMetadata(defaultFile)
    } else {
      setSelectedFile(null)
      setFilePreviewUrl('')
      setMode(onUpload && !defaults?.url ? 'upload' : 'url')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaults, defaultFile, Boolean(onUpload)])

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    loadFileMetadata(file)
  }

  const submit = async () => {
    if (mode === 'upload' && onUpload) {
      const nextErr: Record<string, string> = {}
      if (!selectedFile) {
        nextErr.file = 'Choose a local image, video, or document file to upload.'
      } else if (selectedFile.size > 25 * 1024 * 1024) {
        nextErr.file = 'File must be 25 MB or smaller.'
      }
      setErrors(nextErr)
      if (Object.keys(nextErr).length > 0 || !selectedFile) return

      const wNum = width.trim() ? Number(width) : undefined
      const hNum = height.trim() ? Number(height) : undefined
      await onUpload({
        file: selectedFile,
        altText: altText.trim() || undefined,
        width: wNum && Number.isInteger(wNum) && wNum > 0 ? wNum : undefined,
        height: hNum && Number.isInteger(hNum) && hNum > 0 ? hNum : undefined,
      })
      return
    }

    const nextErr: Record<string, string> = {}
    if (!isValidMediaUrl(url)) {
      nextErr.url = isMockMode
        ? 'Enter a valid http(s):// URL (or data:image URL in demo mode).'
        : 'Enter a valid http(s):// asset URL.'
    }
    if (!fileName.trim()) nextErr.fileName = 'File name is required.'
    if (!mimeType.trim()) nextErr.mimeType = 'MIME type is required.'

    const sizeNum = Number(sizeBytes)
    if (!Number.isInteger(sizeNum) || sizeNum < 1) {
      nextErr.sizeBytes = 'Enter file size in bytes (at least 1).'
    }

    const wNum = width.trim() ? Number(width) : undefined
    if (width.trim() && (!Number.isInteger(wNum) || (wNum ?? 0) < 1)) {
      nextErr.width = 'Width must be a positive integer.'
    }

    const hNum = height.trim() ? Number(height) : undefined
    if (height.trim() && (!Number.isInteger(hNum) || (hNum ?? 0) < 1)) {
      nextErr.height = 'Height must be a positive integer.'
    }

    setErrors(nextErr)
    if (Object.keys(nextErr).length > 0) return

    await onRegister({
      url: url.trim(),
      storageKey: storageKey.trim() || undefined,
      fileName: fileName.trim(),
      mimeType: mimeType.trim().toLowerCase(),
      mediaType,
      sizeBytes: sizeNum,
      width: wNum,
      height: hNum,
      altText: altText.trim() || undefined,
    })
  }

  const previewUrl =
    mode === 'upload'
      ? filePreviewUrl
      : isValidMediaUrl(url)
        ? url.trim()
        : ''

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={onUpload ? 'Add Media Asset' : 'Register Media Asset'}
      description={
        onUpload
          ? 'Upload a local file directly to storage or register an external hosted URL for reuse across content.'
          : 'Register reusable media metadata (URL + attributes) to attach across Original Content and Platform Variants.'
      }
      footer={
        <>
          <Button onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={mode === 'upload' && onUpload ? Upload : Plus}
            loading={submitting}
            onClick={() => void submit()}
          >
            {mode === 'upload' && onUpload ? 'Upload Asset' : 'Register Asset'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {onUpload && (
          <Tabs
            value={mode}
            onChange={(m) => {
              setMode(m)
              setErrors({})
            }}
            tabs={[
              {
                id: 'upload',
                label: (
                  <>
                    <Upload className="h-4 w-4" />
                    Upload Local File
                  </>
                ),
              },
              {
                id: 'url',
                label: (
                  <>
                    <Link2 className="h-4 w-4" />
                    External URL
                  </>
                ),
              },
            ]}
          />
        )}

        <div className="grid gap-4 md:grid-cols-[1fr_200px]">
          <div className="space-y-3.5">
            {mode === 'upload' && onUpload ? (
              <>
                <label
                  className={cn(
                    'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors hover:border-brand hover:bg-brand-soft/30',
                    errors.file ? 'border-danger bg-danger/5' : 'border-line bg-subtle/40',
                  )}
                >
                  <Upload className="h-6 w-6 text-brand" />
                  <span className="text-sm font-semibold text-ink">
                    {selectedFile ? selectedFile.name : 'Choose an image, video, or document'}
                  </span>
                  <span className="text-xs text-muted">
                    {selectedFile
                      ? `${mediaType} · ${mimeType} · ${formatBytes(selectedFile.size)}${width && height ? ` · ${width}×${height}px` : ''}`
                      : isMockMode
                        ? 'Demo Mode: saved locally in browser preview storage'
                        : 'Uploaded to ContentFlow backend storage (/api/v1/media/upload)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,video/*,.pdf,.doc,.docx,.txt"
                    className="sr-only"
                    onChange={handleFileInput}
                  />
                </label>
                {errors.file && (
                  <span role="alert" className="block text-xs text-danger">
                    {errors.file}
                  </span>
                )}
              </>
            ) : (
              <>
                <Field label="Asset URL *" hint="Hosted https:// URL (CDN, CMS, or S3 object URL)">
                  <Input
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      setErrors((err) => ({ ...err, url: '' }))
                    }}
                    placeholder="https://cdn.example.com/media/news-cover.jpg"
                    className={cn(errors.url && 'border-danger')}
                  />
                  {errors.url && (
                    <span className="mt-1 block text-xs text-danger">{errors.url}</span>
                  )}
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="File Name *">
                    <Input
                      value={fileName}
                      onChange={(e) => {
                        setFileName(e.target.value)
                        setErrors((err) => ({ ...err, fileName: '' }))
                      }}
                      placeholder="metro-cover.jpg"
                      className={cn(errors.fileName && 'border-danger')}
                    />
                    {errors.fileName && (
                      <span className="mt-1 block text-xs text-danger">
                        {errors.fileName}
                      </span>
                    )}
                  </Field>

                  <Field label="Media Type *">
                    <Select
                      value={mediaType}
                      onChange={(e) => setMediaType(e.target.value as MediaType)}
                    >
                      <option value="IMAGE">Image</option>
                      <option value="VIDEO">Video</option>
                      <option value="DOCUMENT">Document</option>
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="MIME Type *">
                    <Input
                      value={mimeType}
                      onChange={(e) => {
                        const next = e.target.value
                        setMimeType(next)
                        setMediaType(inferMediaType(next, fileName))
                        setErrors((err) => ({ ...err, mimeType: '' }))
                      }}
                      placeholder="image/jpeg"
                      className={cn(errors.mimeType && 'border-danger')}
                    />
                    {errors.mimeType && (
                      <span className="mt-1 block text-xs text-danger">
                        {errors.mimeType}
                      </span>
                    )}
                  </Field>

                  <Field
                    label="Size (bytes) *"
                    hint={
                      Number(sizeBytes) > 0
                        ? formatBytes(Number(sizeBytes))
                        : undefined
                    }
                  >
                    <Input
                      type="number"
                      min={1}
                      value={sizeBytes}
                      onChange={(e) => {
                        setSizeBytes(e.target.value)
                        setErrors((err) => ({ ...err, sizeBytes: '' }))
                      }}
                      className={cn(errors.sizeBytes && 'border-danger')}
                    />
                    {errors.sizeBytes && (
                      <span className="mt-1 block text-xs text-danger">
                        {errors.sizeBytes}
                      </span>
                    )}
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Width (px)">
                    <Input
                      type="number"
                      min={1}
                      value={width}
                      onChange={(e) => {
                        setWidth(e.target.value)
                        setErrors((err) => ({ ...err, width: '' }))
                      }}
                      placeholder="1200"
                    />
                  </Field>
                  <Field label="Height (px)">
                    <Input
                      type="number"
                      min={1}
                      value={height}
                      onChange={(e) => {
                        setHeight(e.target.value)
                        setErrors((err) => ({ ...err, height: '' }))
                      }}
                      placeholder="630"
                    />
                  </Field>
                  <Field label="Storage Key (optional)">
                    <Input
                      value={storageKey}
                      onChange={(e) => setStorageKey(e.target.value)}
                      placeholder="uploads/hero.jpg"
                    />
                  </Field>
                </div>
              </>
            )}

            <Field label="Alt Text / Accessibility Caption (optional)">
              <Input
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                maxLength={500}
                placeholder="Describe what appears in this asset…"
              />
            </Field>
          </div>

          {/* Live Preview */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-ink">Preview</span>
            <div className="flex h-48 items-center justify-center overflow-hidden rounded-xl border border-line bg-subtle">
              {mediaType === 'IMAGE' && previewUrl ? (
                <img
                  src={previewUrl}
                  alt={altText || fileName || 'Asset preview'}
                  className="h-full w-full object-cover"
                />
              ) : mediaType === 'VIDEO' ? (
                <div className="flex flex-col items-center gap-2 text-xs text-muted">
                  <Film className="h-8 w-8" />
                  <span>Video asset</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 px-3 text-center text-xs text-muted">
                  <FileText className="h-8 w-8" />
                  <span>
                    {mode === 'upload'
                      ? selectedFile
                        ? selectedFile.name
                        : 'Select a file to preview'
                      : mediaType === 'IMAGE'
                        ? 'Enter URL to preview'
                        : 'Document asset'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
