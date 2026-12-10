import { Activity, Clock, Radio, Search } from 'lucide-react'
import type { Repository, SearchLog } from '../types'

interface LivePulseSidebarProps {
  onlineCount: number
  recentSearches: SearchLog[]
  recentRepos: Repository[]
  onRunQuery: (query: string) => void
  onSelectRepo: (repo: Repository) => void
}

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  return `${diffHr}h ago`
}

export function LivePulseSidebar({
  onlineCount,
  recentSearches,
  recentRepos,
  onRunQuery,
  onSelectRepo,
}: LivePulseSidebarProps) {
  return (
    <div className="space-y-4">
      {/* Live Realtime Presence Card */}
      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/80 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Supabase Realtime
            </span>
          </div>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
            {onlineCount} {onlineCount === 1 ? 'dev' : 'devs'} live
          </span>
        </div>

        {/* Live Search Pulse */}
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            Live Semantic Queries
          </div>
          {recentSearches.length === 0 ? (
            <p className="rounded-xl border border-zinc-900 bg-zinc-900/40 px-3 py-2 text-xs text-zinc-500">
              Searches appear here in real time as devs query pgvector.
            </p>
          ) : (
            <div className="space-y-1.5">
              {recentSearches.slice(0, 5).map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => onRunQuery(log.query)}
                  className="group w-full rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-3 py-2 text-left transition-colors hover:border-emerald-500/40 hover:bg-zinc-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 truncate text-xs font-medium text-zinc-200 group-hover:text-emerald-300">
                      <Search className="h-3 w-3 shrink-0 text-zinc-500" />
                      <span className="truncate">{log.query}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                      {timeAgo(log.created_at)}
                    </span>
                  </div>
                  {log.top_match_name && (
                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-zinc-400">
                      <span className="truncate">&rarr; {log.top_match_name}</span>
                      {typeof log.top_similarity === 'number' && (
                        <span className="text-emerald-400">
                          {Math.round(log.top_similarity * 100)}%
                        </span>
                      )}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Recently Indexed Repos */}
        <div className="mt-4 border-t border-zinc-800/80 pt-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <Radio className="h-3.5 w-3.5 text-cyan-400" />
            Recently Indexed
          </div>
          <div className="space-y-1.5">
            {recentRepos.slice(0, 5).map((repo) => (
              <button
                key={repo.id}
                type="button"
                onClick={() => onSelectRepo(repo)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-zinc-900"
              >
                <span className="truncate font-mono text-xs text-zinc-300 hover:text-emerald-300">
                  {repo.full_name}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-zinc-500">
                  <Clock className="h-2.5 w-2.5" />
                  {repo.language || 'Repo'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
