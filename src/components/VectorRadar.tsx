import { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  GitCompareArrows,
  Radar,
  Sparkles,
  Terminal,
} from 'lucide-react'
import type { Repository, SearchMode, SearchTelemetry } from '../types'

export interface VectorRadarProps {
  repos: Repository[]
  centerLabel: string
  isSearching: boolean
  selectedRepoId: string | null
  comparedRepoIds?: string[]
  telemetry?: SearchTelemetry | null
  onSelectRepo: (repo: Repository) => void
  onFocusCard?: (repo: Repository) => void
  onFindSimilar?: (repo: Repository) => void
  onToggleCompare?: (repo: Repository) => void
}

type SectorId = 'web-js' | 'ai-data' | 'systems' | 'apps-infra'

interface SectorConfig {
  id: SectorId
  label: string
  minDeg: number
  maxDeg: number
  labelX: number
  labelY: number
  textAnchor: 'start' | 'end'
}

const SECTORS: readonly SectorConfig[] = [
  {
    id: 'web-js',
    label: 'Web & JS',
    minDeg: -78,
    maxDeg: -12,
    labelX: 386,
    labelY: 20,
    textAnchor: 'end',
  },
  {
    id: 'ai-data',
    label: 'AI & Data',
    minDeg: 12,
    maxDeg: 78,
    labelX: 386,
    labelY: 388,
    textAnchor: 'end',
  },
  {
    id: 'systems',
    label: 'Systems',
    minDeg: 102,
    maxDeg: 168,
    labelX: 14,
    labelY: 388,
    textAnchor: 'start',
  },
  {
    id: 'apps-infra',
    label: 'Apps & Infra',
    minDeg: 192,
    maxDeg: 258,
    labelX: 14,
    labelY: 20,
    textAnchor: 'start',
  },
] as const

const SECTOR_BY_ID: Record<SectorId, SectorConfig> = {
  'web-js': SECTORS[0],
  'ai-data': SECTORS[1],
  systems: SECTORS[2],
  'apps-infra': SECTORS[3],
}

const WEB_JS_LANGS = new Set([
  'typescript',
  'javascript',
  'html',
  'css',
  'vue',
  'svelte',
  'astro',
  'scss',
  'mdx',
])

const AI_DATA_LANGS = new Set(['python', 'jupyter notebook', 'jupyter'])

const SYSTEMS_LANGS = new Set(['rust', 'go', 'c', 'c++', 'zig'])

const AI_DATA_TOKENS = new Set([
  'ai',
  'llm',
  'llms',
  'ml',
  'rag',
  'data',
  'analytics',
  'vector',
  'vectors',
  'pgvector',
])

const SQL_FORMULAS: Record<SearchMode, string> = {
  hybrid: 'RRF(1 - (emb <=> q), ts_rank_cd(fts, q))',
  semantic: '1 - (emb <=> q)  [HNSW cosine]',
  keyword: 'ts_rank_cd(fts, websearch_to_tsquery)',
}

const NODE_TRANSITION_STYLE = {
  transition: 'all 500ms cubic-bezier(0.22, 1, 0.36, 1)',
} as const

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}

