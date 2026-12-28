import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Palette,
  Plus,
  Save,
  Search,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Tabs,
  Textarea,
} from '@/components/ui/primitives'
import { ConfirmDialog, Modal } from '@/components/ui/overlays'
import { Pagination } from '@/components/shared/widgets'
import {
  MediaTypeBadge,
  RegisterMediaModal,
} from '@/features/content/components'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import { useMediaAssets } from '@/features/content/hooks/useMediaAssets'
import { formatBytes } from '@/features/content/lib/content-meta'
import type {
  CreateMediaAssetInput,
  MediaAsset,
  MediaType,
} from '@/features/content/types'
import { templateCategories, templates } from '@/data/mock'
import { isMockMode } from '@/services/api-client'
import { useApp } from '@/store/AppContext'
import { cn, fmtDate, timeAgo } from '@/lib/utils'

interface Design {
  headline: string
  tag: string
  from: string
  to: string
  layout: 'top' | 'center' | 'bottom'
  align: 'left' | 'center'
  font: string
  size: number
  color: string
  overlay: number
  ratio: '1:1' | '4:5' | '16:9'
  brand: string
  templateId: string
}

const dims = { '1:1': [1080, 1080], '4:5': [1080, 1350], '16:9': [1200, 675] } as const
const fonts: Record<string, string> = {
  'Plus Jakarta Sans': '"Plus Jakarta Sans", sans-serif',
  Inter: 'Inter, sans-serif',
  Georgia: 'Georgia, serif',
}
const swatches = [
  '#4f46e5',
  '#7c3aed',
  '#db2777',
  '#dc2626',
  '#d97706',
  '#16a34a',
  '#0f766e',
  '#0284c7',
  '#334155',
  '#0f172a',
]

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const w of para.split(' ')) {
      const test = line ? `${line} ${w}` : w
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line)
        line = w
      } else {
        line = test
      }
    }
    lines.push(line)
  }
  return lines
}

function draw(
  c: HTMLCanvasElement,
  d: Design,
  bg: HTMLImageElement | null,
  logo: HTMLImageElement | null,
) {
  const [w, h] = dims[d.ratio]
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, d.from)
  g.addColorStop(1, d.to)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  if (bg) {
    const s = Math.max(w / bg.width, h / bg.height)
    ctx.drawImage(
      bg,
      (w - bg.width * s) / 2,
      (h - bg.height * s) / 2,
      bg.width * s,
      bg.height * s,
    )
  }
  ctx.fillStyle = `rgba(0,0,0,${d.overlay / 100})`
  ctx.fillRect(0, 0, w, h)
  if (!bg) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    ctx.beginPath()
    ctx.arc(w * 0.9, h * 0.1, w * 0.35, 0, Math.PI * 2)
    ctx.fill()
  }

  const pad = w * 0.075
  const fs = d.size * (w / 1080)
  ctx.font = `800 ${fs}px ${fonts[d.font]}`
  ctx.textBaseline = 'top'
  const lines = wrap(ctx, d.headline || 'Your headline here', w - pad * 2)
  const lh = fs * 1.18
  const th = lines.length * lh
  const tagH = fs * 0.42 * 1.9
  const total = th + tagH + fs * 0.4
  const y0 =
    d.layout === 'top'
      ? pad + (logo ? w * 0.1 : 0)
      : d.layout === 'center'
        ? (h - total) / 2
        : h - pad * 1.9 - total

  if (d.tag) {
    const tf = fs * 0.36
    ctx.font = `700 ${tf}px ${fonts.Inter}`
    const tw = ctx.measureText(d.tag.toUpperCase()).width + tf * 1.6
    const tx = d.align === 'center' ? (w - tw) / 2 : pad
    ctx.fillStyle = '#F59E0B'
    ctx.beginPath()
    ctx.roundRect(tx, y0, tw, tagH, tagH / 2)
    ctx.fill()
    ctx.fillStyle = '#111'
    ctx.textAlign = 'left'
    ctx.fillText(
      d.tag.toUpperCase(),
      tx + tf * 0.8,
      y0 + (tagH - tf) / 2,
    )
  }
  ctx.font = `800 ${fs}px ${fonts[d.font]}`
  ctx.fillStyle = d.color
  ctx.textAlign = d.align === 'center' ? 'center' : 'left'
  lines.forEach((l, i) =>
    ctx.fillText(
      l,
      d.align === 'center' ? w / 2 : pad,
      y0 + tagH + fs * 0.4 + i * lh,
    ),
  )

  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(pad, h - pad * 1.1, w - pad * 2, 2)
  ctx.font = `600 ${w * 0.024}px ${fonts.Inter}`
  ctx.fillStyle = 'rgba(255,255,255,.9)'
  ctx.fillText(d.brand, pad, h - pad * 0.85)
  if (logo) {
    const lw = w * 0.16
    const lhh = (logo.height / logo.width) * lw
    ctx.drawImage(
      logo,
      w - pad - lw,
      d.layout === 'top' ? pad * 0.6 : h - pad * 0.95 - lhh * 0.5,
      lw,
      lhh,
    )
  }
}

