import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  GitCompareArrows,
  Maximize2,
  Radar,
  Sparkles,
  Star,
  Terminal,
  X,
} from 'lucide-react'
import type { Repository, SearchMode, SearchTelemetry } from '../types'

export interface VectorRadarProps {
  repos: Repository[]
  centerLabel: string
  isSearching: boolean
  selectedRepoId: string | null
  comparedRepoIds?: string[]
  newlyDiscoveredNames?: string[]
  telemetry?: SearchTelemetry | null
  onSelectRepo: (repo: Repository) => void
  onFocusCard?: (repo: Repository) => void
  onFindSimilar?: (repo: Repository) => void
  onToggleCompare?: (repo: Repository) => void
}

type SectorId = 'web-js' | 'ai-data' | 'systems' | 'apps-infra'
type ChartMode = 'radar' | 'bars'

interface SectorConfig {
  id: SectorId
  label: string
  color: string
  minDeg: number
  maxDeg: number
  labelX: number
  labelY: number
  textAnchor: 'start' | 'end'
}

const SECTORS: readonly SectorConfig[] = [
  {
    id: 'web-js',
    label: 'WEB & JS',
    color: '#3ecf8e',
    minDeg: -76,
    maxDeg: -14,
    labelX: 386,
    labelY: 18,
    textAnchor: 'end',
  },
  {
    id: 'ai-data',
    label: 'AI & DATA',
    color: '#22d3ee',
    minDeg: 14,
    maxDeg: 76,
    labelX: 386,
    labelY: 390,
    textAnchor: 'end',
  },
  {
    id: 'systems',
    label: 'SYSTEMS',
    color: '#a78bfa',
    minDeg: 104,
    maxDeg: 166,
    labelX: 14,
    labelY: 390,
    textAnchor: 'start',
  },
  {
    id: 'apps-infra',
    label: 'APPS & INFRA',
    color: '#fbbf24',
    minDeg: 194,
    maxDeg: 256,
    labelX: 14,
    labelY: 18,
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
  transition: 'all 480ms cubic-bezier(0.22, 1, 0.36, 1)',
} as const

const DEGREE_TICKS = Array.from({ length: 24 }, (_, i) => i * 15)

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
  if (AI_DATA_LANGS.has(lang) || hasAiDataTopic(repo.topics)) return 'ai-data'
  if (WEB_JS_LANGS.has(lang)) return 'web-js'
  if (SYSTEMS_LANGS.has(lang)) return 'systems'
  return 'apps-infra'
}

function nodeRadiusFromStars(stars: number, isTop: boolean, isHighlighted: boolean): number {
  const starBonus = Math.min(2.6, Math.log10(Math.max(stars, 10)) * 0.52)
  const base = 4.6 + starBonus
  if (isHighlighted) return base + 2.2
  if (isTop) return base + 1.0
  return base
}

