import { Fragment, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  CircleDot,
  ExternalLink,
  FileText,
  Flame,
  GitCompareArrows,
  GitFork,
  Radar,
  Scale,
  Sparkles,
  Star,
} from 'lucide-react'
import { computeMatchSignals, highlightTextParts } from '../lib/matchSignals'
import type { Repository } from '../types'

export interface RepoCardProps {
  repo: Repository
  isSelected: boolean
  isSaved: boolean
  isUpvoted: boolean
  isCompared?: boolean
  compareDisabled?: boolean
  isNewlyDiscovered?: boolean
  activeQuery?: string
  referenceRepo?: Repository | null
  onSelect: () => void
  onFindSimilar: (repo: Repository) => void
  onToggleSave: (repo: Repository) => void
  onToggleUpvote: (repo: Repository) => void
  onToggleCompare?: (repo: Repository) => void
  onTopicClick: (topic: string) => void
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

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}

function HighlightedText({
  text,
  keywords,
}: {
  text: string
  keywords: string[]
}) {
  const parts = highlightTextParts(text, keywords)
  return (
    <>
      {parts.map((part, idx) =>
        part.match ? (
          <mark
            key={idx}
            className="rounded bg-emerald-500/20 px-0.5 text-emerald-200"
          >
            {part.text}
          </mark>
        ) : (
          <Fragment key={idx}>{part.text}</Fragment>
        ),
      )}
    </>
  )
}