function hashFraction(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

function hasAiDataTopic(topics: string[] | undefined): boolean {
  if (!topics || topics.length === 0) return false
  return topics.some((raw) => {
    const topic = raw.toLowerCase()
    if (
      topic.includes('vector') ||
      topic.includes('analytics') ||
      topic.includes('pgvector') ||
      topic.includes('llm')
    ) {
      return true
    }
    return topic.split(/[-_/\s]+/).some((part) => AI_DATA_TOKENS.has(part))
  })
}

function classifySector(repo: Repository): SectorId {
  const lang = (repo.language ?? '').trim().toLowerCase()
  if (AI_DATA_LANGS.has(lang) || hasAiDataTopic(repo.topics)) {
    return 'ai-data'
  }
  if (WEB_JS_LANGS.has(lang)) {
    return 'web-js'
  }
  if (SYSTEMS_LANGS.has(lang)) {
    return 'systems'
  }
  return 'apps-infra'
}

export function VectorRadar({
  repos,
  centerLabel,
  isSearching,
  selectedRepoId,
  comparedRepoIds,
  telemetry,
  onSelectRepo,
  onFocusCard,
  onFindSimilar,
  onToggleCompare,
}: VectorRadarProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [showInspector, setShowInspector] = useState(false)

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

    const sectorTotals: Record<SectorId, number> = {
      'web-js': 0,
      'ai-data': 0,
      systems: 0,
      'apps-infra': 0,
    }
    const assigned = visible.map((repo) => {
      const sectorId = classifySector(repo)
      const slotIdx = sectorTotals[sectorId]
      sectorTotals[sectorId] += 1
      return { repo, sectorId, slotIdx }
    })

    return assigned.map(({ repo, sectorId, slotIdx }, idx) => {
      const hasSimilarity = typeof repo.similarity === 'number'
      const pct = hasSimilarity
        ? Math.max(1, Math.min(99, Math.round(repo.similarity! * 100)))
        : null
      // Closer to center = higher similarity; unranked catalog sits across concentric rings
      const radius = hasSimilarity
        ? 38 + ((maxSim - repo.similarity!) / range) * 124
        : 58 + (idx % 3) * 38

      const sector = SECTOR_BY_ID[sectorId]
      const span = sector.maxDeg - sector.minDeg
      const countInSector = Math.max(sectorTotals[sectorId], 1)
      const step = span / countInSector
      const baseDeg = sector.minDeg + step * (slotIdx + 0.5)
      const maxJitter = countInSector === 1 ? 12 : Math.min(step * 0.45, 7)
      const jitter = (hashFraction(repo.full_name) - 0.5) * 2 * maxJitter
      const deg = Math.max(
        sector.minDeg + 2,
        Math.min(sector.maxDeg - 2, baseDeg + jitter),
      )
      const angle = (deg * Math.PI) / 180

      const x = 200 + Math.cos(angle) * radius
      const y = 200 + Math.sin(angle) * radius

      return {
        repo,
        x,
        y,
        pct,
        sectorId,
        sectorLabel: sector.label,
      }
    })
  }, [repos])

  const activeNode =
    plottedNodes.find((n) => n.repo.id === hoveredId) ??
    plottedNodes.find((n) => n.repo.id === selectedRepoId) ??
    plottedNodes[0] ??
    null

  const hasTelemetryInspector = Boolean(
    telemetry &&
      ((telemetry.queryVectorPreview && telemetry.queryVectorPreview.length > 0) ||
        typeof telemetry.latencyMs === 'number'),
  )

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
          {telemetry
            ? `${telemetry.dimensions ?? 384}d ${telemetry.searchMode}`
            : '384d cosine'}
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

          {/* Ecosystem quadrant corner labels */}
          {SECTORS.map((sector) => {
            const isActiveSector = activeNode?.sectorId === sector.id
            return (
              <text
                key={sector.id}
                x={sector.labelX}
                y={sector.labelY}
                textAnchor={sector.textAnchor}
                fill={isActiveSector ? '#6ee7b7' : '#a1a1aa'}
                fillOpacity={isActiveSector ? 0.85 : 0.45}
                fontSize="9"
                fontWeight="600"
                fontFamily="JetBrains Mono"
                letterSpacing="0.04em"
              >
                {sector.label}
              </text>
            )
          })}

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
                onClick={() => {
                  onSelectRepo(node.repo)
                  onFocusCard?.(node.repo)
                }}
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
          <div>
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
                  <span className="mx-1.5 text-zinc-600">·</span>
                  <span className="text-emerald-300/80">{activeNode.sectorLabel}</span>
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

            <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-zinc-800/80 pt-2">
              {onFindSimilar && (
                <button
                  type="button"
                  onClick={() => onFindSimilar(activeNode.repo)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 transition-colors hover:border-emerald-400/50 hover:bg-emerald-500/20"
                >
                  <Radar className="h-3 w-3" />
                  Find similar
                </button>
              )}
              {onToggleCompare && (
                <button
                  type="button"
                  onClick={() => onToggleCompare(activeNode.repo)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                    comparedSet.has(activeNode.repo.id)
                      ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-zinc-700/80 bg-zinc-900 text-zinc-300 hover:border-cyan-500/40 hover:text-cyan-200'
                  }`}
                >
                  <GitCompareArrows className="h-3 w-3" />
                  {comparedSet.has(activeNode.repo.id) ? 'Compared' : 'Compare'}
                </button>
              )}
              <a
                href={activeNode.repo.html_url}
                target="_blank"
                rel="noreferrer"
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-200"
              >
                <ExternalLink className="h-3 w-3" />
                GitHub
              </a>
            </div>
          </div>
        ) : (
          <p className="text-center text-xs text-zinc-400">
            Run a semantic query to plot GitHub repositories in vector space.
          </p>
        )}
      </div>

      {/* Collapsible 384d Vector & SQL Inspector */}
      {hasTelemetryInspector && telemetry && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setShowInspector((prev) => !prev)}
            aria-expanded={showInspector}
            className="flex w-full items-center justify-between rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-1.5 font-mono text-[11px] text-zinc-300 transition-colors hover:border-emerald-500/35 hover:text-emerald-200"
          >
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3 w-3 text-emerald-400" />
              Inspect 384d Vector
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] text-zinc-400">
              <span>{Math.round(telemetry.latencyMs)}ms</span>
              {showInspector ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </span>
          </button>

          {showInspector && (
            <div className="animate-fade-slide-up mt-1.5 space-y-2 rounded-xl border border-emerald-500/20 bg-[#070b0a]/90 p-2.5 font-mono text-[10.5px]">
              {telemetry.queryVectorPreview && telemetry.queryVectorPreview.length > 0 && (
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Query Vector
                  </div>
                  <div className="mt-0.5 break-all rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-2 py-1 text-emerald-300/90">
                    [{telemetry.queryVectorPreview.map((v) => Number(v.toFixed(4))).join(', ')}, ...] ({telemetry.dimensions ?? 384}d)
                  </div>
                </div>
              )}

              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Postgres Formula ({telemetry.searchMode})
                </div>
                <div className="mt-0.5 break-all rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-2 py-1 text-cyan-200">
                  {SQL_FORMULAS[telemetry.searchMode]}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {typeof telemetry.embedLatencyMs === 'number' && (
                  <span className="rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-zinc-300">
                    Edge Embed: {Math.round(telemetry.embedLatencyMs)}ms
                  </span>
                )}
                {typeof telemetry.dbLatencyMs === 'number' && (
                  <span className="rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-zinc-300">
                    Postgres: {Math.round(telemetry.dbLatencyMs)}ms
                  </span>
                )}
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                  Total: {Math.round(telemetry.latencyMs)}ms
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
