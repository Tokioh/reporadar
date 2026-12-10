import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CheckCircle2, GitBranch, Loader2, Plus, Sparkles, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Repository } from '../types'

interface IndexRepoModalProps {
  open: boolean
  onClose: () => void
  onIndexed: (repo: Repository, similar: Repository[]) => void
}

type EcosystemCategory =
  | 'All'
  | 'Supabase/Web'
  | 'AI / ML'
  | 'Mobile'
  | 'DevOps'
  | 'GameDev'
  | 'Security'

interface EcosystemPresetGroup {
  category: Exclude<EcosystemCategory, 'All'>
  repos: readonly string[]
}

const ECOSYSTEM_CATEGORIES: readonly EcosystemCategory[] = [
  'All',
  'Supabase/Web',
  'AI / ML',
  'Mobile',
  'DevOps',
  'GameDev',
  'Security',
]

const ECOSYSTEM_PRESETS: readonly EcosystemPresetGroup[] = [
  {
    category: 'Supabase/Web',
    repos: ['Tokioh/reporadar', 'vercel/next.js', 'vitejs/vite', 'prisma/prisma'],
  },
  {
    category: 'AI / ML',
    repos: ['duckdb/duckdb', 'vllm-project/vllm', 'huggingface/transformers'],
  },
  {
    category: 'Mobile',
    repos: ['flutter/flutter', 'expo/expo', 'facebook/react-native'],
  },
  {
    category: 'DevOps',
    repos: ['kubernetes/kubernetes', 'grafana/grafana', 'caddyserver/caddy'],
  },
  {
    category: 'GameDev',
    repos: ['godotengine/godot', 'bevyengine/bevy', 'pixijs/pixijs'],
  },
  {
    category: 'Security',
    repos: ['tailscale/tailscale', 'projectdiscovery/nuclei'],
  },
]

export function IndexRepoModal({ open, onClose, onIndexed }: IndexRepoModalProps) {
  const [repoInput, setRepoInput] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<EcosystemCategory>('All')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Close on Esc unless an indexing request is currently in flight
  useEffect(() => {
    if (!open) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !loading) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, loading, onClose])

  if (!open) return null

  const visiblePresets =
    selectedCategory === 'All'
      ? ECOSYSTEM_PRESETS.flatMap((group) =>
          group.repos.map((slug) => ({ slug, category: group.category }))
        )
      : (ECOSYSTEM_PRESETS.find((group) => group.category === selectedCategory)?.repos ?? []).map(
          (slug) => ({ slug, category: selectedCategory })
        )

  async function handleIndex(value?: string) {
    const target = (value ?? repoInput).trim()
    if (!target) return

    setLoading(true)
    setError(null)
    setSuccessMsg(null)

    try {
      const { data, error: fnError } = await supabase.functions.invoke('index-repo', {
        body: { repoUrl: target },
      })

      if (fnError) {
        throw new Error(fnError.message || 'Could not index repository')
      }
      if (data?.error) {
        throw new Error(data.error)
      }

      setSuccessMsg(
        `Indexed ${data.repository.full_name} in ${data.latencyMs}ms with native gte-small (384d)`
      )
      setRepoInput('')
      onIndexed(data.repository, data.similar ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Indexing failed')
    } finally {
      setLoading(false)
    }
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void handleIndex()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="index-repo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onClose()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-emerald-500/25 bg-zinc-950 p-5 shadow-2xl sm:p-6">
        <button
          type="button"
          onClick={() => {
            if (!loading) onClose()
          }}
          disabled={loading}
          aria-label="Close Index Repository modal"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5 pr-8">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
            <GitBranch className="h-5 w-5" />
          </div>
          <div>
            <h2 id="index-repo-modal-title" className="text-base font-semibold text-zinc-100">
              Index Any Public GitHub Repository
            </h2>
            <p className="text-xs text-zinc-400">
              Fetches metadata + README, embeds with{' '}
              <span className="font-mono text-emerald-300">gte-small</span>, and broadcasts live via
              Realtime.
            </p>
          </div>
        </div>

        <form className="mt-5 flex flex-col gap-2 sm:flex-row" onSubmit={handleFormSubmit}>
          <input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="https://github.com/owner/repo or owner/repo"
            disabled={loading}
            className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40"
          />
          <button
            type="submit"
            disabled={loading || !repoInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Index
          </button>
        </form>

        {/* Categorized Ecosystem Presets */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Try indexing live by ecosystem
            </p>
            <span className="font-mono text-[10px] text-zinc-500">
              {visiblePresets.length} presets
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Repository ecosystem categories"
            className="mb-2.5 flex flex-wrap gap-1"
          >
            {ECOSYSTEM_CATEGORIES.map((category) => {
              const active = selectedCategory === category
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={loading}
                  onClick={() => setSelectedCategory(category)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                    active
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800/90 bg-zinc-900/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {category}
                </button>
              )
            })}
          </div>

          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-0.5">
            {visiblePresets.map(({ slug, category }) => (
              <button
                key={slug}
                type="button"
                disabled={loading}
                title={`Index ${slug} (${category})`}
                onClick={() => {
                  setRepoInput(slug)
                  void handleIndex(slug)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-300 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
              >
                <span>{slug}</span>
                {selectedCategory === 'All' && (
                  <span className="text-[10px] text-zinc-500">{category}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {loading && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-emerald-300">
            <Sparkles className="h-4 w-4 shrink-0 animate-pulse" />
            <span>
              Fetching GitHub API &rarr; computing 384d vector &rarr; saving to pgvector...
            </span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>
    </div>
  )
}