export function RepoCard({
  repo,
  isSelected,
  isSaved,
  isUpvoted,
  isCompared = false,
  compareDisabled = false,
  isNewlyDiscovered = false,
  activeQuery,
  referenceRepo,
  onSelect,
  onFindSimilar,
  onToggleSave,
  onToggleUpvote,
  onToggleCompare,
  onTopicClick,
}: RepoCardProps) {
  const [showReadme, setShowReadme] = useState(false)

  const hasSim = typeof repo.similarity === 'number'
  const hasHybridFts = typeof repo.fts_rank === 'number' && repo.fts_rank > 0
  const simPct = hasSim
    ? Math.max(1, Math.min(99, Math.round((repo.similarity ?? 0) * 100)))
    : null

  const signals = useMemo(() => {
    if (!hasSim) return null
    const trimmedQuery = activeQuery?.trim()
    if (!trimmedQuery && !referenceRepo) return null
    return computeMatchSignals(repo, {
      query: trimmedQuery || undefined,
      referenceRepo,
    })
  }, [hasSim, activeQuery, referenceRepo, repo])

  const matchedTopicSet = useMemo(
    () => new Set((signals?.matchedTopics ?? []).map((t) => t.toLowerCase())),
    [signals],
  )
  const highlightKeywords = signals?.matchedKeywords ?? []
  const hasReadme = Boolean(repo.readme_excerpt?.trim())

  const badgeClass =
    simPct !== null
      ? simPct >= 84
        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
        : simPct >= 78
          ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
          : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
      : ''

  const barClass =
    simPct !== null
      ? simPct >= 84
        ? 'from-emerald-500 to-teal-300'
        : simPct >= 78
          ? 'from-cyan-500 to-sky-300'
          : 'from-amber-500 to-yellow-300'
      : ''

  return (
    <article
      id={`repo-card-${repo.id}`}
      onClick={onSelect}
      className={`group relative cursor-pointer scroll-mt-24 rounded-2xl border p-4 transition-all duration-200 ${
        isSelected
          ? 'border-emerald-400/60 bg-emerald-950/20 shadow-[0_0_28px_-8px_rgba(62,207,142,0.35)]'
          : 'border-zinc-800/90 bg-zinc-950/70 hover:border-zinc-700 hover:bg-zinc-900/70'
      }`}
    >
      {/* Top row: Repo identity + Similarity badge */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={repo.avatar_url || `https://github.com/${repo.owner}.png?size=80`}
            alt={repo.owner}
            className="h-9 w-9 shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 object-cover"
            loading="lazy"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <a
                href={repo.html_url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="truncate font-mono text-sm font-semibold text-zinc-100 transition-colors hover:text-emerald-300"
              >
                <span className="text-zinc-400">{repo.owner}/</span>
                {repo.name}
              </a>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-400" />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
              {repo.language && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: LANG_COLORS[repo.language] ?? '#3ecf8e' }}
                  />
                  {repo.language}
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-mono">
                <Star className="h-3 w-3 text-amber-400/90" />
                {formatCompact(repo.stars)}
              </span>
              {repo.forks > 0 && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <GitFork className="h-3 w-3 text-zinc-500" />
                  {formatCompact(repo.forks)}
                </span>
              )}
              {repo.license && repo.license !== 'NOASSERTION' && (
                <span className="inline-flex items-center gap-1">
                  <Scale className="h-3 w-3 text-zinc-500" />
                  {repo.license}
                </span>
              )}
            </div>
          </div>
        </div>

        {(isNewlyDiscovered || simPct !== null) && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 text-right">
            {isNewlyDiscovered && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-200">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
                LIVE GITHUB
              </span>
            )}
            {simPct !== null && (
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${badgeClass}`}
              >
                {simPct}% match
              </span>
            )}
          </div>
        )}
      </div>

      {/* Similarity progress bar */}
      {simPct !== null && (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
          <div
            className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barClass}`}
            style={{ width: `${simPct}%` }}
          />
        </div>
      )}

      {/* Why it matched strip */}
      {signals && (
        signals.isSemanticBridge ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-violet-500/25 bg-violet-500/10 px-2.5 py-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/20 px-1.5 py-0.5 font-medium text-violet-200">
              <Sparkles className="h-3 w-3 shrink-0 text-cyan-300" />
              Conceptual Vector Match
            </span>
            {hasHybridFts && (
              <span
                title="Vector + FTS"
                className="inline-flex items-center gap-1 rounded border border-teal-500/35 bg-teal-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-teal-200"
              >
                Hybrid RRF <span className="text-teal-300/75">(Vector + FTS)</span>
              </span>
            )}
            <span className="text-zinc-300">
              Semantic alignment without exact keyword overlap
            </span>
          </div>
        ) : (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-2.5 py-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
              <Sparkles className="h-3 w-3 shrink-0 text-emerald-400" />
              Why it matched:
            </span>
            {hasHybridFts && (
              <span
                title="Vector + FTS"
                className="inline-flex items-center gap-1 rounded border border-teal-500/35 bg-teal-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-teal-200"
              >
                Hybrid RRF <span className="text-teal-300/75">(Vector + FTS)</span>
              </span>
            )}
            {signals.matchedTopics.slice(0, 3).map((topic) => (
              <span
                key={`signal-topic-${topic}`}
                className="rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200"
              >
                #{topic}
              </span>
            ))}
            {signals.matchedKeywords.slice(0, 4).map((kw) => (
              <span
                key={`signal-kw-${kw}`}
                className="rounded border border-zinc-700/80 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200"
              >
                {kw}
              </span>
            ))}
            {signals.sharedLanguage && (
              <span className="rounded border border-cyan-500/35 bg-cyan-500/15 px-1.5 py-0.5 font-medium text-cyan-200">
                Same stack
              </span>
            )}
            {signals.matchedTopics.length === 0 &&
              signals.matchedKeywords.length === 0 &&
              !signals.sharedLanguage && (
                <span className="text-zinc-400">{signals.summary}</span>
              )}
          </div>
        )
      )}

      {/* Description */}
      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-zinc-300">
        {repo.description ? (
          <HighlightedText text={repo.description} keywords={highlightKeywords} />
        ) : (
          'No description provided on GitHub.'
        )}
      </p>

      {/* Topics */}
      {repo.topics && repo.topics.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {repo.topics.slice(0, 6).map((topic) => {
            const isMatchedTopic = matchedTopicSet.has(topic.toLowerCase())
            return (
              <button
                key={topic}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onTopicClick(topic)
                }}
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                  isMatchedTopic
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:border-emerald-400/60'
                    : 'border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-emerald-500/40 hover:text-emerald-300'
                }`}
              >
                #{topic}
              </button>
            )
          })}
        </div>
      )}

      {/* Expandable README / Architecture Excerpt Drawer */}
      {hasReadme && (
        <div className="mt-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setShowReadme((prev) => !prev)
            }}
            aria-expanded={showReadme}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
          >
            <FileText className="h-3 w-3 text-emerald-400" />
            README
            {showReadme ? (
              <ChevronUp className="h-3 w-3 text-zinc-400" />
            ) : (
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            )}
          </button>

          {showReadme && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-fade-slide-up mt-2 rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-3 text-xs leading-relaxed text-zinc-300"
            >
              <p className="whitespace-pre-line">
                <HighlightedText
                  text={repo.readme_excerpt}
                  keywords={highlightKeywords}
                />
              </p>
              {(repo.homepage_url || repo.open_issues > 0) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-zinc-800/80 pt-2 text-[11px] text-zinc-400">
                  {repo.homepage_url && (
                    <a
                      href={repo.homepage_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-300 transition-colors hover:text-emerald-200"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Homepage
                    </a>
                  )}
                  {repo.open_issues > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono text-zinc-400">
                      <CircleDot className="h-3 w-3 text-amber-400/80" />
                      {formatCompact(repo.open_issues)} open issues
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Action footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 pt-3">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onFindSimilar(repo)
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:border-emerald-400/50 hover:bg-emerald-500/20"
        >
          <Radar className="h-3.5 w-3.5" />
          Find similar repos
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {onToggleCompare && (
            <button
              type="button"
              disabled={Boolean(compareDisabled && !isCompared)}
              onClick={(e) => {
                e.stopPropagation()
                onToggleCompare(repo)
              }}
              title={
                compareDisabled && !isCompared
                  ? 'Compare tray has 2 repos selected (click to swap or clear)'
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
              {isCompared ? 'Compared' : 'Compare'}
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleUpvote(repo)
            }}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs transition-colors ${
              isUpvoted
                ? 'border-orange-500/50 bg-orange-500/15 text-orange-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
            }`}
            title="Upvote repository"
          >
            <Flame className="h-3.5 w-3.5" />
            {repo.upvotes_count}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleSave(repo)
            }}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              isSaved
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
            }`}
            title={isSaved ? 'Remove from saved' : 'Save repository'}
          >
            {isSaved ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" />
                Saved
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" />
                Save
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  )
}
