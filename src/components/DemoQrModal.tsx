import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import {
  AlertTriangle,
  Check,
  Copy,
  GitBranch,
  Link2,
  QrCode,
  Radar,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import type { Repository } from '../types'

type DemoQrMode = 'index' | 'current'

interface DemoQrModalProps {
  open: boolean
  onlineCount: number
  indexedCount: number
  recentRepos: Repository[]
  onClose: () => void
  onOpenIndexModal: () => void
  onSelectRepo: (repo: Repository) => void
}

function normalizeOrigin(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

function buildTargetUrl(mode: DemoQrMode, customBaseUrl: string, fallbackOrigin: string): string {
  const base = normalizeOrigin(customBaseUrl) || normalizeOrigin(fallbackOrigin)
  if (!base) return ''

  if (mode === 'index') {
    return `${base}/?action=index`
  }

  if (typeof window === 'undefined') {
    return base
  }

  const pathname = window.location.pathname === '/' ? '' : window.location.pathname
  const search = window.location.search

  if (!pathname && !search) return base
  if (!pathname && search) return `${base}/${search}`
  return `${base}${pathname}${search}`
}

export function DemoQrModal({
  open,
  onlineCount,
  indexedCount,
  recentRepos,
  onClose,
  onOpenIndexModal,
  onSelectRepo,
}: DemoQrModalProps) {
  const defaultOrigin = typeof window !== 'undefined' ? window.location.origin : ''
  const [mode, setMode] = useState<DemoQrMode>('index')
  const [customBaseUrl, setCustomBaseUrl] = useState(defaultOrigin)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [qrError, setQrError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  const targetUrl = buildTargetUrl(mode, customBaseUrl, defaultOrigin)
  const isLocalhost = targetUrl.includes('localhost') || targetUrl.includes('127.0.0.1')
  const hasCustomOverride =
    Boolean(defaultOrigin) && normalizeOrigin(customBaseUrl) !== normalizeOrigin(defaultOrigin)

  // Generate QR code Data URL locally via qrcode when open or targetUrl changes
  useEffect(() => {
    if (!open || !targetUrl) return
    let cancelled = false

    QRCode.toDataURL(targetUrl, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#070b0a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url)
          setQrError(null)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setQrError(err instanceof Error ? err.message : 'Could not render QR code')
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, targetUrl])

  // Esc key listener to close modal
  useEffect(() => {
    if (!open) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  // Clear copy feedback timeout on unmount
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  if (!open) return null

  async function handleCopyUrl() {
    if (!targetUrl || typeof document === 'undefined') return
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(targetUrl)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = targetUrl
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopied(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const newestThreeRepos = [...recentRepos]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 3)

  const heading =
    mode === 'index'
      ? 'Scan to Index Your Builder Day Repo'
      : 'Scan to Open This Vector Radar'

  const subtitle =
    mode === 'index'
      ? 'Attendees can scan on their phone to submit any public GitHub repo and watch it appear live in pgvector via Supabase Realtime.'
      : 'Share the exact current semantic search query, selected repository, or vector comparison view across phones and laptops.'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-500/30 bg-zinc-950 p-5 shadow-[0_0_50px_-12px_rgba(62,207,142,0.35)] sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Live Demo QR modal"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex items-start gap-3 pr-8">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
            <QrCode className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Live Demo Mode
              </span>
              <span className="font-mono text-[11px] text-zinc-500">
                Supabase Realtime + pgvector
              </span>
            </div>
            <h2
              id="demo-qr-modal-title"
              className="mt-1.5 text-lg font-semibold tracking-tight text-zinc-100 sm:text-xl"
            >
              {heading}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400 sm:text-sm">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="mt-4 inline-flex w-full rounded-xl border border-zinc-800 bg-zinc-900/70 p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => setMode('index')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 sm:flex-initial ${
              mode === 'index'
                ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Builder Day Index
          </button>
          <button
            type="button"
            onClick={() => setMode('current')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 sm:flex-initial ${
              mode === 'current'
                ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Radar className="h-3.5 w-3.5" />
            Current Radar View
          </button>
        </div>

        {/* Main Two-Column Body: QR Code + Controls & Telemetry */}
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-[248px_1fr]">
          {/* Left: High-Contrast Scannable QR Card */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4">
            <div className="flex items-center justify-center rounded-2xl bg-white p-3 shadow-[0_0_28px_-6px_rgba(62,207,142,0.35)]">
              {qrError ? (
                <div className="flex h-48 w-48 flex-col items-center justify-center p-4 text-center text-xs text-red-600 sm:h-52 sm:w-52">
                  <AlertTriangle className="mb-1.5 h-5 w-5" />
                  <span>{qrError}</span>
                </div>
              ) : qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${targetUrl}`}
                  className="h-48 w-48 rounded-lg object-contain sm:h-52 sm:w-52"
                />
              ) : (
                <div className="flex h-48 w-48 items-center justify-center rounded-lg bg-zinc-100 text-xs font-medium text-zinc-500 sm:h-52 sm:w-52">
                  Generating QR...
                </div>
              )}
            </div>
            <p className="mt-2.5 text-center font-mono text-[11px] text-zinc-400">
              {mode === 'index' ? 'Opens /?action=index on mobile' : 'Preserves active radar filters'}
            </p>
          </div>

          {/* Right: URL Override, Actions & Live Telemetry */}
          <div className="flex min-w-0 flex-col justify-between gap-4">
            <div className="space-y-3">
              {/* Editable Base URL */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="demo-qr-base-url"
                    className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
                  >
                    <Link2 className="h-3.5 w-3.5 text-emerald-400" />
                    Public Base URL
                  </label>
                  {hasCustomOverride && (
                    <button
                      type="button"
                      onClick={() => setCustomBaseUrl(defaultOrigin)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  )}
                </div>
                <input
                  id="demo-qr-base-url"
                  type="url"
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="https://your-app.vercel.app"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40"
                />
                {targetUrl && (
                  <p
                    title={targetUrl}
                    className="mt-1.5 truncate rounded-lg border border-zinc-800/80 bg-zinc-900/40 px-2.5 py-1.5 font-mono text-[11px] text-zinc-400"
                  >
                    {targetUrl}
                  </p>
                )}
              </div>

              {isLocalhost && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>
                    Running on localhost — paste your public Vercel URL above before scanning from a phone.
                  </span>
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  disabled={!targetUrl}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-100 transition-colors hover:border-emerald-500/40 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy URL
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onOpenIndexModal()
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Index Repo Here
                </button>
              </div>
            </div>

            {/* Live Realtime Telemetry Panel */}
            <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/55 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  </span>
                  <span className="font-mono text-xs font-semibold text-emerald-300">
                    {onlineCount} {onlineCount === 1 ? 'dev' : 'devs'} live
                  </span>
                </div>
                <span className="rounded-md border border-zinc-700/80 bg-zinc-950/70 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                  {indexedCount} repos in pgvector
                </span>
              </div>

              <div className="mt-3 border-t border-zinc-800/80 pt-2.5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Latest Live Repos
                </p>
                {newestThreeRepos.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Waiting for incoming Builder Day repositories...
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {newestThreeRepos.map((repo) => (
                      <button
                        key={repo.id}
                        type="button"
                        onClick={() => {
                          onSelectRepo(repo)
                          onClose()
                        }}
                        title={`Explore ${repo.full_name} in vector radar`}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition-colors hover:border-emerald-500/45 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                      >
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                        <span className="truncate">{repo.full_name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
