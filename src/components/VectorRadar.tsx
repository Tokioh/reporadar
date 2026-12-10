import { useMemo, useState } from 'react'
import { Compass, Sparkles } from 'lucide-react'
import type { Repository } from '../types'

export interface VectorRadarProps {
  repos: Repository[]
  centerLabel: string
  isSearching: boolean
  selectedRepoId: string | null
  comparedRepoIds?: string[]
  onSelectRepo: (repo: Repository) => void
}

const NODE_TRANSITION_STYLE = {
  transition: 'all 500ms cubic-bezier(0.22, 1, 0.36, 1)',
} as const

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}

function hashAngle(str: string, index: number, total: number): number {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 360
  }
  const baseStep = (360 / Math.max(total, 1)) * index
  const jitter = (h % 24) - 12
  return ((baseStep + jitter - 90) * Math.PI) / 180
}

export function VectorRadar({
  repos,
  centerLabel,
  isSearching,
  selectedRepoId,
  comparedRepoIds,
  onSelectRepo,
}: VectorRadarProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const comparedSet = useMemo(
    () => new Set(comparedRepoIds ?? []),
    [comparedRepoIds],
  )

  const plottedNodes = useMemo(() => {
    const visible = repos.slice(0, 14)
    const rankedSims = visible
      .filter(
        (r): r is Repository & { similarity: number } =>
          typeof r.similarity === 'number',
      )
      .map((r) => r.similarity)

    const maxSim = rankedSims.length > 0 ? Math.max(...rankedSims, 0.85) : 0.85
    const minSim = rankedSims.length > 0 ? Math.min(...rankedSims, 0.35) : 0.35
    const range = Math.max(maxSim - minSim, 0.15)

    return visible.map((repo, idx) => {
      const hasSimilarity = typeof repo.similarity === 'number'
      const pct = hasSimilarity
        ? Math.max(1, Math.min(99, Math.round(repo.similarity! * 100)))
        : null
      // Closer to center = higher similarity; unranked catalog sits across concentric rings
      const radius = hasSimilarity
        ? 38 + ((maxSim - repo.similarity!) / range) * 124
        : 58 + (idx % 3) * 38
      const angle = hashAngle(repo.full_name, idx, visible.length)
      const x = 200 + Math.cos(angle) * radius
      const y = 200 + Math.sin(angle) * radius

      return {
        repo,
        x,
        y,
        pct,
      }
    })
  }, [repos])

  const activeNode =
    plottedNodes.find((n) => n.repo.id === hoveredId) ??
    plottedNodes.find((n) => n.repo.id === selectedRepoId) ??
    plottedNodes[0] ??
    null

  return (
    <div className="relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-zinc-950/80 p-4 backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Compass className="h-4 w-4 shrink-0 text-emerald-400" />
          <span className="truncate text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Vector Proximity Radar
          </span>
        </div>
        <span className="shrink-0 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
          384d cosine
        </span>
      </div>

      <div className="relative mx-auto aspect-square w-full max-w-[360px]">
        <svg viewBox="0 0 400 400" className="h-full w-full select-none">
          <defs>
            <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3ecf8e" stopOpacity="0.24" />
              <stop offset="60%" stopColor="#3ecf8e" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#3ecf8e" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="sweepGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3ecf8e" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#3ecf8e" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Ambient glow */}
          <circle cx="200" cy="200" r="174" fill="url(#radarGlow)" />

          {/* Concentric similarity rings */}
          {[46, 88, 130, 172].map((r, i) => (
            <g key={r}>
              <circle
                cx="200"
                cy="200"
                r={r}
                fill="none"
                stroke="#3ecf8e"
                strokeOpacity={i === 0 ? 0.3 : 0.14}
                strokeDasharray={i % 2 === 1 ? '4 4' : undefined}
                strokeWidth="1"
              />
            </g>
          ))}

          {/* Crosshair axes */}
          <line x1="200" y1="24" x2="200" y2="376" stroke="#3ecf8e" strokeOpacity="0.09" />
          <line x1="24" y1="200" x2="376" y2="200" stroke="#3ecf8e" strokeOpacity="0.09" />

          {/* Ring labels */}
          <text x="204" y="152" fill="#6ee7b7" fillOpacity="0.55" fontSize="9" fontFamily="JetBrains Mono">
            Closest
          </text>
          <text x="204" y="68" fill="#6ee7b7" fillOpacity="0.4" fontSize="9" fontFamily="JetBrains Mono">
            Broader
          </text>

          {/* Animated radar sweep */}
          <g className="animate-radar-sweep">
            <path
              d="M200,200 L200,28 A172,172 0 0,1 322,78 Z"
              fill="url(#sweepGrad)"
              opacity={isSearching ? 0.9 : 0.45}
            />
            <line x1="200" y1="200" x2="200" y2="28" stroke="#3ecf8e" strokeOpacity="0.55" strokeWidth="1.2" />
          </g>

          {/* Vector rays from query center to each match */}
          {plottedNodes.map((node) => {
            const isHighlighted =
              node.repo.id === hoveredId || node.repo.id === selectedRepoId
            return (
              <line
                key={`ray-${node.repo.id}`}
                x1="200"
                y1="200"
                x2={node.x}
                y2={node.y}
                stroke={isHighlighted ? '#5eead4' : '#3ecf8e'}
                strokeOpacity={isHighlighted ? 0.75 : 0.18}
                strokeWidth={isHighlighted ? 1.8 : 1}
                style={NODE_TRANSITION_STYLE}
              />
            )
          })}

          {/* Repository nodes */}
          {plottedNodes.map((node) => {
            const isHighlighted =
              node.repo.id === hoveredId || node.repo.id === selectedRepoId
            const isCompared = comparedSet.has(node.repo.id)
            const color =
              node.pct === null
                ? '#3ecf8e'
                : node.pct >= 84
                  ? '#3ecf8e'
                  : node.pct >= 78
                    ? '#22d3ee'
                    : '#fbbf24'

            return (
              <g
                key={node.repo.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(node.repo.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectRepo(node.repo)}
              >
                {isHighlighted && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r="14"
                    fill={color}
                    fillOpacity="0.18"
                    style={NODE_TRANSITION_STYLE}
                  />
                )}
                {isCompared && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r="11"
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="1.5"
                    strokeDasharray="3 2"
                    style={NODE_TRANSITION_STYLE}
                  />
                )}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isHighlighted ? 7.5 : 5.5}
                  fill={color}
                  stroke="#070b0a"
                  strokeWidth="2"
                  style={NODE_TRANSITION_STYLE}
                />
                <text
                  x={node.x}
                  y={node.y - 10}
                  textAnchor="middle"
                  fill={isHighlighted ? '#f4f4f5' : '#a1a1aa'}
                  fontSize={isHighlighted ? '10.5' : '9'}
                  fontWeight={isHighlighted ? '600' : '500'}
                  fontFamily="JetBrains Mono"
                  style={NODE_TRANSITION_STYLE}
                >
                  {node.repo.name.slice(0, 14)}
                </text>
              </g>
            )
          })}

          {/* Center query vector node */}
          {isSearching && (
            <circle
              cx="200"
              cy="200"
              r="22"
              fill="none"
              stroke="#3ecf8e"
              strokeOpacity="0.7"
              strokeWidth="1.5"
              className="animate-pulse-ring"
            />
          )}
          <circle cx="200" cy="200" r="14" fill="#3ecf8e" fillOpacity="0.2" />
          <circle cx="200" cy="200" r="6" fill="#3ecf8e" stroke="#ecfdf5" strokeWidth="2" />
        </svg>
      </div>

      {/* Active Node Inspector Footer */}
      <div className="mt-2 rounded-xl border border-zinc-800/90 bg-zinc-900/70 px-3 py-2.5">
        {activeNode ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <p className="truncate font-mono text-xs font-semibold text-zinc-100">
                  {activeNode.repo.full_name}
                </p>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                Center: <span className="text-zinc-300">{centerLabel}</span>
              </p>
            </div>
            <div className="shrink-0 text-right">
              {activeNode.pct !== null ? (
                <span className="inline-block rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300">
                  {activeNode.pct}% match
                </span>
              ) : (
                <span className="inline-block rounded-md border border-zinc-700/80 bg-zinc-800/80 px-2 py-0.5 font-mono text-xs font-medium text-zinc-200">
                  ★ {formatCompact(activeNode.repo.stars)}
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-center text-xs text-zinc-400">
            Run a semantic query to plot GitHub repositories in vector space.
          </p>
        )}
      </div>
    </div>
  )
}
