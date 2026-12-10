import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowUpRight,
  BookmarkCheck,
  Check,
  ExternalLink,
  FileText,
  FolderKanban,
  GitCompareArrows,
  Loader2,
  Pencil,
  Radar,
  Search,
  Sparkles,
  Star,
  StickyNote,
  Terminal,
  Trash2,
} from 'lucide-react'
import type { Repository } from '../types'

export interface SavedRepoEntry extends Repository {
  saved_id: string
  collection_name: string
  note: string
  saved_at: string
}

export interface SavedCollectionViewProps {
  items: SavedRepoEntry[]
  onUpdateMeta: (
    repoId: string,
    collectionName: string,
    note: string
  ) => Promise<boolean>
  onRemove: (repo: Repository) => void
  onFindSimilar: (repo: Repository) => void
  onToggleCompare: (repo: Repository) => void
  comparedRepoIds: string[]
  onExploreSearch: () => void
}

const PRESET_COLLECTIONS = [
  'Saved',
  'Hackathon Stack',
  'AI Agents',
  'UI & Frontend',
  'Infra',
] as const

const LANG_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  Rust: '#dea584',
  Go: '#00ADD8',
  C: '#555555',
  'C++': '#f34b7d',
  Zig: '#ec915c',
  Elixir: '#6e4a7e',
  PHP: '#4F5D95',
  Swift: '#F05138',
  Kotlin: '#A97BFF',
  Java: '#b07219',
}

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}

function normalizeCollectionName(value: string | null | undefined): string {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : 'Saved'
}

function buildStackMarkdown(
  items: SavedRepoEntry[],
  collectionLabel: string
): string {
  const lines = items.map((item) => {
    const fullName = item.full_name || `${item.owner}/${item.name}`
    const metaParts: string[] = []
    if (item.language) metaParts.push(item.language)
    metaParts.push(`★ ${item.stars.toLocaleString('en-US')}`)
    const noteText = item.note.trim().replace(/\s+/g, ' ')
    const suffix = noteText ? ` — ${noteText}` : ''
    return `- [${fullName}](${item.html_url}) (${metaParts.join(' · ')})${suffix}`
  })

  return `## RepoRadar Stack — ${collectionLabel}\n\n${lines.join('\n')}`
}

function buildGitCloneScript(items: SavedRepoEntry[]): string {
  return items
    .map((item) => {
      const slug =
        item.owner && item.name ? `${item.owner}/${item.name}` : item.full_name
      return `git clone https://github.com/${slug}.git`
    })
    .join('\n')
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === 'undefined') return false

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall back to execCommand below when Clipboard API is restricted.
  }

  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', 'true')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    return copied
  } catch {
    return false
  }
}

