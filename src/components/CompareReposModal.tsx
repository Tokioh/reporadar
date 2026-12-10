import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Code2,
  Flame,
  GitCompareArrows,
  GitFork,
  Link2,
  Loader2,
  Scale,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Repository } from '../types'

interface CompareReposModalProps {
  open: boolean
  repoA: Repository | null
  repoB: Repository | null
  allRepos: Repository[]
  onChangeRepoA: (repo: Repository) => void
  onChangeRepoB: (repo: Repository) => void
  onSwap: () => void
  onClose: () => void
  onCopyLink: () => void
  onTopicClick: (topic: string) => void
}

interface ComparisonMetrics {
  cosine_similarity: number
  shared_topics: string[]
  unique_to_a: string[]
  unique_to_b: string[]
  same_language: boolean
}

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

const GAUGE_RADIUS = 88
const GAUGE_ARC_LENGTH = Math.PI * GAUGE_RADIUS

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}

function getSimilarityTier(simPct: number) {
  if (simPct >= 88) {
    return {
      label: 'Architectural Twins',
      badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
      strokeStart: '#10b981',
      strokeEnd: '#2dd4bf',
      glowColor: 'rgba(16, 185, 129, 0.45)',
    }
  }
  if (simPct >= 80) {
    return {
      label: 'Strong Semantic Overlap',
      badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
      strokeStart: '#06b6d4',
      strokeEnd: '#38bdf8',
      glowColor: 'rgba(6, 182, 212, 0.45)',
    }
  }
  if (simPct >= 72) {
    return {
      label: 'Adjacent Stack',
      badgeClass: 'border-teal-500/40 bg-teal-500/15 text-teal-300',
      strokeStart: '#14b8a6',
      strokeEnd: '#5eead4',
      glowColor: 'rgba(20, 184, 166, 0.4)',
    }
  }
  return {
    label: 'Distinct Domains',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    strokeStart: '#f59e0b',
    strokeEnd: '#fcd34d',
    glowColor: 'rgba(245, 158, 11, 0.4)',
  }
}

const TOPIC_PANEL_VARIANTS = {
  emerald: {
    container: 'border-emerald-500/25 bg-emerald-950/15',
    count: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
    pill: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/60 hover:bg-emerald-500/20',
  },
  cyan: {
    container: 'border-cyan-500/25 bg-cyan-950/15',
    count: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
    pill: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:border-cyan-400/60 hover:bg-cyan-500/20',
  },
  violet: {
    container: 'border-violet-500/25 bg-violet-950/15',
    count: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
    pill: 'border-violet-500/30 bg-violet-500/10 text-violet-200 hover:border-violet-400/60 hover:bg-violet-500/20',
  },
} as const

interface TopicPanelProps {
  title: string
  topics: string[]
  emptyText: string
  variant: keyof typeof TOPIC_PANEL_VARIANTS
  onTopicClick: (topic: string) => void
  onClose: () => void
}

function TopicPanel({
  title,
  topics,
  emptyText,
  variant,
  onTopicClick,
  onClose,
}: TopicPanelProps) {
  const styles = TOPIC_PANEL_VARIANTS[variant]

  return (
    <div className={`rounded-2xl border p-4 ${styles.container}`}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="truncate text-xs font-semibold uppercase tracking-wider text-zinc-200">
          {title}
        </h4>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${styles.count}`}
        >
          {topics.length}
        </span>
      </div>

      {topics.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {topics.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => {
                onTopicClick(topic)
                onClose()
              }}
              className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${styles.pill}`}
            >
              #{topic}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-zinc-500">{emptyText}</p>
      )}
    </div>
  )
}

interface RepoCompareCardProps {
  slot: 'A' | 'B'
  repo: Repository
  otherRepo: Repository
}