export function VectorRadar({
  repos,
  centerLabel,
  isSearching,
  selectedRepoId,
  comparedRepoIds,
  newlyDiscoveredNames,
  telemetry,
  onSelectRepo,
  onFocusCard,
  onFindSimilar,
  onToggleCompare,
}: VectorRadarProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [activeSector, setActiveSector] = useState<SectorId | null>(null)
  const [showInspector, setShowInspector] = useState(false)
  const [chartMode, setChartMode] = useState<ChartMode>('radar')
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (!expanded) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expanded])

  const comparedSet = useMemo(() => new Set(comparedRepoIds ?? []), [comparedRepoIds])
  const newNamesSet = useMemo(
    () => new Set((newlyDiscoveredNames ?? []).map((n) => n.toLowerCase())),
    [newlyDiscoveredNames]
  )

  const { plottedNodes, ringLabels, clusterLinks, sectorCounts } = useMemo(() => {
    const visible = repos.slice(0, expanded ? 18 : 12)
    const rankedSims = visible
      .filter((r): r is Repository & { similarity: number } => typeof r.similarity === 'number')
      .map((r) => r.similarity)

    const hasRanked = rankedSims.length > 0
    const maxSim = hasRanked ? Math.max(...rankedSims) : 0.92
    const minSim = hasRanked ? Math.min(...rankedSims) : 0.72
    const topBand = Math.min(0.99, Math.max(maxSim + 0.01, 0.88))
    const bottomBand = Math.max(0.5, Math.min(minSim - 0.02, topBand - 0.12))
    const range = Math.max(topBand - bottomBand, 0.08)

    const rings = [44, 86, 128, 170].map((r, i) => {
      const frac = i / 3
      const simVal = Math.round((topBand - frac * range) * 100)
      return { r, label: hasRanked ? `${simVal}%` : i === 0 ? 'Core' : i === 3 ? 'Outer' : '' }
    })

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

    const nowMs = Date.now()
    const nodes = assigned.map(({ repo, sectorId, slotIdx }, idx) => {
      const hasSimilarity = typeof repo.similarity === 'number'
      const pct = hasSimilarity
        ? Math.max(1, Math.min(99, Math.round(repo.similarity! * 100)))
        : null

      const radius = hasSimilarity
        ? 40 + ((topBand - repo.similarity!) / range) * 126
        : 56 + (idx % 3) * 38

      const sector = SECTOR_BY_ID[sectorId]
      const span = sector.maxDeg - sector.minDeg
      const countInSector = Math.max(sectorTotals[sectorId], 1)
      const step = span / countInSector
      const baseDeg = sector.minDeg + step * (slotIdx + 0.5)
      const maxJitter = countInSector === 1 ? 10 : Math.min(step * 0.35, 5)
      const jitter = (hashFraction(repo.full_name) - 0.5) * 2 * maxJitter
      const deg = Math.max(
        sector.minDeg + 3,
        Math.min(sector.maxDeg - 3, baseDeg + jitter)
      )
      const angle = (deg * Math.PI) / 180

      const x = 200 + Math.cos(angle) * radius
      const y = 200 + Math.sin(angle) * radius
      const labelAbove = y < 200
      const labelY = labelAbove ? y - 11 : y + 16
      const createdRecently =
        repo.created_at ? nowMs - new Date(repo.created_at).getTime() < 180_000 : false
      const isNew = newNamesSet.has(repo.full_name.toLowerCase()) || createdRecently

      return {
        repo,
        rank: idx + 1,
        x,
        y,
        midX: (200 + x) / 2,
        midY: (200 + y) / 2,
        labelY,
        pct,
        isNew,
        sectorId,
        sectorLabel: sector.label,
        sectorColor: sector.color,
      }
    })

    const links: Array<{
      id: string
      x1: number
      y1: number
      x2: number
      y2: number
      color: string
      sectorId: SectorId
    }> = []
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].sectorId !== nodes[j].sectorId) continue
        const dist = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y)
        if (dist < 115) {
          links.push({
            id: `${nodes[i].repo.id}-${nodes[j].repo.id}`,
            x1: nodes[i].x,
            y1: nodes[i].y,
            x2: nodes[j].x,
            y2: nodes[j].y,
            color: nodes[i].sectorColor,
            sectorId: nodes[i].sectorId,
          })
        }
      }
    }

    return {
      plottedNodes: nodes,
      ringLabels: rings,
      clusterLinks: links,
      sectorCounts: sectorTotals,
    }
  }, [repos, expanded, newNamesSet])

  const hoveredNode = plottedNodes.find((n) => n.repo.id === hoveredId) ?? null
  const activeNode =
    hoveredNode ??
    plottedNodes.find((n) => n.repo.id === selectedRepoId) ??
    plottedNodes[0] ??
    null

  const hasTelemetryInspector = Boolean(
    telemetry &&
      ((telemetry.queryVectorPreview && telemetry.queryVectorPreview.length > 0) ||
        typeof telemetry.latencyMs === 'number')
  )

  const toggleSector = (sectorId: SectorId) => {
    setActiveSector((prev) => (prev === sectorId ? null : sectorId))
  }

  function renderRadarSvg(isLarge: boolean) {
    const idPrefix = isLarge ? 'lg-' : 'sm-'
    return (
      <div
        className={`relative mx-auto aspect-square w-full ${
          isLarge ? 'max-w-[560px]' : 'max-w-[380px]'
        }`}
      >
        {/* Floating HUD Tooltip on Hover */}
        {hoveredNode && (
          <div className="pointer-events-none absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-emerald-500/45 bg-zinc-950/95 px-2.5 py-1.5 shadow-xl backdrop-blur-md">
            <img
              src={
                hoveredNode.repo.avatar_url ||
                `https://github.com/${hoveredNode.repo.owner}.png?size=48`
              }
              alt={hoveredNode.repo.owner}
              className="h-6 w-6 rounded-lg border border-zinc-800 object-cover"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="max-w-[140px] truncate font-mono text-[11px] font-bold text-zinc-100">
                  {hoveredNode.repo.full_name}
                </span>
                {hoveredNode.isNew && (
                  <span className="rounded bg-cyan-500/20 px-1 py-0.2 font-mono text-[9px] font-bold text-cyan-300">
                    NEW
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px] text-zinc-400">
                <span>{hoveredNode.repo.language || 'Repo'}</span>
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <Star className="h-2.5 w-2.5" />
                  {formatCompact(hoveredNode.repo.stars)}
                </span>
                {hoveredNode.pct !== null && (
                  <span className="font-bold text-emerald-300">{hoveredNode.pct}%</span>
                )}
              </div>
            </div>
          </div>
        )}

        <svg viewBox="0 0 400 400" className="h-full w-full select-none">
          <defs>
            <radialGradient id={`${idPrefix}radarCoreGlow`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3ecf8e" stopOpacity="0.26" />
              <stop offset="45%" stopColor="#14b8a6" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#3ecf8e" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${idPrefix}radarSweepGrad`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3ecf8e" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#3ecf8e" stopOpacity="0" />
            </linearGradient>
            <filter id={`${idPrefix}nodeGlow`} x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Ambient glow */}
          <circle cx="200" cy="200" r="174" fill={`url(#${idPrefix}radarCoreGlow)`} />

          {/* Precision outer degree ticks */}
          {DEGREE_TICKS.map((deg) => {
            const rad = (deg * Math.PI) / 180
            const isMajor = deg % 90 === 0
            const r1 = isMajor ? 164 : 167
            const r2 = 173
            return (
              <line
                key={deg}
                x1={200 + Math.cos(rad) * r1}
                y1={200 + Math.sin(rad) * r1}
                x2={200 + Math.cos(rad) * r2}
                y2={200 + Math.sin(rad) * r2}
                stroke="#3ecf8e"
                strokeOpacity={isMajor ? 0.42 : 0.16}
                strokeWidth={isMajor ? 1.3 : 0.8}
              />
            )
          })}

          {/* Concentric similarity rings with live % labels */}
          {ringLabels.map((ring, i) => (
            <g key={ring.r}>
              <circle
                cx="200"
                cy="200"
                r={ring.r}
                fill="none"
                stroke="#3ecf8e"
                strokeOpacity={i === 0 ? 0.34 : 0.15}
                strokeDasharray={i % 2 === 1 ? '3 4' : undefined}
                strokeWidth={i === 0 ? 1.2 : 1}
              />
              {ring.label && (
                <text
                  x="204"
                  y={200 - ring.r + 11}
                  fill="#6ee7b7"
                  fillOpacity={i === 0 ? 0.72 : 0.45}
                  fontSize="8.5"
                  fontFamily="JetBrains Mono"
                >
                  {ring.label}
                </text>
              )}
            </g>
          ))}

          {/* Crosshair axes */}
          <line x1="26" y1="200" x2="374" y2="200" stroke="#3ecf8e" strokeOpacity="0.1" />
          <line x1="200" y1="26" x2="200" y2="374" stroke="#3ecf8e" strokeOpacity="0.1" />

          {/* Clickable quadrant sector corner labels */}
          {SECTORS.map((sector) => {
            const isSelectedSector = activeSector === sector.id
            const isActiveSector = isSelectedSector || (!activeSector && activeNode?.sectorId === sector.id)
            const count = sectorCounts[sector.id]
            return (
              <text
                key={sector.id}
                x={sector.labelX}
                y={sector.labelY}
                textAnchor={sector.textAnchor}
                fill={isActiveSector ? sector.color : '#a1a1aa'}
                fillOpacity={isSelectedSector ? 1 : isActiveSector ? 0.9 : 0.48}
                fontSize="8.5"
                fontWeight="700"
                fontFamily="JetBrains Mono"
                letterSpacing="0.06em"
                className="cursor-pointer"
                onClick={() => toggleSector(sector.id)}
              >
                {sector.label} ({count})
              </text>
            )
          })}

          {/* Animated radar sweep */}
          <g className="animate-radar-sweep">
            <path
              d="M200,200 L200,30 A170,170 0 0,1 320,80 Z"
              fill={`url(#${idPrefix}radarSweepGrad)`}
              opacity={isSearching ? 0.95 : 0.35}
            />
            <line
              x1="200"
              y1="200"
              x2="200"
              y2="30"
              stroke="#3ecf8e"
              strokeOpacity="0.5"
              strokeWidth="1.2"
            />
          </g>

          {/* Constellation neighbor links within each sector */}
          {clusterLinks.map((link) => {
            const dimmed = activeSector !== null && activeSector !== link.sectorId
            return (
              <line
                key={link.id}
                x1={link.x1}
                y1={link.y1}
                x2={link.x2}
                y2={link.y2}
                stroke={link.color}
                strokeOpacity={dimmed ? 0.03 : 0.16}
                strokeWidth="1"
                strokeDasharray="2 3"
                style={NODE_TRANSITION_STYLE}
              />
            )
          })}

          {/* Vector rays from center query to each matched repo */}
          {plottedNodes.map((node) => {
            const isHighlighted =
              node.repo.id === hoveredId || node.repo.id === selectedRepoId
            const dimmed = activeSector !== null && activeSector !== node.sectorId
            return (
              <g key={`ray-${node.repo.id}`}>
                <line
                  x1="200"
                  y1="200"
                  x2={node.x}
                  y2={node.y}
                  stroke={isHighlighted ? node.sectorColor : '#3ecf8e'}
                  strokeOpacity={
                    dimmed ? 0.04 : isHighlighted ? 0.9 : node.rank === 1 ? 0.38 : 0.16
                  }
                  strokeWidth={isHighlighted ? 2.1 : node.rank === 1 ? 1.4 : 0.9}
                  style={NODE_TRANSITION_STYLE}
                />
                {/* Midpoint % badge directly on ray when hovered */}
                {node.repo.id === hoveredId && node.pct !== null && (
                  <g style={NODE_TRANSITION_STYLE}>
                    <rect
                      x={node.midX - 18}
                      y={node.midY - 8}
                      width="36"
                      height="15"
                      rx="5"
                      fill="#070b0a"
                      fillOpacity="0.95"
                      stroke={node.sectorColor}
                      strokeWidth="1"
                    />
                    <text
                      x={node.midX}
                      y={node.midY + 3}
                      textAnchor="middle"
                      fill={node.sectorColor}
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono"
                    >
                      {node.pct}%
                    </text>
                  </g>
                )}
              </g>
            )
          })}

          {/* Repository nodes */}
          {plottedNodes.map((node) => {
            const isHighlighted =
              node.repo.id === hoveredId || node.repo.id === selectedRepoId
            const isCompared = comparedSet.has(node.repo.id)
            const isTop = node.rank === 1 && node.pct !== null
            const dimmed = activeSector !== null && activeSector !== node.sectorId
            const color =
              node.pct === null
                ? node.sectorColor
                : node.pct >= 84
                  ? '#3ecf8e'
                  : node.pct >= 78
                    ? '#22d3ee'
                    : '#fbbf24'
            const r = nodeRadiusFromStars(node.repo.stars, isTop, isHighlighted)

            return (
              <g
                key={node.repo.id}
                className="cursor-pointer"
                opacity={dimmed ? 0.18 : 1}
                onMouseEnter={() => setHoveredId(node.repo.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => {
                  onSelectRepo(node.repo)
                  onFocusCard?.(node.repo)
                }}
              >
                {/* Live neon NEW expanding pulse for freshly discovered/indexed repos */}
                {node.isNew && !dimmed && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={r + 8}
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="1.5"
                    className="animate-pulse-ring"
                  />
                )}
                {(isHighlighted || isTop) && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={r + 7}
                    fill={color}
                    fillOpacity={isHighlighted ? 0.25 : 0.14}
                    style={NODE_TRANSITION_STYLE}
                  />
                )}
                {isCompared && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={r + 5}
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
                  r={r}
                  fill={color}
                  stroke="#070b0a"
                  strokeWidth="2"
                  filter={isHighlighted || isTop || node.isNew ? `url(#${idPrefix}nodeGlow)` : undefined}
                  style={NODE_TRANSITION_STYLE}
                />

                {/* Labels: show all in expanded mode, top 6 or highlighted/new in compact mode */}
                {(isLarge || isHighlighted || node.rank <= 6 || node.isNew) && !dimmed && (
                  <g style={NODE_TRANSITION_STYLE}>
                    {isHighlighted && (
                      <rect
                        x={node.x - 46}
                        y={node.labelY - 9}
                        width="92"
                        height="14"
                        rx="4"
                        fill="#090d0c"
                        fillOpacity="0.92"
                        stroke={color}
                        strokeOpacity="0.6"
                        strokeWidth="0.9"
                      />
                    )}
                    <text
                      x={node.x}
                      y={node.labelY}
                      textAnchor="middle"
                      fill={isHighlighted ? '#f4f4f5' : node.isNew ? '#67e8f9' : '#cbd5e1'}
                      fontSize={isHighlighted ? '9.5' : isLarge ? '9' : '8.5'}
                      fontWeight={isHighlighted || isTop || node.isNew ? '700' : '500'}
                      fontFamily="JetBrains Mono"
                    >
                      {node.repo.name.slice(0, isLarge ? 14 : 12)}
                      {(isLarge || isHighlighted) && node.pct !== null ? ` ${node.pct}%` : ''}
                    </text>
                  </g>
                )}
              </g>
            )
          })}

          {/* Center query vector node */}
          {isSearching && (
            <circle
              cx="200"
              cy="200"
              r="24"
              fill="none"
              stroke="#3ecf8e"
              strokeOpacity="0.75"
              strokeWidth="1.5"
              className="animate-pulse-ring"
            />
          )}
          <circle cx="200" cy="200" r="15" fill="#3ecf8e" fillOpacity="0.22" />
          <circle cx="200" cy="200" r="6.5" fill="#3ecf8e" stroke="#ecfdf5" strokeWidth="2" />
        </svg>

        {/* Compact Legend + Active Sector Clear */}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5 font-mono text-[10px] text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            &ge;84%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            78-83%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            &lt;78%
          </span>
          {activeSector && (
            <button
              type="button"
              onClick={() => setActiveSector(null)}
              className="rounded-md border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/25"
            >
              {SECTOR_BY_ID[activeSector].label} &times;
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="relative overflow-hidden rounded-2xl border border-emerald-500/25 bg-zinc-950/85 p-4 shadow-[0_0_40px_-20px_rgba(62,207,142,0.3)] backdrop-blur-md">
        {/* Header with Radar / Scores Toggle + Expand Button */}
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Compass className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="truncate text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Vector Space
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900/90 p-0.5">
              <button
                type="button"
                onClick={() => setChartMode('radar')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                  chartMode === 'radar'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Radar className="h-3 w-3" />
                Radar
              </button>
              <button
                type="button"
                onClick={() => setChartMode('bars')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                  chartMode === 'bars'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <BarChart3 className="h-3 w-3" />
                Scores
              </button>
            </div>

            <button
              type="button"
              onClick={() => setExpanded(true)}
              title="Expand Vector Radar for full-screen demo view"
              className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-1.5 text-zinc-400 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {chartMode === 'radar' ? (
          renderRadarSvg(false)
        ) : (
          /* Score Distribution Bar Chart View */
          <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
            {plottedNodes.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500">
                No repositories plotted yet.
              </p>
            ) : (
              plottedNodes.map((node) => {
                const isHighlighted =
                  node.repo.id === hoveredId || node.repo.id === selectedRepoId
                const widthPct = node.pct !== null ? Math.max(12, node.pct) : 65
                const barColor =
                  node.pct === null
                    ? 'from-emerald-500 to-teal-400'
                    : node.pct >= 84
                      ? 'from-emerald-500 to-teal-300'
                      : node.pct >= 78
                        ? 'from-cyan-500 to-sky-300'
                        : 'from-amber-500 to-yellow-300'

                return (
                  <button
                    key={node.repo.id}
                    type="button"
                    onMouseEnter={() => setHoveredId(node.repo.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => {
                      onSelectRepo(node.repo)
                      onFocusCard?.(node.repo)
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-left transition-colors ${
                      isHighlighted
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-zinc-800/80 bg-zinc-900/50 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="truncate font-semibold text-zinc-200">
                        <span className="mr-1.5 text-zinc-500">#{node.rank}</span>
                        {node.repo.full_name}
                      </span>
                      <span className="shrink-0 font-bold text-emerald-300">
                        {node.pct !== null ? `${node.pct}%` : `★ ${formatCompact(node.repo.stars)}`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barColor}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </button>
                )
              })
            )}
          </div>
        )}

        {/* Active Node Inspector Footer */}
        <div className="mt-3 rounded-xl border border-zinc-800/90 bg-zinc-900/75 px-3 py-2.5">
          {activeNode ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <p className="truncate font-mono text-xs font-semibold text-zinc-100">
                      #{activeNode.rank} {activeNode.repo.full_name}
                    </p>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                    Center: <span className="text-zinc-300">{centerLabel}</span>
                    <span className="mx-1.5 text-zinc-600">&middot;</span>
                    <span style={{ color: activeNode.sectorColor }}>{activeNode.sectorLabel}</span>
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

      {/* Full-Screen Demo Expansion Modal */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
          onClick={() => setExpanded(false)}
        >
          <div
            className="relative w-full max-w-3xl rounded-3xl border border-emerald-500/35 bg-zinc-950 p-6 shadow-[0_0_80px_-15px_rgba(62,207,142,0.45)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-bold uppercase tracking-wider text-emerald-300">
                    Vector Proximity Radar &bull; Full View
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Center: <span className="text-zinc-200">{centerLabel}</span> &middot; Click any
                  quadrant label to isolate that ecosystem.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {renderRadarSvg(true)}

            {/* Quick Sector Filter Pills */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSector(null)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  activeSector === null
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                ALL ({plottedNodes.length})
              </button>
              {SECTORS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleSector(s.id)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                    activeSector === s.id
                      ? 'border-emerald-400/60 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={activeSector === s.id ? { borderColor: s.color, color: s.color } : undefined}
                >
                  {s.label} ({sectorCounts[s.id]})
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