export function SavedCollectionView({
  items,
  onUpdateMeta,
  onRemove,
  onFindSimilar,
  onToggleCompare,
  comparedRepoIds,
  onExploreSearch,
}: SavedCollectionViewProps) {
  const [activeCollection, setActiveCollection] = useState<string>('All')
  const [copiedMode, setCopiedMode] = useState<'markdown' | 'clone' | null>(null)
  const [editingRepoId, setEditingRepoId] = useState<string | null>(null)
  const [draftCollection, setDraftCollection] = useState<string>('Saved')
  const [draftNote, setDraftNote] = useState<string>('')
  const [savingRepoId, setSavingRepoId] = useState<string | null>(null)
  const [savingError, setSavingError] = useState<string | null>(null)

  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const collections = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of items) {
      const name = normalizeCollectionName(item.collection_name)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }

    const presetOrder = new Map<string, number>(
      PRESET_COLLECTIONS.map((name, idx) => [name, idx])
    )

    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => {
        const orderA = presetOrder.get(a.name)
        const orderB = presetOrder.get(b.name)
        if (orderA !== undefined && orderB !== undefined) return orderA - orderB
        if (orderA !== undefined) return -1
        if (orderB !== undefined) return 1
        return a.name.localeCompare(b.name)
      })
  }, [items])

  // Fall back to 'All' seamlessly if the active collection becomes empty after remove/rename.
  const effectiveCollection = useMemo(() => {
    if (activeCollection === 'All') return 'All'
    return collections.some((c) => c.name === activeCollection)
      ? activeCollection
      : 'All'
  }, [activeCollection, collections])

  const visibleItems = useMemo(() => {
    if (effectiveCollection === 'All') return items
    return items.filter(
      (item) =>
        normalizeCollectionName(item.collection_name) === effectiveCollection
    )
  }, [effectiveCollection, items])

  const handleCopyExport = async (mode: 'markdown' | 'clone') => {
    if (visibleItems.length === 0) return

    const collectionLabel =
      effectiveCollection === 'All' ? 'All Collections' : effectiveCollection
    const payload =
      mode === 'markdown'
        ? buildStackMarkdown(visibleItems, collectionLabel)
        : buildGitCloneScript(visibleItems)

    const ok = await copyTextToClipboard(payload)
    if (!ok) return

    setCopiedMode(mode)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedMode(null)
    }, 2000)
  }

  const handleToggleEdit = (item: SavedRepoEntry) => {
    if (editingRepoId === item.id) {
      setEditingRepoId(null)
      setSavingError(null)
      return
    }
    setEditingRepoId(item.id)
    setDraftCollection(normalizeCollectionName(item.collection_name))
    setDraftNote(item.note ?? '')
    setSavingError(null)
  }

  const handleCancelEdit = () => {
    if (savingRepoId) return
    setEditingRepoId(null)
    setSavingError(null)
  }

  const handleSaveMeta = async (
    event: FormEvent<HTMLFormElement>,
    repoId: string
  ) => {
    event.preventDefault()
    if (savingRepoId) return

    const nextCollection = draftCollection.trim() || 'Saved'
    const nextNote = draftNote.trim()

    setSavingRepoId(repoId)
    setSavingError(null)
    try {
      const ok = await onUpdateMeta(repoId, nextCollection, nextNote)
      if (ok) {
        setEditingRepoId(null)
      } else {
        setSavingError('Could not save changes. Please try again.')
      }
    } catch {
      setSavingError('Could not save changes. Please try again.')
    } finally {
      setSavingRepoId(null)
    }
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/75 p-8 text-center sm:p-10">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
          <BookmarkCheck className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-zinc-100">
          Build your curated engineering stack
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
          Save repositories from semantic search to group them into named
          collections, capture architecture notes, and export your shortlist as
          Markdown docs or ready-to-run{' '}
          <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
            git clone
          </code>{' '}
          scripts.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1">
            <FolderKanban className="h-3 w-3 text-emerald-400" />
            Named Collections
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1">
            <StickyNote className="h-3 w-3 text-cyan-400" />
            Stack Notes
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1">
            <Sparkles className="h-3 w-3 text-amber-400" />
            Markdown &amp; git clone Export
          </span>
        </div>

        <button
          type="button"
          onClick={onExploreSearch}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
        >
          <Search className="h-4 w-4" />
          Explore Semantic Search
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Collection Filter Pills + Stack Export Toolbar */}
      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/70 p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Collection Pills */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Filter saved repositories by collection"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveCollection === 'All'}
              onClick={() => setActiveCollection('All')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                effectiveCollection === 'All'
                  ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-200'
                  : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              <span>All</span>
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                  effectiveCollection === 'All'
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {items.length}
              </span>
            </button>

            {collections.map((col) => {
              const isActive = effectiveCollection === col.name
              return (
                <button
                  key={col.name}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveCollection(col.name)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <FolderKanban
                    className={`h-3 w-3 ${
                      isActive ? 'text-emerald-300' : 'text-zinc-500'
                    }`}
                  />
                  <span>{col.name}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                      isActive
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {col.count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Export Stack Actions */}
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              disabled={visibleItems.length === 0}
              onClick={() => handleCopyExport('markdown')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/40 hover:text-emerald-200 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {copiedMode === 'markdown' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <FileText className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>
                {copiedMode === 'markdown' ? 'Copied!' : 'Copy Markdown'}
              </span>
            </button>

            <button
              type="button"
              disabled={visibleItems.length === 0}
              onClick={() => handleCopyExport('clone')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-cyan-500/40 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {copiedMode === 'clone' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Terminal className="h-3.5 w-3.5 text-cyan-400" />
              )}
              <span>
                {copiedMode === 'clone' ? 'Copied!' : 'Copy git clone'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Saved Repo Cards Grid */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {visibleItems.map((item) => {
          const collectionLabel = normalizeCollectionName(item.collection_name)
          const trimmedNote = item.note.trim()
          const isEditing = editingRepoId === item.id
          const isSaving = savingRepoId === item.id
          const isCompared = comparedRepoIds.includes(item.id)
          const compareDisabled = comparedRepoIds.length >= 2 && !isCompared
          const normalizedDraftCollection =
            draftCollection.trim() || 'Saved'

          return (
            <article
              key={item.saved_id || item.id}
              className={`group flex flex-col justify-between rounded-2xl border p-4 transition-all duration-200 ${
                isEditing
                  ? 'border-emerald-500/45 bg-emerald-950/15 shadow-[0_0_24px_-10px_rgba(62,207,142,0.3)]'
                  : 'border-zinc-800/90 bg-zinc-950/70 hover:border-zinc-700 hover:bg-zinc-900/70'
              }`}
            >
              <div>
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-start gap-3">
                    <img
                      src={
                        item.avatar_url ||
                        `https://github.com/${item.owner}.png?size=80`
                      }
                      alt={item.owner}
                      className="h-9 w-9 shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 object-cover"
                      loading="lazy"
                    />
                    <div className="min-w-0">
                      <a
                        href={item.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-full items-center gap-1 font-mono text-sm font-semibold text-zinc-100 transition-colors hover:text-emerald-300"
                      >
                        <span className="truncate">
                          <span className="text-zinc-400">{item.owner}/</span>
                          {item.name}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-400" />
                      </a>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
                        {item.language && (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{
                                backgroundColor:
                                  LANG_COLORS[item.language] ?? '#3ecf8e',
                              }}
                            />
                            {item.language}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Star className="h-3 w-3 text-amber-400/90" />
                          {formatCompact(item.stars)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300">
                          <FolderKanban className="h-3 w-3" />
                          {collectionLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (editingRepoId === item.id && !savingRepoId) {
                        setEditingRepoId(null)
                        setSavingError(null)
                      }
                      onRemove(item)
                    }}
                    title={`Remove ${item.full_name} from saved`}
                    aria-label={`Remove ${item.full_name} from saved`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/90 px-2 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Remove</span>
                  </button>
                </div>

                {/* Description */}
                <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-zinc-300">
                  {item.description || 'No description provided on GitHub.'}
                </p>

                {/* Personal Note Display + Edit Toggle */}
                <div className="mt-3 space-y-2.5">
                  {trimmedNote && !isEditing && (
                    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-2 text-xs">
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        <StickyNote className="h-3 w-3 text-emerald-400" />
                        Stack Note
                      </div>
                      <p className="whitespace-pre-line leading-relaxed text-zinc-200">
                        {trimmedNote}
                      </p>
                    </div>
                  )}

                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => handleToggleEdit(item)}
                      aria-expanded={false}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-200"
                    >
                      <Pencil className="h-3 w-3 text-emerald-400" />
                      Edit Collection &amp; Note
                    </button>
                  )}

                  {/* Inline Edit Form */}
                  {isEditing && (
                    <form
                      onSubmit={(e) => handleSaveMeta(e, item.id)}
                      className="animate-fade-slide-up space-y-3 rounded-xl border border-emerald-500/30 bg-zinc-900/85 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                          <Pencil className="h-3 w-3" />
                          Edit Collection &amp; Note
                        </span>
                      </div>

                      {/* Preset Collection Buttons */}
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-medium text-zinc-400">
                          Quick Presets
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {PRESET_COLLECTIONS.map((preset) => {
                            const selected =
                              normalizedDraftCollection === preset
                            return (
                              <button
                                key={preset}
                                type="button"
                                disabled={isSaving}
                                onClick={() => setDraftCollection(preset)}
                                className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-60 ${
                                  selected
                                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                    : 'border-zinc-700/80 bg-zinc-950/70 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                                }`}
                              >
                                {preset}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {/* Custom Collection Input */}
                      <div>
                        <label
                          htmlFor={`collection-input-${item.id}`}
                          className="mb-1 block text-[11px] font-medium text-zinc-400"
                        >
                          Collection Name
                        </label>
                        <input
                          id={`collection-input-${item.id}`}
                          type="text"
                          value={draftCollection}
                          disabled={isSaving}
                          maxLength={64}
                          onChange={(e) => setDraftCollection(e.target.value)}
                          placeholder="Saved"
                          className="w-full rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 transition-colors focus:border-emerald-400/60 focus:outline-none disabled:opacity-60"
                        />
                      </div>

                      {/* Note Textarea */}
                      <div>
                        <label
                          htmlFor={`note-input-${item.id}`}
                          className="mb-1 block text-[11px] font-medium text-zinc-400"
                        >
                          Personal Note
                        </label>
                        <textarea
                          id={`note-input-${item.id}`}
                          rows={2}
                          value={draftNote}
                          disabled={isSaving}
                          maxLength={500}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="Why you picked this repo for your stack..."
                          className="w-full resize-y rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1.5 text-xs leading-relaxed text-zinc-100 placeholder-zinc-500 transition-colors focus:border-emerald-400/60 focus:outline-none disabled:opacity-60"
                        />
                      </div>

                      {savingError && (
                        <p className="text-[11px] text-red-300">
                          {savingError}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={handleCancelEdit}
                          className="rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-zinc-100 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSaving}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSaving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>{isSaving ? 'Saving...' : 'Save'}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>

              {/* Card Action Footer */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 pt-3">
                <button
                  type="button"
                  onClick={() => onFindSimilar(item)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:border-emerald-400/50 hover:bg-emerald-500/20"
                >
                  <Radar className="h-3.5 w-3.5" />
                  Find similar
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={compareDisabled}
                    onClick={() => onToggleCompare(item)}
                    title={
                      compareDisabled
                        ? 'Compare tray has 2 repos selected'
                        : isCompared
                          ? 'Remove from compare'
                          : 'Compare repository'
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      isCompared
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                        : compareDisabled
                          ? 'cursor-not-allowed border-zinc-800 bg-zinc-900 text-zinc-500 opacity-50'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-cyan-500/40 hover:text-cyan-200'
                    }`}
                  >
                    <GitCompareArrows className="h-3.5 w-3.5" />
                    <span>{isCompared ? 'Compared' : 'Compare'}</span>
                  </button>

                  <a
                    href={item.html_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                    <span>GitHub</span>
                  </a>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
