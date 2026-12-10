import { GitCompareArrows, X } from 'lucide-react'
import type { Repository } from '../types'

interface CompareTrayProps {
  selectedRepos: Repository[]
  onRemove: (repoId: string) => void
  onClear: () => void
  onOpenCompare: () => void
}

function SelectedRepoChip({
  repo,
  onRemove,
}: {
  repo: Repository
  onRemove: (repoId: string) => void
}) {
  return (
    <div className="flex max-w-[140px] items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 py-1 pl-1.5 pr-1 sm:max-w-[175px]">
      <img
        src={repo.avatar_url || `https://github.com/${repo.owner}.png?size=48`}
        alt={repo.owner}
        className="h-5 w-5 shrink-0 rounded-md border border-zinc-800 bg-zinc-950 object-cover"
      />
      <span className="truncate font-mono text-xs font-medium text-zinc-100">
        {repo.name}
      </span>
      <button
        type="button"
        onClick={() => onRemove(repo.id)}
        aria-label={`Remove ${repo.full_name} from compare tray`}
        className="shrink-0 rounded-md p-0.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

export function CompareTray({
  selectedRepos,
  onRemove,
  onClear,
  onOpenCompare,
}: CompareTrayProps) {
  if (selectedRepos.length === 0) return null

  const repoA = selectedRepos[0]
  const repoB = selectedRepos[1]

  return (
    <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-500/35 bg-zinc-950/95 px-3.5 py-2.5 shadow-[0_12px_40px_-10px_rgba(16,185,129,0.4)] backdrop-blur-md sm:flex-nowrap">
        {/* Selected Repository Slots */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
          <SelectedRepoChip repo={repoA} onRemove={onRemove} />

          <span className="shrink-0 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            vs
          </span>

          {repoB ? (
            <SelectedRepoChip repo={repoB} onRemove={onRemove} />
          ) : (
            <div className="flex items-center rounded-xl border border-dashed border-zinc-700/90 bg-zinc-900/40 px-2.5 py-1 text-xs text-zinc-400">
              <span className="truncate">Pick 1 more repo...</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex w-full items-center justify-end gap-2 sm:w-auto sm:shrink-0">
          <button
            type="button"
            onClick={onClear}
            className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
          >
            Clear
          </button>

          <button
            type="button"
            disabled={selectedRepos.length < 2}
            onClick={onOpenCompare}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            <span>Compare Vectors</span>
          </button>
        </div>
      </div>
    </div>
  )
}
