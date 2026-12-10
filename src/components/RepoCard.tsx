import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Flame,
  GitFork,
  Radar,
  Scale,
  Star,
} from 'lucide-react'
import type { Repository } from '../types'

interface RepoCardProps {
  repo: Repository
  isSelected: boolean
  isSaved: boolean
  isUpvoted: boolean
  onSelect: () => void
  onFindSimilar: (repo: Repository) => void
  onToggleSave: (repo: Repository) => void
  onToggleUpvote: (repo: Repository) => void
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

export function RepoCard({
  repo,
  isSelected,
  isSaved,
  isUpvoted,
  onSelect,
  onFindSimilar,
  onToggleSave,
  onToggleUpvote,
  onTopicClick,
}: RepoCardProps) {
  const hasSim = typeof repo.similarity === 'number'
  const simPct = hasSim ? Math.max(1, Math.min(99, Math.round((repo.similarity ?? 0) * 100))) : null

  const badgeClass =
    simPct !== null
      ? simPct >= 72
        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
        : simPct >= 55
          ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
          : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
      : ''

  const barClass =
    simPct !== null
      ? simPct >= 72
        ? 'from-emerald-500 to-teal-300'
        : simPct >= 55
          ? 'from-cyan-500 to-sky-300'
          : 'from-amber-500 to-yellow-300'
      : ''

  return (
    <article
      onClick={onSelect}
      className={`group relative cursor-pointer rounded-2xl border p-4 transition-all duration-200 ${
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

        {simPct !== null && (
          <div className="shrink-0 text-right">
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${badgeClass}`}
            >
              {simPct}% match
            </span>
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

      {/* Description */}
      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-zinc-300">
        {repo.description || 'No description provided on GitHub.'}
      </p>

      {/* Topics */}
      {repo.topics && repo.topics.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {repo.topics.slice(0, 6).map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onTopicClick(topic)
              }}
              className="rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 font-mono text-[11px] text-zinc-400 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
            >
              #{topic}
            </button>
          ))}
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

        <div className="flex items-center gap-1.5">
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