function RepoCompareCard({ slot, repo, otherRepo }: RepoCompareCardProps) {
  const isSlotA = slot === 'A'
  const slotBadgeClass = isSlotA
    ? 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300'
    : 'border-violet-500/35 bg-violet-500/15 text-violet-300'
  const starBarClass = isSlotA
    ? 'from-cyan-500 to-emerald-400'
    : 'from-violet-500 to-cyan-400'

  const maxStars = Math.max(repo.stars, otherRepo.stars, 1)
  const starPct = repo.stars === 0 ? 0 : Math.max(4, Math.round((repo.stars / maxStars) * 100))
  const isStarLeader = repo.stars > otherRepo.stars

  return (
    <article className="flex flex-col rounded-2xl border border-zinc-800/90 bg-zinc-950/80 p-4 sm:p-5">
      {/* Identity Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={repo.avatar_url || `https://github.com/${repo.owner}.png?size=80`}
            alt={repo.owner}
            className="h-11 w-11 shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 object-cover"
          />
          <div className="min-w-0">
            <a
              href={repo.html_url}
              target="_blank"
              rel="noreferrer"
              className="group inline-flex max-w-full items-center gap-1 font-mono text-sm font-semibold text-zinc-100 transition-colors hover:text-emerald-300"
            >
              <span className="truncate">
                <span className="text-zinc-400">{repo.owner}/</span>
                {repo.name}
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-400" />
            </a>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 text-[11px] text-zinc-300">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: repo.language
                      ? (LANG_COLORS[repo.language] ?? '#3ecf8e')
                      : '#71717a',
                  }}
                />
                {repo.language || 'Unknown'}
              </span>
              {repo.license && repo.license !== 'NOASSERTION' && (
                <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                  <Scale className="h-3 w-3 text-zinc-500" />
                  {repo.license}
                </span>
              )}
            </div>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold ${slotBadgeClass}`}
        >
          Repo {slot}
        </span>
      </div>

      {/* Relative Star Comparison Bar */}
      <div className="mt-4 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
            <Star className="h-3.5 w-3.5 text-amber-400" />
            GitHub Stars
          </span>
          <div className="flex items-center gap-2 font-mono">
            {isStarLeader && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                Higher
              </span>
            )}
            <span className="font-semibold text-zinc-100">
              {repo.stars.toLocaleString()}
            </span>
          </div>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-950">
          <div
            className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${starBarClass}`}
            style={{ width: `${starPct}%` }}
          />
        </div>
      </div>

      {/* Forks / License / Upvotes */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-2.5 py-2">
          <div className="flex items-center gap-1 text-[11px] text-zinc-500">
            <GitFork className="h-3 w-3" />
            Forks
          </div>
          <p className="mt-0.5 font-mono text-xs font-semibold text-zinc-200">
            {formatCompact(repo.forks)}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-2.5 py-2">
          <div className="flex items-center gap-1 text-[11px] text-zinc-500">
            <Scale className="h-3 w-3" />
            License
          </div>
          <p className="mt-0.5 truncate font-mono text-xs font-semibold text-zinc-200">
            {repo.license && repo.license !== 'NOASSERTION' ? repo.license : 'None'}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-2.5 py-2">
          <div className="flex items-center gap-1 text-[11px] text-zinc-500">
            <Flame className="h-3 w-3 text-emerald-400" />
            Upvotes
          </div>
          <p className="mt-0.5 font-mono text-xs font-semibold text-zinc-200">
            {repo.upvotes_count.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Description */}
      <p className="mt-3.5 text-sm leading-relaxed text-zinc-300">
        {repo.description || 'No description provided on GitHub.'}
      </p>

      {/* README Excerpt Preview */}
      <div className="mt-3.5 flex flex-1 flex-col">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          <BookOpen className="h-3 w-3 text-emerald-400/80" />
          README Excerpt
        </div>
        <div className="max-h-28 flex-1 overflow-y-auto rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-400">
          {repo.readme_excerpt?.trim() || 'No README excerpt indexed for this repository.'}
        </div>
      </div>
    </article>
  )
}

export function CompareReposModal({
  open,
  repoA,
  repoB,
  allRepos,
  onChangeRepoA,
  onChangeRepoB,
  onSwap,
  onClose,
  onCopyLink,
  onTopicClick,
}: CompareReposModalProps) {
  const titleId = useId()
  const gradientId = useId()
  const selectAId = useId()
  const selectBId = useId()

  const [copied, setCopied] = useState(false)
  const copyTimeoutRef = useRef<number | null>(null)

  const repoAId = repoA?.id ?? null
  const repoBId = repoB?.id ?? null
  const pairKey = open && repoAId && repoBId ? `${repoAId}:${repoBId}` : null

  const [resultState, setResultState] = useState<{
    pairKey: string
    data: ComparisonMetrics | null
    error: string | null
  } | null>(null)

  const loading = Boolean(pairKey && resultState?.pairKey !== pairKey)
  const activeResult = pairKey && resultState?.pairKey === pairKey ? resultState : null
  const metrics = activeResult?.data ?? null
  const rpcError = activeResult?.error ?? null

  const selectorRepos = useMemo(() => {
    const byId = new Map<string, Repository>()
    for (const repo of allRepos) {
      byId.set(repo.id, repo)
    }
    if (repoA && !byId.has(repoA.id)) byId.set(repoA.id, repoA)
    if (repoB && !byId.has(repoB.id)) byId.set(repoB.id, repoB)
    return Array.from(byId.values()).sort((a, b) =>
      a.full_name.localeCompare(b.full_name)
    )
  }, [allRepos, repoA, repoB])

  useEffect(() => {
    if (!pairKey || !repoAId || !repoBId) return

    const activePairKey = pairKey
    const idA = repoAId
    const idB = repoBId
    let cancelled = false

    async function fetchComparison() {
      try {
        const { data, error } = await supabase.rpc('compare_repositories', {
          repo_a_id: idA,
          repo_b_id: idB,
        })

        if (cancelled) return

        if (error) {
          setResultState({
            pairKey: activePairKey,
            data: null,
            error: error.message || 'Failed to compute vector comparison.',
          })
          return
        }

        const rawRow = Array.isArray(data) ? data[0] : data
        if (!rawRow) {
          setResultState({
            pairKey: activePairKey,
            data: null,
            error: 'No comparison metrics returned for this repository pair.',
          })
          return
        }

        const parsed: ComparisonMetrics = {
          cosine_similarity: Number(rawRow.cosine_similarity ?? 0),
          shared_topics: Array.isArray(rawRow.shared_topics) ? rawRow.shared_topics : [],
          unique_to_a: Array.isArray(rawRow.unique_to_a) ? rawRow.unique_to_a : [],
          unique_to_b: Array.isArray(rawRow.unique_to_b) ? rawRow.unique_to_b : [],
          same_language: Boolean(rawRow.same_language),
        }

        setResultState({
          pairKey: activePairKey,
          data: parsed,
          error: null,
        })
      } catch (err) {
        if (cancelled) return
        setResultState({
          pairKey: activePairKey,
          data: null,
          error:
            err instanceof Error
              ? err.message
              : 'Unexpected error while comparing repository vectors.',
        })
      }
    }

    void fetchComparison()

    return () => {
      cancelled = true
    }
  }, [pairKey, repoAId, repoBId])

  useEffect(() => {
    if (!open) return

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current)
      }
    }
  }, [])

  if (!open) return null

  function handleCopyClick() {
    onCopyLink()
    setCopied(true)
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current)
    }
    copyTimeoutRef.current = window.setTimeout(() => {
      setCopied(false)
      copyTimeoutRef.current = null
    }, 2000)
  }

  function handleSelectRepo(slot: 'A' | 'B', repoId: string) {
    const found = selectorRepos.find((r) => r.id === repoId)
    if (!found) return
    if (slot === 'A') onChangeRepoA(found)
    else onChangeRepoB(found)
  }

  const simPct = metrics ? Math.round(metrics.cosine_similarity * 100) : 0
  const clampedSim = metrics ? Math.max(0, Math.min(1, metrics.cosine_similarity)) : 0
  const tier = getSimilarityTier(simPct)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative my-auto max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-emerald-500/25 bg-[#070b0a] shadow-[0_24px_80px_-20px_rgba(16,185,129,0.35)]"
      >
        {/* Sticky Header */}
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950/90 px-4 py-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
              <GitCompareArrows className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="truncate text-base font-semibold text-zinc-100">
                1 vs 1 Vector Comparator
              </h2>
              <p className="truncate text-xs text-zinc-400">
                Direct 384d pgvector cosine distance &amp; topic overlap
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSwap}
              disabled={!repoA || !repoB}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-cyan-500/40 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Swap</span>
            </button>

            <button
              type="button"
              onClick={handleCopyClick}
              disabled={!repoA || !repoB}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                copied
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-emerald-500/40 hover:text-emerald-300'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Copy Compare Link</span>
                  <span className="sm:hidden">Copy Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close comparator modal"
              className="rounded-xl border border-zinc-800/80 bg-zinc-900/80 p-1.5 text-zinc-400 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-5 p-4 sm:p-6">
          {/* Repo Selector Row */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-3">
              <label
                htmlFor={selectAId}
                className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-cyan-300"
              >
                <span>Repository A</span>
                {repoA?.language && (
                  <span className="font-mono text-[10px] font-normal text-zinc-400">
                    {repoA.language}
                  </span>
                )}
              </label>
              <select
                id={selectAId}
                value={repoA?.id ?? ''}
                onChange={(e) => handleSelectRepo('A', e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-cyan-500/60 focus:outline-none"
              >
                {!repoA && (
                  <option value="" disabled>
                    Select Repository A...
                  </option>
                )}
                {selectorRepos.map((repo) => (
                  <option key={repo.id} value={repo.id}>
                    {repo.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-3">
              <label
                htmlFor={selectBId}
                className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-violet-300"
              >
                <span>Repository B</span>
                {repoB?.language && (
                  <span className="font-mono text-[10px] font-normal text-zinc-400">
                    {repoB.language}
                  </span>
                )}
              </label>
              <select
                id={selectBId}
                value={repoB?.id ?? ''}
                onChange={(e) => handleSelectRepo('B', e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-violet-500/60 focus:outline-none"
              >
                {!repoB && (
                  <option value="" disabled>
                    Select Repository B...
                  </option>
                )}
                {selectorRepos.map((repo) => (
                  <option key={repo.id} value={repo.id}>
                    {repo.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Missing Repo Empty State */}
          {(!repoA || !repoB) && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/60 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                <GitCompareArrows className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-zinc-100">
                Select two repositories to compare
              </h3>
              <p className="mt-1 max-w-md text-xs text-zinc-400">
                Choose both Repository A and Repository B above to inspect their 384d
                pgvector cosine similarity, language alignment, and topic Venn breakdown.
              </p>
            </div>
          )}

          {/* Active Comparison Content */}
          {repoA && repoB && (
            <>
              {/* Center Cosine Similarity Gauge */}
              <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/90 p-5">
                {loading ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                      <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                    <p className="mt-3 font-mono text-xs text-emerald-300">
                      Computing 384d pgvector cosine distance...
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">
                      {repoA.full_name} vs {repoB.full_name}
                    </p>
                  </div>
                ) : rpcError ? (
                  <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <div>
                      <p className="font-semibold text-red-100">
                        Could not compute vector similarity
                      </p>
                      <p className="mt-1 text-red-300/90">{rpcError}</p>
                    </div>
                  </div>
                ) : metrics ? (
                  <div className="flex flex-col items-center">
                    <div className="relative flex flex-col items-center">
                      <svg
                        viewBox="0 0 240 132"
                        className="h-36 w-64 overflow-visible"
                        aria-label={`Cosine similarity ${simPct}%`}
                      >
                        <defs>
                          <linearGradient
                            id={gradientId}
                            x1="0%"
                            y1="0%"
                            x2="100%"
                            y2="0%"
                          >
                            <stop offset="0%" stopColor={tier.strokeStart} />
                            <stop offset="100%" stopColor={tier.strokeEnd} />
                          </linearGradient>
                        </defs>

                        {/* Subtle inner guide arc */}
                        <path
                          d="M 52 112 A 68 68 0 0 1 188 112"
                          fill="none"
                          stroke="#27272a"
                          strokeWidth="1"
                          strokeDasharray="3 4"
                        />

                        {/* Background gauge track */}
                        <path
                          d="M 32 112 A 88 88 0 0 1 208 112"
                          fill="none"
                          stroke="#18181b"
                          strokeWidth="14"
                          strokeLinecap="round"
                        />

                        {/* Active cosine similarity arc */}
                        <path
                          d="M 32 112 A 88 88 0 0 1 208 112"
                          fill="none"
                          stroke={`url(#${gradientId})`}
                          strokeWidth="14"
                          strokeLinecap="round"
                          strokeDasharray={GAUGE_ARC_LENGTH}
                          strokeDashoffset={GAUGE_ARC_LENGTH * (1 - clampedSim)}
                          style={{
                            filter: `drop-shadow(0 0 10px ${tier.glowColor})`,
                            transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        />

                        <text
                          x="24"
                          y="128"
                          textAnchor="middle"
                          className="fill-zinc-500 font-mono text-[10px]"
                        >
                          0%
                        </text>
                        <text
                          x="214"
                          y="128"
                          textAnchor="middle"
                          className="fill-zinc-500 font-mono text-[10px]"
                        >
                          100%
                        </text>
                      </svg>

                      <div className="-mt-16 flex flex-col items-center text-center">
                        <span className="font-mono text-4xl font-bold tracking-tight text-zinc-50">
                          {simPct}%
                        </span>
                        <span className="mt-1 font-mono text-xs text-zinc-400">
                          cos &theta; = {metrics.cosine_similarity.toFixed(4)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${tier.badgeClass}`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {tier.label}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                          metrics.same_language
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                        }`}
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        {metrics.same_language ? 'Same Language' : 'Cross-Language'}
                      </span>
                    </div>
                  </div>
                ) : null}
              </section>

              {/* Side-by-Side Metric & Architecture Cards */}
              <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <RepoCompareCard slot="A" repo={repoA} otherRepo={repoB} />
                <RepoCompareCard slot="B" repo={repoB} otherRepo={repoA} />
              </section>

              {/* Topic Venn Breakdown */}
              {metrics && !loading && !rpcError && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Topic Venn Breakdown
                    </h3>
                    <span className="text-[11px] text-zinc-500">
                      Click any topic to explore it on the radar
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <TopicPanel
                      title="Shared Topics"
                      topics={metrics.shared_topics}
                      emptyText="No overlapping GitHub topics between these repos."
                      variant="emerald"
                      onTopicClick={onTopicClick}
                      onClose={onClose}
                    />
                    <TopicPanel
                      title={`Only in ${repoA.name}`}
                      topics={metrics.unique_to_a}
                      emptyText={`No unique topics exclusive to ${repoA.name}.`}
                      variant="cyan"
                      onTopicClick={onTopicClick}
                      onClose={onClose}
                    />
                    <TopicPanel
                      title={`Only in ${repoB.name}`}
                      topics={metrics.unique_to_b}
                      emptyText={`No unique topics exclusive to ${repoB.name}.`}
                      variant="violet"
                      onTopicClick={onTopicClick}
                      onClose={onClose}
                    />
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