const loadImg = (file: File) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = rej
    img.src = URL.createObjectURL(file)
  })

export default function MediaPage() {
  const { toast } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()

  const initialMode =
    searchParams.get('tab') === 'designer' || searchParams.get('headline')
      ? 'designer'
      : 'library'
  const [workspaceMode, setWorkspaceMode] = useState<'library' | 'designer'>(
    initialMode,
  )

  /* ----------------------- MediaAsset Library State ----------------------- */
  const {
    items: assets,
    meta: assetMeta,
    params: assetParams,
    loading: loadingAssets,
    busy: assetBusy,
    error: assetsError,
    updateParams: updateAssetParams,
    reload: reloadAssets,
    uploadAsset,
    registerAsset,
    removeAsset,
  } = useMediaAssets({ page: 1, limit: 12 })

  const [assetSearch, setAssetSearch] = useState('')
  const [registerOpen, setRegisterOpen] = useState(false)
  const [registerDefaults, setRegisterDefaults] = useState<
    Partial<CreateMediaAssetInput> | undefined
  >(undefined)
  const [registerDefaultFile, setRegisterDefaultFile] = useState<File | null>(
    null,
  )
  const [deleteTarget, setDeleteTarget] = useState<MediaAsset | null>(null)
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null)
  const [copiedId, setCopiedId] = useState('')

  useEffect(() => {
    const t = setTimeout(() => {
      updateAssetParams({ search: assetSearch.trim() || undefined })
    }, 220)
    return () => clearTimeout(t)
  }, [assetSearch, updateAssetParams])

  const handleRegisterAsset = async (input: CreateMediaAssetInput) => {
    try {
      const created = await registerAsset(input)
      setRegisterOpen(false)
      setRegisterDefaults(undefined)
      setRegisterDefaultFile(null)
      toast(`Registered “${created.fileName}” in Media Library.`)
    } catch (err) {
      toast(
        getApiErrorMessage(err, 'Failed to register media asset.'),
        'error',
      )
    }
  }

  const handleUploadAsset = async (input: {
    file: File
    altText?: string
    width?: number
    height?: number
  }) => {
    try {
      const created = await uploadAsset(input)
      setRegisterOpen(false)
      setRegisterDefaults(undefined)
      setRegisterDefaultFile(null)
      toast(`Uploaded “${created.fileName}” to Media Library.`)
    } catch (err) {
      toast(
        getApiErrorMessage(err, 'Failed to upload media file.'),
        'error',
      )
    }
  }

  const handleDeleteAsset = async () => {
    if (!deleteTarget) return
    try {
      await removeAsset(deleteTarget.id)
      toast(`Deleted “${deleteTarget.fileName}”.`, 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to delete media asset.'), 'error')
    }
  }

  const copyUrl = (asset: MediaAsset) => {
    navigator.clipboard?.writeText(asset.url).catch(() => {})
    setCopiedId(asset.id)
    toast('Asset URL copied to clipboard.', 'info')
    setTimeout(() => setCopiedId(''), 1500)
  }

  /* ----------------------- Canvas Designer State -------------------------- */
  const [cat, setCat] = useState('All')
  const [d, setD] = useState<Design>({
    headline:
      searchParams.get('headline') ||
      'Dhaka Metro Rail Extends Evening Service Hours',
    tag: 'Breaking',
    from: '#4f46e5',
    to: '#1e1b4b',
    layout: 'bottom',
    align: 'left',
    font: 'Plus Jakarta Sans',
    size: 78,
    color: '#ffffff',
    overlay: 12,
    ratio: '1:1',
    brand: 'Daily Horizon · dailyhorizon.news',
    templateId: 't2',
  })
  const [bg, setBg] = useState<HTMLImageElement | null>(null)
  const [logo, setLogo] = useState<HTMLImageElement | null>(null)
  const [fontTick, setFontTick] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const set = <K extends keyof Design>(k: K, v: Design[K]) =>
    setD((s) => ({ ...s, [k]: v }))

  useEffect(() => {
    document.fonts?.ready.then(() => setFontTick((t) => t + 1))
  }, [])
  useEffect(() => {
    if (workspaceMode === 'designer' && canvas.current) {
      draw(canvas.current, d, bg, logo)
    }
  }, [d, bg, logo, fontTick, workspaceMode])

  const shownTemplates = useMemo(
    () => templates.filter((t) => cat === 'All' || t.category === cat),
    [cat],
  )

  const handleCanvasImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    kind: 'bg' | 'logo',
  ) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!f.type.startsWith('image/')) {
      return toast('Please choose an image file (PNG, JPG, WebP).', 'error')
    }
    if (f.size > 8 * 1024 * 1024) {
      return toast('Image is larger than 8 MB.', 'error')
    }
    const img = await loadImg(f)
    if (kind === 'bg') setBg(img)
    else setLogo(img)
    toast(`${kind === 'bg' ? 'Background image' : 'Logo'} applied to canvas.`)
  }

  const exportPng = () => {
    if (!canvas.current) return
    canvas.current.toBlob((b) => {
      if (!b) return toast('Export failed. Try again.', 'error')
      const a = document.createElement('a')
      a.href = URL.createObjectURL(b)
      a.download = `contentflow-${d.ratio.replace(':', 'x')}.png`
      a.click()
      toast('PNG graphic downloaded.')
    })
  }

  const openRegisterFromCanvas = () => {
    const [w, h] = dims[d.ratio]
    const baseName = `news-card-${d.ratio.replace(':', 'x')}.png`
    if (!canvas.current) return

    canvas.current.toBlob((blob) => {
      const approxBytes = blob?.size ?? 120_000
      const exportedFile = blob
        ? new File([blob], baseName, { type: 'image/png' })
        : null
      const dataUrl = isMockMode ? canvas.current!.toDataURL('image/png') : ''
      setRegisterDefaultFile(exportedFile)
      setRegisterDefaults({
        url: dataUrl,
        fileName: baseName,
        mimeType: 'image/png',
        mediaType: 'IMAGE',
        sizeBytes: approxBytes,
        width: w,
        height: h,
        altText: d.headline.slice(0, 200),
      })
      setRegisterOpen(true)
    }, 'image/png')
  }

  const switchWorkspaceMode = (next: 'library' | 'designer') => {
    setWorkspaceMode(next)
    const n = new URLSearchParams(searchParams)
    if (next === 'library') n.delete('tab')
    else n.set('tab', 'designer')
    setSearchParams(n, { replace: true })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Media Library & Image Designer"
        text="Manage reusable MediaAssets for Original Content & Variants, or design branded news graphics."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={workspaceMode}
              onChange={switchWorkspaceMode}
              tabs={[
                {
                  id: 'library',
                  label: (
                    <>
                      <ImageIcon className="h-4 w-4" />
                      Asset Library ({assetMeta.total})
                    </>
                  ),
                },
                {
                  id: 'designer',
                  label: (
                    <>
                      <Layers className="h-4 w-4" />
                      Image Designer
                    </>
                  ),
                },
              ]}
            />
            {workspaceMode === 'library' ? (
              <Button
                variant="primary"
                icon={Plus}
                onClick={() => {
                  setRegisterDefaults(undefined)
                  setRegisterOpen(true)
                }}
              >
                Register Asset
              </Button>
            ) : (
              <Button variant="primary" icon={Download} onClick={exportPng}>
                Export PNG
              </Button>
            )}
          </div>
        }
      />

      {workspaceMode === 'library' ? (
        <div className="space-y-4">
          {/* Library Filter Toolbar */}
          <Card className="flex flex-wrap items-center gap-3 p-3">
            <div className="relative min-w-[210px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                className="!pl-9"
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                placeholder="Search assets by file name…"
                aria-label="Search media assets"
              />
            </div>

            <Select
              className="w-auto"
              value={assetParams.mediaType ?? 'ALL'}
              onChange={(e) =>
                updateAssetParams({
                  mediaType:
                    e.target.value === 'ALL'
                      ? undefined
                      : (e.target.value as MediaType),
                })
              }
              aria-label="Filter media type"
            >
              <option value="ALL">All types</option>
              <option value="IMAGE">Images</option>
              <option value="VIDEO">Videos</option>
              <option value="DOCUMENT">Documents</option>
            </Select>

            {(assetSearch || assetParams.mediaType) && (
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                onClick={() => {
                  setAssetSearch('')
                  updateAssetParams({ search: undefined, mediaType: undefined })
                }}
              >
                Clear
              </Button>
            )}
          </Card>

          {/* Asset Grid */}
          {loadingAssets ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-64 rounded-2xl" />
              ))}
            </div>
          ) : assetsError ? (
            <Card>
              <ErrorState
                title="Could not load Media Library"
                text={assetsError}
                onRetry={() => void reloadAssets()}
              />
            </Card>
          ) : assets.length === 0 ? (
            <Card>
              <EmptyState
                icon={ImagePlus}
                title="No media assets found"
                text="Register image, video, or document metadata once and attach it across Original Content and Platform Variants."
                action={
                  <Button
                    variant="primary"
                    icon={Plus}
                    onClick={() => {
                      setRegisterDefaults(undefined)
                      setRegisterOpen(true)
                    }}
                  >
                    Register First Asset
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {assets.map((asset) => (
                  <Card
                    key={asset.id}
                    className="flex flex-col overflow-hidden transition-shadow hover:shadow-pop"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewAsset(asset)}
                      className="flex h-40 w-full items-center justify-center overflow-hidden bg-subtle text-left focus:outline-none"
                    >
                      {asset.mediaType === 'IMAGE' ? (
                        <img
                          src={asset.url}
                          alt={asset.altText ?? asset.fileName}
                          className="h-full w-full object-cover transition-transform hover:scale-[1.02]"
                        />
                      ) : asset.mediaType === 'VIDEO' ? (
                        <Film className="h-10 w-10 text-muted" />
                      ) : (
                        <FileText className="h-10 w-10 text-muted" />
                      )}
                    </button>

                    <div className="flex flex-1 flex-col space-y-2 p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <MediaTypeBadge mediaType={asset.mediaType} />
                        <span className="text-muted">
                          {fmtDate(asset.createdAt)} · {timeAgo(asset.createdAt)}
                        </span>
                      </div>

                      <p className="truncate text-sm font-semibold text-ink">
                        {asset.fileName}
                      </p>

                      <p className="text-muted">
                        {asset.mimeType} · {formatBytes(asset.sizeBytes)}
                        {asset.width && asset.height
                          ? ` · ${asset.width}×${asset.height}`
                          : ''}
                      </p>

                      {asset.altText && (
                        <p className="line-clamp-2 text-muted">{asset.altText}</p>
                      )}

                      <div className="mt-auto flex items-center justify-between border-t border-line pt-2.5">
                        <div className="flex items-center gap-1">
                          <IconButton
                            icon={copiedId === asset.id ? Check : Copy}
                            label="Copy URL"
                            onClick={() => copyUrl(asset)}
                          />
                          <a
                            href={asset.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Open URL in new tab"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-subtle hover:text-ink"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </div>
                        <IconButton
                          icon={Trash2}
                          label="Delete MediaAsset"
                          disabled={assetBusy}
                          className="hover:text-danger"
                          onClick={() => setDeleteTarget(asset)}
                        />
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              {assetMeta.totalPages > 1 && (
                <Card className="overflow-hidden">
                  <Pagination
                    page={assetMeta.page}
                    pages={assetMeta.totalPages}
                    total={assetMeta.total}
                    pageSize={assetMeta.limit}
                    onChange={(page) => updateAssetParams({ page }, false)}
                  />
                </Card>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Canvas Branded Image Designer */
        <div className="grid items-start gap-5 xl:grid-cols-[300px_1fr_320px]">
          {/* Left: templates */}
          <Card className="xl:max-h-[calc(100vh-200px)] xl:overflow-y-auto">
            <CardHeader title="News Templates" subtitle="Choose a visual style" />
            <div className="p-3">
              <div className="mb-3 flex flex-wrap gap-1.5">
                {templateCategories.map((c) => (
                  <button
                    key={c}
                    onClick={() => setCat(c)}
                    aria-pressed={cat === c}
                    className={cn(
                      'rounded-full px-2.5 py-1 text-xs font-medium',
                      cat === c
                        ? 'bg-brand text-[rgb(var(--on-brand))]'
                        : 'bg-subtle text-muted hover:text-ink',
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {shownTemplates.map((t) => (
                  <button
                    key={t.id}
                    onClick={() =>
                      setD((s) => ({
                        ...s,
                        from: t.from,
                        to: t.to,
                        layout: t.layout as Design['layout'],
                        tag: t.category === 'Headline' ? 'News' : t.category,
                        align: t.layout === 'center' ? 'center' : 'left',
                        templateId: t.id,
                      }))
                    }
                    aria-pressed={d.templateId === t.id}
                    className={cn(
                      'group overflow-hidden rounded-xl border text-left transition-all',
                      d.templateId === t.id
                        ? 'border-brand ring-2 ring-brand/30'
                        : 'border-line hover:border-muted/50',
                    )}
                  >
                    <div
                      className={cn(
                        'flex aspect-square flex-col p-2',
                        t.layout === 'center'
                          ? 'justify-center'
                          : t.layout === 'top'
                            ? 'justify-start'
                            : 'justify-end',
                      )}
                      style={{
                        background: `linear-gradient(135deg, ${t.from}, ${t.to})`,
                      }}
                    >
                      <span className="mb-1 h-1.5 w-8 rounded-full bg-amber-400" />
                      <span className="mb-0.5 h-1.5 w-full rounded bg-white/90" />
                      <span className="h-1.5 w-2/3 rounded bg-white/70" />
                    </div>
                    <p className="truncate px-2 py-1.5 text-xs font-medium">
                      {t.name}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* Center: preview */}
          <Card className="min-w-0 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold">Canvas Preview</h3>
              <Tabs
                value={d.ratio}
                onChange={(v) => set('ratio', v)}
                tabs={[
                  { id: '1:1', label: 'Square 1:1' },
                  { id: '4:5', label: 'Portrait 4:5' },
                  { id: '16:9', label: 'Wide 16:9' },
                ]}
              />
            </div>
            <div className="flex justify-center rounded-xl bg-subtle p-4">
              <canvas
                ref={canvas}
                aria-label="Design preview"
                className="h-auto max-h-[68vh] w-auto max-w-full rounded-lg shadow-pop"
              />
            </div>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button icon={Save} onClick={openRegisterFromCanvas}>
                Register in Asset Library
              </Button>
              <Button variant="primary" icon={Download} onClick={exportPng}>
                Export PNG
              </Button>
            </div>
          </Card>

          {/* Right: controls */}
          <Card className="xl:max-h-[calc(100vh-200px)] xl:overflow-y-auto">
            <CardHeader title="Customize Graphic" />
            <div className="space-y-5 p-5">
              <Field label="Headline">
                <Textarea
                  rows={3}
                  value={d.headline}
                  onChange={(e) => set('headline', e.target.value)}
                  maxLength={140}
                />
              </Field>
              <Field label="Category tag">
                <Input
                  value={d.tag}
                  onChange={(e) => set('tag', e.target.value)}
                  maxLength={20}
                  placeholder="Breaking"
                />
              </Field>
              <Field label="Brand footer text">
                <Input
                  value={d.brand}
                  onChange={(e) => set('brand', e.target.value)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Font">
                  <Select
                    value={d.font}
                    onChange={(e) => set('font', e.target.value)}
                  >
                    {Object.keys(fonts).map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Text position">
                  <Select
                    value={d.layout}
                    onChange={(e) =>
                      set('layout', e.target.value as Design['layout'])
                    }
                  >
                    <option value="top">Top</option>
                    <option value="center">Center</option>
                    <option value="bottom">Bottom</option>
                  </Select>
                </Field>
              </div>
              <Field label={`Text size · ${d.size}`}>
                <input
                  type="range"
                  min={40}
                  max={120}
                  value={d.size}
                  onChange={(e) => set('size', +e.target.value)}
                  className="w-full accent-[rgb(var(--brand))]"
                />
              </Field>
              <Field label={`Image overlay · ${d.overlay}%`}>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={d.overlay}
                  onChange={(e) => set('overlay', +e.target.value)}
                  className="w-full accent-[rgb(var(--brand))]"
                />
              </Field>
              <div>
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                  <Palette className="h-3.5 w-3.5" />
                  Background color
                </span>
                <div className="flex flex-wrap gap-2">
                  {swatches.map((s) => (
                    <button
                      key={s}
                      aria-label={`Color ${s}`}
                      onClick={() =>
                        setD((x) => ({ ...x, from: s, to: '#0b0b1f' }))
                      }
                      className={cn(
                        'h-7 w-7 rounded-full ring-offset-2 ring-offset-surface transition',
                        d.from === s ? 'ring-2 ring-brand' : 'hover:scale-110',
                      )}
                      style={{ background: s }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Type className="h-3.5 w-3.5" />
                  Text color
                </span>
                <div className="flex gap-2">
                  {['#ffffff', '#fde68a', '#111827'].map((c) => (
                    <button
                      key={c}
                      aria-label={`Text ${c}`}
                      onClick={() => set('color', c)}
                      className={cn(
                        'h-7 w-7 rounded-full border border-line ring-offset-2 ring-offset-surface',
                        d.color === c && 'ring-2 ring-brand',
                      )}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </div>
              <Field label="Alignment">
                <Tabs
                  value={d.align}
                  onChange={(v) => set('align', v)}
                  tabs={[
                    { id: 'left', label: 'Left' },
                    { id: 'center', label: 'Center' },
                  ]}
                />
              </Field>

              <div className="space-y-2 border-t border-line pt-4">
                {[
                  {
                    k: 'bg' as const,
                    label: 'Apply background image',
                    has: !!bg,
                    clear: () => setBg(null),
                  },
                  {
                    k: 'logo' as const,
                    label: 'Apply logo overlay',
                    has: !!logo,
                    clear: () => setLogo(null),
                  },
                ].map((u) => (
                  <div key={u.k} className="flex gap-2">
                    <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 py-2.5 text-sm font-medium text-muted transition-colors focus-within:ring-2 focus-within:ring-brand hover:border-brand hover:text-brand">
                      <Upload className="h-4 w-4" />
                      {u.has ? 'Replace' : u.label}
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => void handleCanvasImageUpload(e, u.k)}
                      />
                    </label>
                    {u.has && (
                      <Button
                        size="icon"
                        variant="secondary"
                        aria-label="Remove"
                        onClick={u.clear}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      )}

      <RegisterMediaModal
        open={registerOpen}
        onClose={() => {
          setRegisterOpen(false)
          setRegisterDefaults(undefined)
          setRegisterDefaultFile(null)
        }}
        submitting={assetBusy}
        onRegister={handleRegisterAsset}
        onUpload={handleUploadAsset}
        defaults={registerDefaults}
        defaultFile={registerDefaultFile}
      />

      <Modal
        open={!!previewAsset}
        onClose={() => setPreviewAsset(null)}
        wide
        title={previewAsset?.fileName ?? ''}
        description={
          previewAsset
            ? `${previewAsset.mimeType} · ${formatBytes(previewAsset.sizeBytes)}`
            : ''
        }
      >
        {previewAsset && (
          <div className="space-y-3">
            <div className="flex max-h-[60vh] items-center justify-center overflow-hidden rounded-xl bg-subtle p-2">
              {previewAsset.mediaType === 'IMAGE' ? (
                <img
                  src={previewAsset.url}
                  alt={previewAsset.altText ?? previewAsset.fileName}
                  className="max-h-[55vh] w-auto rounded-lg object-contain"
                />
              ) : previewAsset.mediaType === 'VIDEO' ? (
                <video
                  src={previewAsset.url}
                  controls
                  className="max-h-[55vh] w-full rounded-lg"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted">
                  <FileText className="h-10 w-10" />
                  <span>{previewAsset.fileName}</span>
                  <a
                    href={previewAsset.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-brand hover:underline"
                  >
                    Open Document URL
                  </a>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <Badge className="bg-subtle text-muted">
                {previewAsset.storageKey ?? 'External URL'}
              </Badge>
              <span className="truncate font-mono">{previewAsset.url}</span>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        danger
        title="Delete MediaAsset permanently?"
        confirmLabel="Delete asset"
        text={
          deleteTarget
            ? `Deleting “${deleteTarget.fileName}” also removes all ContentMedia attachments pointing to it across Original Content and Platform Variants.`
            : ''
        }
        onConfirm={() => void handleDeleteAsset()}
      />
    </div>
  )
}
