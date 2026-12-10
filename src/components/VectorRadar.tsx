import { useMemo, useState } from 'react'
import { Compass, Sparkles } from 'lucide-react'
import type { Repository } from '../types'

interface VectorRadarProps {
  repos: Repository[]
  centerLabel: string
  isSearching: boolean
  selectedRepoId: string | null
  onSelectRepo: (repo: Repository) => void
}

function hashAngle(str: string, index: number, total: number): number {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 360
  }
  const baseStep = (360 / Math.max(total, 1)) * index
  const jitter = ((h % 24) - 12)
  return ((baseStep + jitter - 90) * Math.PI) / 180
}

export function VectorRadar({
  repos,
  centerLabel,
  isSearching,
  selectedRepoId,
  onSelectRepo,
}: VectorRadarProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const plottedNodes = useMemo(() => {
    const visible = repos.slice(0, 14)
    const sims = visible.map((r) => r.similarity ?? 0.5)
    const maxSim = Math.max(...sims, 0.85)
    const minSim = Math.min(...sims, 0.35)
    const range = Math.max(maxSim - minSim, 0.15)

    return visible.map((repo, idx) => {
      const sim = repo.similarity ?? 0.5
      // Closer to center = higher similarity
      const normalized = (maxSim - sim) / range
      const radius = 38 + normalized * 124
      const angle = hashAngle(repo.full_name, idx, visible.length)
      const x = 200 + Math.cos(angle) * radius
      const y = 200 + Math.sin(angle) * radius
      const pct = Math.round(sim * 100)

      return {
        repo,
        x,
        y,
        pct,
        sim,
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
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Vector Proximity Radar
          </span>
        </div>
        <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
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
              />
            )
          })}

          {/* Repository nodes */}
          {plottedNodes.map((node) => {
            const isHighlighted =
              node.repo.id === hoveredId || node.repo.id === selectedRepoId
            const color =
              node.pct >= 72 ? '#3ecf8e' : node.pct >= 55 ? '#22d3ee' : '#fbbf24'
            return (
              <g
                key={node.repo.id}
                className="cursor-pointer transition-transform"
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
                  />
                )}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isHighlighted ? 7.5 : 5.5}
                  fill={color}
                  stroke="#070b0a"
                  strokeWidth="2"
                />
                <text
                  x={node.x}
                  y={node.y - 10}
                  textAnchor="middle"
                  fill={isHighlighted ? '#f4f4f5' : '#a1a1aa'}
                  fontSize={isHighlighted ? '10.5' : '9'}
                  fontWeight={isHighlighted ? '600' : '500'}
                  fontFamily="JetBrains Mono"
                >
                  {node.repo.name.slice(0, 14)}
                </text>
              </g>
            )
          })}

          {/* Center query vector node */}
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
              <span className="inline-block rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300">
                {activeNode.pct}% match
              </span>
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
