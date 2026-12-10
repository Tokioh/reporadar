import { useState } from 'react'
import { CheckCircle2, GitBranch, Loader2, Plus, Sparkles, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Repository } from '../types'

interface IndexRepoModalProps {
  open: boolean
  onClose: () => void
  onIndexed: (repo: Repository, similar: Repository[]) => void
}

const QUICK_REPOS = [
  'vercel/next.js',
  'vitejs/vite',
  'tailwindlabs/tailwindcss',
  'prisma/prisma',
  'Tokioh/reporadar',
]

export function IndexRepoModal({ open, onClose, onIndexed }: IndexRepoModalProps) {
  const [repoInput, setRepoInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  if (!open) return null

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-2xl border border-emerald-500/25 bg-zinc-950 p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
            <GitBranch className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Index Any Public GitHub Repository
            </h2>
            <p className="text-xs text-zinc-400">
              Fetches metadata + README, embeds with <span className="font-mono text-emerald-300">gte-small</span>, and broadcasts live via Realtime.
            </p>
          </div>
        </div>

        <form
          className="mt-5 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            handleIndex()
          }}
        >
          <input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="https://github.com/owner/repo or owner/repo"
            disabled={loading}
            className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !repoInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Index
          </button>
        </form>

        {/* Quick suggestions */}
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Try indexing live
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REPOS.map((slug) => (
              <button
                key={slug}
                type="button"
                disabled={loading}
                onClick={() => {
                  setRepoInput(slug)
                  handleIndex(slug)
                }}
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
              >
                {slug}
              </button>
            ))}
          </div>
        </div>

        {loading && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-emerald-300">
            <Sparkles className="h-4 w-4 animate-pulse" />
            Fetching GitHub API &rarr; computing 384d vector &rarr; saving to pgvector...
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
