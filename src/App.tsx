import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  AlertTriangle,
  ArrowUpDown,
  Bookmark,
  Check,
  Cpu,
  Database,
  GitBranch,
  GitCompareArrows,
  Globe,
  Languages,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  QrCode,
  Radar,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { useI18n } from './lib/i18n'
import type {
  ActiveView,
  Repository,
  SavedRepoItem,
  SearchLog,
  SearchMode,
  SearchTelemetry,
  SortBy,
} from './types'
import { VectorRadar } from './components/VectorRadar'
import { RepoCard } from './components/RepoCard'
import { CompareTray } from './components/CompareTray'

const CompareReposModal = lazy(() =>
  import('./components/CompareReposModal').then((m) => ({
    default: m.CompareReposModal,
  }))
)
const DemoQrModal = lazy(() =>
  import('./components/DemoQrModal').then((m) => ({
    default: m.DemoQrModal,
  }))
)
const IndexRepoModal = lazy(() =>
  import('./components/IndexRepoModal').then((m) => ({
    default: m.IndexRepoModal,
  }))
)
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({
    default: m.AuthModal,
  }))
)
const LivePulseSidebar = lazy(() =>
  import('./components/LivePulseSidebar').then((m) => ({
    default: m.LivePulseSidebar,
  }))
)
const SavedCollectionView = lazy(() =>
  import('./components/SavedCollectionView').then((m) => ({
    default: m.SavedCollectionView,
  }))
)
const McpModal = lazy(() =>
  import('./components/McpModal').then((m) => ({
    default: m.McpModal,
  }))
)

const SHOWCASE_QUERY =
  'Postgres vector search, realtime sync, and open source backend platform'

const SEARCH_MODE_KEYS: readonly SearchMode[] = ['hybrid', 'semantic', 'keyword']

const REPO_COLUMNS =
  'id, full_name, owner, name, description, readme_excerpt, html_url, homepage_url, avatar_url, language, topics, stars, forks, open_issues, license, upvotes_count, created_at'

function normalizeComparePair(
  repoA: Repository,
  repoB: Repository
): [Repository, Repository] {
  return [repoA, repoB]
}

function isSearchMode(value: string | null): value is SearchMode {
  return value === 'hybrid' || value === 'semantic' || value === 'keyword'
}

function isSortBy(value: string | null): value is SortBy {
  return (
    value === 'relevance' ||
    value === 'stars_desc' ||
    value === 'stars_asc' ||
    value === 'forks_desc' ||
    value === 'upvotes_desc' ||
    value === 'newest' ||
    value === 'name_asc'
  )
}

function sortRepositories<T extends Repository>(list: T[], sortBy: SortBy): T[] {
  if (sortBy === 'relevance') return list
  const copy = [...list]
  switch (sortBy) {
    case 'stars_desc':
      return copy.sort((a, b) => b.stars - a.stars || (b.similarity ?? 0) - (a.similarity ?? 0))
    case 'stars_asc':
      return copy.sort((a, b) => a.stars - b.stars || (b.similarity ?? 0) - (a.similarity ?? 0))
    case 'forks_desc':
      return copy.sort((a, b) => b.forks - a.forks || b.stars - a.stars)
    case 'upvotes_desc':
      return copy.sort((a, b) => b.upvotes_count - a.upvotes_count || b.stars - a.stars)
    case 'newest':
      return copy.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
    case 'name_asc':
      return copy.sort((a, b) => a.full_name.localeCompare(b.full_name))
    default:
      return list
  }
}

export default function App() {
  const { locale, setLocale, t } = useI18n()
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])

  const [user, setUser] = useState<User | null>(null)
  const [activeView, setActiveView] = useState<ActiveView>('search')

  // Search state
  const [query, setQuery] = useState('')
  const [activeSearchQuery, setActiveSearchQuery] = useState<string | null>(null)
  const [similarTarget, setSimilarTarget] = useState<Repository | null>(null)
  const [searchMode, setSearchMode] = useState<SearchMode>('hybrid')
  const [autoDiscoverGithub, setAutoDiscoverGithub] = useState(true)
  const [language, setLanguage] = useState('All')
  const [minSimilarity, setMinSimilarity] = useState(78)
  const [minStars, setMinStars] = useState(0)
  const [sortBy, setSortBy] = useState<SortBy>('relevance')

  // Data state
  const [catalogRepos, setCatalogRepos] = useState<Repository[]>([])
  const [results, setResults] = useState<Repository[]>([])
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [savedItems, setSavedItems] = useState<SavedRepoItem[]>([])
  const [upvotedIds, setUpvotedIds] = useState<Set<string>>(new Set())
  const [recentSearches, setRecentSearches] = useState<SearchLog[]>([])
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null)
  const [compareRepos, setCompareRepos] = useState<Repository[]>([])
  const [newlyDiscoveredNames, setNewlyDiscoveredNames] = useState<string[]>([])

  // Status & Telemetry
  const [loadingCatalog, setLoadingCatalog] = useState(isSupabaseConfigured)
  const [searching, setSearching] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [searchTelemetry, setSearchTelemetry] = useState<SearchTelemetry | null>(null)
  const [onlineCount, setOnlineCount] = useState(1)
  const [toast, setToast] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [linkCopied, setLinkCopied] = useState(false)

  // Modals
  const [indexModalOpen, setIndexModalOpen] = useState(false)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [compareModalOpen, setCompareModalOpen] = useState(false)
  const [demoQrModalOpen, setDemoQrModalOpen] = useState(false)
  const [mcpModalOpen, setMcpModalOpen] = useState(false)

  const toastTimerRef = useRef<number | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200)
  }, [])

  // Sync URL parameters without reloading the page
  const syncUrlParams = useCallback(
    (patch: {
      mode?: 'clear' | 'search' | 'similar' | 'compare-only'
      q?: string
      searchMode?: SearchMode
      lang?: string
      minSim?: number
      minStars?: number
      sort?: SortBy
      repo?: string | null
      compare?: [Repository, Repository] | null
    }) => {
      if (typeof window === 'undefined') return
      const params = new URLSearchParams(window.location.search)
      params.delete('action')

      if (patch.mode === 'clear') {
        params.delete('q')
        params.delete('repo')
        params.delete('lang')
        params.delete('minSim')
        params.delete('minStars')
        params.delete('mode')
        params.delete('sort')
      } else if (patch.mode === 'similar' && patch.repo) {
        params.delete('q')
        params.delete('lang')
        params.delete('minSim')
        params.delete('minStars')
        params.delete('mode')
        params.set('repo', patch.repo)
      } else if (patch.mode === 'search' && patch.q?.trim()) {
        params.delete('repo')
        params.set('q', patch.q.trim())
        if (patch.searchMode && patch.searchMode !== 'hybrid') {
          params.set('mode', patch.searchMode)
        } else {
          params.delete('mode')
        }
        if (patch.lang && patch.lang !== 'All') {
          params.set('lang', patch.lang)
        } else {
          params.delete('lang')
        }
        if (typeof patch.minSim === 'number' && patch.minSim !== 72) {
          params.set('minSim', String(patch.minSim))
        } else {
          params.delete('minSim')
        }
        if (typeof patch.minStars === 'number' && patch.minStars > 0) {
          params.set('minStars', String(patch.minStars))
        } else {
          params.delete('minStars')
        }
      }

      if (patch.sort !== undefined) {
        if (patch.sort !== 'relevance') {
          params.set('sort', patch.sort)
        } else {
          params.delete('sort')
        }
      }

      if (patch.compare !== undefined) {
        if (patch.compare) {
          params.set(
            'compare',
            `${patch.compare[0].full_name},${patch.compare[1].full_name}`
          )
        } else {
          params.delete('compare')
        }
      }

      const qs = params.toString()
      const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname
      window.history.replaceState(null, '', nextUrl)
    },
    []
  )

  const handleCopyShareLink = useCallback(
    async (customMessage?: string) => {
      if (typeof window === 'undefined') return
      const url = window.location.href
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url)
        } else {
          const textarea = document.createElement('textarea')
          textarea.value = url
          textarea.style.position = 'fixed'
          textarea.style.opacity = '0'
          document.body.appendChild(textarea)
          textarea.select()
          document.execCommand('copy')
          document.body.removeChild(textarea)
        }
        setLinkCopied(true)
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
        copyTimerRef.current = window.setTimeout(() => setLinkCopied(false), 2200)
        showToast(customMessage || tRef.current.toasts.shareLinkCopied)
      } catch {
        showToast(tRef.current.toasts.copyUrlFallback)
      }
    },
    [showToast]
  )

  // Refresh catalog & pulse on demand (used after seeding)
  const reloadCatalog = useCallback(async () => {
    if (!isSupabaseConfigured) return
    const [reposRes, logsRes] = await Promise.all([
      supabase
        .from('repositories')
        .select(REPO_COLUMNS)
        .order('stars', { ascending: false })
        .limit(250),
      supabase
        .from('search_logs')
        .select('id, query, result_count, top_match_name, top_similarity, created_at')
        .order('created_at', { ascending: false })
        .limit(8),
    ])

    if (reposRes.data) {
      setCatalogRepos(reposRes.data as Repository[])
      setResults((prev) => (prev.length === 0 ? (reposRes.data as Repository[]) : prev))
    }
    if (logsRes.data) {
      setRecentSearches(logsRes.data as SearchLog[])
    }
  }, [])

  // Load user's saved repos (with collection_name & note) & upvotes
  const loadUserInteractions = useCallback(async (uid: string) => {
    if (!isSupabaseConfigured) return
    const [savedRes, upvotesRes] = await Promise.all([
      supabase
        .from('saved_repositories')
        .select(
          `id, repository_id, collection_name, note, created_at, repositories(${REPO_COLUMNS})`
        )
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
      supabase.from('repo_upvotes').select('repository_id').eq('user_id', uid),
    ])

    if (savedRes.data) {
      const ids = new Set<string>()
      const items: SavedRepoItem[] = []
      for (const row of savedRes.data as unknown as Array<{
        id: string
        repository_id: string
        collection_name: string
        note: string
        created_at: string
        repositories: Repository | null
      }>) {
        ids.add(row.repository_id)
        if (row.repositories) {
          items.push({
            ...row.repositories,
            saved_id: row.id,
            collection_name: row.collection_name || 'Saved',
            note: row.note || '',
            saved_at: row.created_at,
          })
        }
      }
      setSavedIds(ids)
      setSavedItems(items)
    }

    if (upvotesRes.data) {
      setUpvotedIds(new Set(upvotesRes.data.map((r) => r.repository_id)))
    }
  }, [])

  // Hybrid RRF / Semantic / Keyword search + Live GitHub auto-discovery
  const runSemanticSearch = useCallback(
    async (
      searchText: string,
      opts?: {
        lang?: string
        thresholdPct?: number
        starsMin?: number
        mode?: SearchMode
        discoverGithub?: boolean
        forceGithub?: boolean
        logSearch?: boolean
        skipUrlSync?: boolean
      }
    ) => {
      const cleaned = searchText.trim()
      if (!cleaned) return
      if (!isSupabaseConfigured) {
        setErrorMsg(tRef.current.toasts.supabaseNotConfigured)
        return
      }

      setActiveView('search')
      setSimilarTarget(null)
      setSearching(true)
      setErrorMsg(null)
      setQuery(cleaned)

      const langValue = opts?.lang ?? language
      const thresholdPct = opts?.thresholdPct ?? minSimilarity
      const starsMin = opts?.starsMin ?? minStars
      const modeValue = opts?.mode ?? searchMode
      const discoverFlag = opts?.discoverGithub ?? autoDiscoverGithub
      const forceGithubFlag = opts?.forceGithub ?? false

      if (!opts?.skipUrlSync) {
        syncUrlParams({
          mode: 'search',
          q: cleaned,
          searchMode: modeValue,
          lang: langValue,
          minSim: thresholdPct,
          minStars: starsMin,
        })
      }

      try {
        const { data, error } = await supabase.functions.invoke('semantic-search', {
          body: {
            query: cleaned,
            matchThreshold: thresholdPct / 100,
            matchCount: 24,
            language: langValue === 'All' ? null : langValue,
            minStars: starsMin,
            searchMode: modeValue,
            discoverGithub: discoverFlag,
            forceGithub: forceGithubFlag,
            logSearch: opts?.logSearch ?? true,
          },
        })

        if (error) throw new Error(error.message)
        if (data?.error) throw new Error(data.error)

        const matched = (data.results ?? []) as Repository[]
        const newNames = Array.isArray(data.newlyIndexedNames)
          ? (data.newlyIndexedNames as string[])
          : []

        setResults(matched)
        setActiveSearchQuery(cleaned)
        setSelectedRepoId(matched[0]?.id ?? null)
        setSearchTelemetry({
          searchMode: isSearchMode(data.searchMode) ? data.searchMode : modeValue,
          latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : 0,
          embedLatencyMs:
            typeof data.embedLatencyMs === 'number' ? data.embedLatencyMs : undefined,
          dbLatencyMs: typeof data.dbLatencyMs === 'number' ? data.dbLatencyMs : undefined,
          dimensions: typeof data.dimensions === 'number' ? data.dimensions : 384,
          queryVectorPreview: Array.isArray(data.queryVectorPreview)
            ? (data.queryVectorPreview as number[])
            : undefined,
          githubExpanded: Boolean(data.githubExpanded),
          newlyIndexedCount:
            typeof data.newlyIndexedCount === 'number' ? data.newlyIndexedCount : newNames.length,
          newlyIndexedNames: newNames,
          githubRateLimited: Boolean(data.githubRateLimited),
        })

        if (newNames.length > 0) {
          setNewlyDiscoveredNames((prev) => Array.from(new Set([...newNames, ...prev])))
          setCatalogRepos((prev) => {
            const byId = new Map(prev.map((r) => [r.id, r]))
            for (const repo of matched) {
              if (!byId.has(repo.id)) byId.set(repo.id, repo)
            }
            return Array.from(byId.values())
          })
          showToast(tRef.current.toasts.discoveredGithub(newNames.length))
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : tRef.current.toasts.semanticSearchFailed
        )
      } finally {
        setSearching(false)
      }
    },
    [autoDiscoverGithub, language, minSimilarity, minStars, searchMode, showToast, syncUrlParams]
  )

  // Repo-to-repo similarity search via Postgres pgvector RPC
  const handleFindSimilar = useCallback(
    async (repo: Repository, opts?: { skipUrlSync?: boolean }) => {
      setActiveView('search')
      setSearching(true)
      setErrorMsg(null)
      setSimilarTarget(repo)

      if (!opts?.skipUrlSync) {
        syncUrlParams({ mode: 'similar', repo: repo.full_name })
      }

      const started = performance.now()
      try {
        const { data, error } = await supabase.rpc('find_similar_repositories', {
          target_repo_id: repo.id,
          match_count: 14,
        })
        if (error) throw error
        const matched = (data ?? []) as Repository[]
        const totalMs = Math.round(performance.now() - started)
        setResults(matched)
        setActiveSearchQuery(null)
        setSelectedRepoId(matched[0]?.id ?? null)
        setSearchTelemetry({
          searchMode: 'semantic',
          latencyMs: totalMs,
          dbLatencyMs: totalMs,
          dimensions: 384,
        })
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : tRef.current.toasts.similarReposFailed
        )
      } finally {
        setSearching(false)
      }
    },
    [syncUrlParams]
  )

  // Auth lifecycle
  useEffect(() => {
    if (!isSupabaseConfigured) return
    supabase.auth.getSession().then(({ data }) => {
      const current = data.session?.user ?? null
      setUser(current)
      if (current) loadUserInteractions(current.id)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const current = session?.user ?? null
      setUser(current)
      if (current) {
        loadUserInteractions(current.id)
      } else {
        setSavedIds(new Set())
        setSavedItems([])
        setUpvotedIds(new Set())
      }
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [loadUserInteractions])

  // Initial bootstrap (catalog + deep-link URL state + First-3-Seconds showcase) & Realtime
  useEffect(() => {
    if (!isSupabaseConfigured) return

    let active = true

    async function findOrFetchRepo(
      slug: string,
      loaded: Repository[]
    ): Promise<Repository | null> {
      const normalized = slug.trim().toLowerCase()
      if (!normalized) return null
      const inCatalog = loaded.find((r) => r.full_name.toLowerCase() === normalized)
      if (inCatalog) return inCatalog
      const { data } = await supabase
        .from('repositories')
        .select(REPO_COLUMNS)
        .ilike('full_name', normalized)
        .maybeSingle()
      return (data as Repository | null) ?? null
    }

    async function bootstrap() {
      try {
        const params = new URLSearchParams(window.location.search)
        const actionParam = params.get('action')
        const compareParam = params.get('compare')
        const repoParam = params.get('repo')
        const qParam = params.get('q')
        const modeParam = params.get('mode')
        const langParam = params.get('lang')
        const minSimParam = Number(params.get('minSim'))
        const minStarsParam = Number(params.get('minStars'))
        const sortParam = params.get('sort')
        if (isSortBy(sortParam)) {
          setSortBy(sortParam)
        }

        const [reposRes, logsRes] = await Promise.all([
          supabase
            .from('repositories')
            .select(REPO_COLUMNS)
            .order('stars', { ascending: false })
            .limit(250),
          supabase
            .from('search_logs')
            .select('id, query, result_count, top_match_name, top_similarity, created_at')
            .order('created_at', { ascending: false })
            .limit(8),
        ])

        if (!active) return

        const loadedRepos = (reposRes.data ?? []) as Repository[]
        if (reposRes.data) {
          setCatalogRepos(loadedRepos)
          setResults((prev) => (prev.length === 0 ? loadedRepos : prev))
        }
        if (logsRes.data) {
          setRecentSearches(logsRes.data as SearchLog[])
        }
        setLoadingCatalog(false)

        if (actionParam === 'index') {
          setIndexModalOpen(true)
        }

        if (compareParam) {
          const [slugA, slugB] = compareParam.split(',').map((s) => s.trim())
          if (slugA && slugB) {
            const [repoA, repoB] = await Promise.all([
              findOrFetchRepo(slugA, loadedRepos),
              findOrFetchRepo(slugB, loadedRepos),
            ])
            if (active && repoA && repoB && repoA.id !== repoB.id) {
              setCompareRepos([repoA, repoB])
              setCompareModalOpen(true)
            }
          }
        }

        if (loadedRepos.length === 0) return

        if (repoParam) {
          const targetRepo = await findOrFetchRepo(repoParam, loadedRepos)
          if (active && targetRepo) {
            await handleFindSimilar(targetRepo, { skipUrlSync: true })
            return
          }
        }

        if (qParam && qParam.trim()) {
          const safeMode: SearchMode = isSearchMode(modeParam) ? modeParam : 'hybrid'
          const safeLang = langParam?.trim() || 'All'
          const safeMinSim =
            Number.isFinite(minSimParam) && minSimParam >= 50 && minSimParam <= 92
              ? Math.round(minSimParam)
              : 72
          const safeMinStars =
            Number.isFinite(minStarsParam) && minStarsParam > 0
              ? Math.floor(minStarsParam)
              : 0

          setSearchMode(safeMode)
          setLanguage(safeLang)
          setMinSimilarity(safeMinSim)
          setMinStars(safeMinStars)
          await runSemanticSearch(qParam, {
            mode: safeMode,
            lang: safeLang,
            thresholdPct: safeMinSim,
            starsMin: safeMinStars,
            discoverGithub: false,
            logSearch: false,
            skipUrlSync: true,
          })
          return
        }

        // First-3-Seconds "Wow" Showcase on fresh arrival (no search_logs spam, no extra GitHub call)
        await runSemanticSearch(SHOWCASE_QUERY, {
          mode: 'hybrid',
          lang: 'All',
          thresholdPct: 72,
          starsMin: 0,
          discoverGithub: false,
          logSearch: false,
          skipUrlSync: true,
        })
      } finally {
        if (active) setLoadingCatalog(false)
      }
    }

    bootstrap()

    const presenceKey = `dev-${Math.random().toString(36).slice(2, 9)}`
    const channel = supabase
      .channel('reporadar:live', {
        config: { presence: { key: presenceKey } },
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState()
        const count = Object.keys(state).length
        setOnlineCount(Math.max(1, count))
      })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'repositories' },
        (payload) => {
          const newRepo = payload.new as Repository
          setCatalogRepos((prev) => {
            if (prev.some((r) => r.id === newRepo.id)) return prev
            return [newRepo, ...prev]
          })
          showToast(tRef.current.toasts.liveIndexed(newRepo.full_name))
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'repositories' },
        (payload) => {
          const updated = payload.new as Repository
          const patch = <T extends Repository>(list: T[]): T[] =>
            list.map((r) =>
              r.id === updated.id
                ? { ...r, upvotes_count: updated.upvotes_count, stars: updated.stars }
                : r
            )
          setCatalogRepos(patch)
          setResults(patch)
          setSavedItems(patch)
          setCompareRepos(patch)
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'search_logs' },
        (payload) => {
          const log = payload.new as SearchLog
          setRecentSearches((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 8))
        }
      )
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ online_at: new Date().toISOString() })
        }
      })

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast])

  // Global keyboard shortcuts: `/` focuses search input, `Esc` blurs search if no modal open
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const anyModalOpen =
        indexModalOpen || authModalOpen || compareModalOpen || demoQrModalOpen
      if (anyModalOpen) return

      const target = e.target as HTMLElement | null
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable

      if (e.key === '/' && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        searchInputRef.current?.blur()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [indexModalOpen, authModalOpen, compareModalOpen, demoQrModalOpen])

  // Ensure authenticated user (try seamless 1-click anonymous auth or open modal)
  const ensureSession = useCallback(async (): Promise<User | null> => {
    if (user) return user
    const { data, error } = await supabase.auth.signInAnonymously()
    if (!error && data.user) {
      setUser(data.user)
      showToast(tRef.current.toasts.signedInGuest)
      return data.user
    }
    setAuthModalOpen(true)
    return null
  }, [user, showToast])

  const handleToggleSave = useCallback(
    async (repo: Repository) => {
      const activeUser = await ensureSession()
      if (!activeUser) return

      const alreadySaved = savedIds.has(repo.id)
      if (alreadySaved) {
        const { error } = await supabase
          .from('saved_repositories')
          .delete()
          .eq('user_id', activeUser.id)
          .eq('repository_id', repo.id)
        if (!error) {
          setSavedIds((prev) => {
            const next = new Set(prev)
            next.delete(repo.id)
            return next
          })
          setSavedItems((prev) => prev.filter((r) => r.id !== repo.id))
          showToast(tRef.current.toasts.removedSaved(repo.full_name))
        }
      } else {
        const { data, error } = await supabase
          .from('saved_repositories')
          .insert({
            user_id: activeUser.id,
            repository_id: repo.id,
            collection_name: 'Saved',
            note: '',
          })
          .select('id, collection_name, note, created_at')
          .single()
        if (!error) {
          setSavedIds((prev) => new Set(prev).add(repo.id))
          const savedItem: SavedRepoItem = {
            ...repo,
            saved_id: data?.id ?? repo.id,
            collection_name: data?.collection_name ?? 'Saved',
            note: data?.note ?? '',
            saved_at: data?.created_at ?? new Date().toISOString(),
          }
          setSavedItems((prev) => [savedItem, ...prev.filter((r) => r.id !== repo.id)])
          showToast(tRef.current.toasts.savedToCollection(repo.full_name))
        }
      }
    },
    [ensureSession, savedIds, showToast]
  )

  const handleUpdateSavedMeta = useCallback(
    async (repoId: string, collectionName: string, note: string): Promise<boolean> => {
      const activeUser = await ensureSession()
      if (!activeUser) return false

      const cleanCollection = collectionName.trim() || 'Saved'
      const cleanNote = note.trim()

      const { error } = await supabase
        .from('saved_repositories')
        .update({
          collection_name: cleanCollection,
          note: cleanNote,
        })
        .eq('user_id', activeUser.id)
        .eq('repository_id', repoId)

      if (error) {
        showToast(error.message)
        return false
      }

      setSavedItems((prev) =>
        prev.map((item) =>
          item.id === repoId
            ? { ...item, collection_name: cleanCollection, note: cleanNote }
            : item
        )
      )
      showToast(tRef.current.toasts.updatedStackNote(cleanCollection))
      return true
    },
    [ensureSession, showToast]
  )

  const handleToggleUpvote = useCallback(
    async (repo: Repository) => {
      const activeUser = await ensureSession()
      if (!activeUser) return

      const alreadyUpvoted = upvotedIds.has(repo.id)
      if (alreadyUpvoted) {
        const { error } = await supabase
          .from('repo_upvotes')
          .delete()
          .eq('user_id', activeUser.id)
          .eq('repository_id', repo.id)
        if (!error) {
          setUpvotedIds((prev) => {
            const next = new Set(prev)
            next.delete(repo.id)
            return next
          })
        }
      } else {
        const { error } = await supabase.from('repo_upvotes').insert({
          user_id: activeUser.id,
          repository_id: repo.id,
        })
        if (!error) {
          setUpvotedIds((prev) => new Set(prev).add(repo.id))
        }
      }
    },
    [ensureSession, upvotedIds]
  )

  const handleSeedCatalog = useCallback(async () => {
    setSeeding(true)
    setErrorMsg(null)
    try {
      const { data, error } = await supabase.functions.invoke('seed-repos', { body: {} })
      if (error) throw new Error(error.message)
      if (data?.error) throw new Error(data.error)
      showToast(tRef.current.toasts.seededRepos(data.seeded))
      await reloadCatalog()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tRef.current.toasts.seedFailed)
    } finally {
      setSeeding(false)
    }
  }, [reloadCatalog, showToast])

  const handleResetToCatalog = useCallback(() => {
    setActiveView('search')
    setQuery('')
    setSimilarTarget(null)
    setActiveSearchQuery(null)
    setSortBy('relevance')
    setSearchTelemetry(null)
    setErrorMsg(null)
    setResults(catalogRepos)
    setSelectedRepoId(catalogRepos[0]?.id ?? null)
    syncUrlParams({ mode: 'clear' })
  }, [catalogRepos, syncUrlParams])

  const handleFocusCard = useCallback((repo: Repository) => {
    if (typeof document === 'undefined') return
    const el = document.getElementById(`repo-card-${repo.id}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  // Compare selection handlers
  const handleToggleCompare = useCallback(
    (repo: Repository) => {
      setCompareRepos((prev) => {
        if (prev.some((r) => r.id === repo.id)) {
          return prev.filter((r) => r.id !== repo.id)
        }
        if (prev.length < 2) {
          const next = [...prev, repo]
          if (next.length === 2) {
            showToast(tRef.current.toasts.readyToCompare(next[0].name, next[1].name))
          }
          return next
        }
        showToast(tRef.current.toasts.swappedCompareSlot(repo.name))
        return [prev[0], repo]
      })
    },
    [showToast]
  )

  const availableLanguages = useMemo(() => {
    const counts = new Map<string, number>()
    for (const repo of catalogRepos) {
      if (repo.language) {
        counts.set(repo.language, (counts.get(repo.language) ?? 0) + 1)
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([lang]) => lang)
    return ['All', ...sorted]
  }, [catalogRepos])

  const displayedRepos = useMemo(() => {
    const base =
      activeView === 'saved'
        ? savedItems
        : !similarTarget && !query.trim()
          ? catalogRepos.filter((r) => {
              if (
                language !== 'All' &&
                (r.language ?? '').toLowerCase() !== language.toLowerCase()
              ) {
                return false
              }
              if (minStars > 0 && r.stars < minStars) return false
              return true
            })
          : results
    return sortRepositories(base, sortBy)
  }, [activeView, savedItems, similarTarget, query, catalogRepos, language, minStars, results, sortBy])

  const sortedSavedItems = useMemo(
    () => sortRepositories(savedItems, sortBy),
    [savedItems, sortBy]
  )

  const recentIndexedRepos = useMemo(
    () =>
      [...catalogRepos].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ),
    [catalogRepos]
  )

  const allKnownRepos = useMemo(() => {
    const map = new Map<string, Repository>()
    for (const r of catalogRepos) map.set(r.id, r)
    for (const r of results) map.set(r.id, r)
    for (const r of savedItems) map.set(r.id, r)
    for (const r of compareRepos) map.set(r.id, r)
    return Array.from(map.values())
  }, [catalogRepos, results, savedItems, compareRepos])

  const openCompareModal = useCallback(() => {
    let pair: [Repository, Repository] | null = null
    if (compareRepos.length >= 2) {
      pair = normalizeComparePair(compareRepos[0], compareRepos[1])
    } else if (compareRepos.length === 1) {
      const other =
        displayedRepos.find((r) => r.id !== compareRepos[0].id) ??
        allKnownRepos.find((r) => r.id !== compareRepos[0].id)
      if (other) {
        pair = normalizeComparePair(compareRepos[0], other)
      }
    } else {
      const pool = displayedRepos.length >= 2 ? displayedRepos : allKnownRepos
      if (pool.length >= 2) {
        pair = normalizeComparePair(pool[0], pool[1])
      }
    }

    if (!pair) {
      showToast(tRef.current.toasts.needTwoToCompare)
      return
    }

    setCompareRepos(pair)
    setCompareModalOpen(true)
    syncUrlParams({ compare: pair })
  }, [compareRepos, displayedRepos, allKnownRepos, showToast, syncUrlParams])

  const comparedRepoIds = useMemo(
    () => compareRepos.map((r) => r.id),
    [compareRepos]
  )

  const newlyDiscoveredSet = useMemo(
    () => new Set(newlyDiscoveredNames),
    [newlyDiscoveredNames]
  )

  const activeQueryLabel = useMemo(() => {
    if (similarTarget) return t.workspace.similarTo(similarTarget.full_name)
    if (activeSearchQuery) return `"${activeSearchQuery}"`
    return t.workspace.featuredCatalog
  }, [similarTarget, activeSearchQuery, t])

  return (
    <div className="min-h-screen bg-[#070b0a] bg-radar-grid text-zinc-100">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#070b0a]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6">
          <button
            type="button"
            onClick={handleResetToCatalog}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_20px_-4px_rgba(62,207,142,0.5)]">
              <Radar className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-base font-bold tracking-tight text-zinc-50">
                  RepoRadar
                </span>
                <span className="hidden rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 sm:inline-block">
                  pgvector
                </span>
              </div>
              <p className="hidden text-[11px] text-zinc-400 md:block">
                {t.header.tagline}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* ES / EN Language Switcher */}
            <div
              role="group"
              aria-label={t.langToggle.ariaLabel}
              className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-900/80 p-0.5 text-[11px] font-semibold"
            >
              <Languages className="ml-1.5 mr-1 hidden h-3.5 w-3.5 text-zinc-400 sm:inline-block" />
              <button
                type="button"
                onClick={() => setLocale('es')}
                title={t.langToggle.switchToEs}
                aria-pressed={locale === 'es'}
                className={`rounded-lg px-2 py-1 transition-colors ${
                  locale === 'es'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => setLocale('en')}
                title={t.langToggle.switchToEn}
                aria-pressed={locale === 'en'}
                className={`rounded-lg px-2 py-1 transition-colors ${
                  locale === 'en'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={openCompareModal}
              title={t.header.compareTitle}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors sm:px-3 ${
                compareRepos.length > 0
                  ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200 hover:border-cyan-400/70'
                  : 'border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{t.header.compare}</span>
              {compareRepos.length > 0 && (
                <span className="rounded-md bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                  {compareRepos.length}/2
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMcpModalOpen(true)}
              title={t.header.mcpTitle}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-400/70 hover:bg-emerald-500/20 sm:px-3"
            >
              <Cpu className="h-3.5 w-3.5 text-emerald-300" />
              <span>{t.header.mcp}</span>
            </button>

            <button
              type="button"
              onClick={() => setDemoQrModalOpen(true)}
              title={t.header.qrDemoTitle}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-200 sm:px-3"
            >
              <QrCode className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden md:inline">{t.header.qrDemo}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView(activeView === 'saved' ? 'search' : 'saved')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors sm:px-3 ${
                activeView === 'saved'
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.header.saved}</span>
              <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px]">
                {savedIds.size}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIndexModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-2.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 sm:px-3.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.header.indexRepo}</span>
              <span className="sm:hidden">{t.header.indexShort}</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => supabase.auth.signOut()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-2 text-xs text-zinc-300 hover:border-zinc-700 sm:px-3"
                title={user.email || t.header.guestSession}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="hidden max-w-[100px] truncate lg:inline">
                  {user.is_anonymous ? t.header.guest : user.email?.split('@')[0]}
                </span>
                <LogOut className="h-3.5 w-3.5 text-zinc-400" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-2 text-xs font-medium text-zinc-200 hover:border-emerald-500/40 sm:px-3"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.header.signIn}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`mx-auto max-w-7xl px-3 pt-7 sm:px-6 sm:pt-8 ${
          compareRepos.length > 0 ? 'pb-28' : 'pb-16'
        }`}
      >
        {/* Hero & Semantic Search Box */}
        <section className="mx-auto max-w-4xl text-center">
          <div className="mb-4 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs text-emerald-300">
            <Zap className="h-3.5 w-3.5" />
            <span>
              {t.hero.indexedBadgePrefix(catalogRepos.length)}{' '}
              <span className="font-mono font-semibold">pgvector (384d)</span>
            </span>
            <span className="text-emerald-500/50">&bull;</span>
            <span className="font-mono">{t.hero.indexedBadgeSuffix}</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-zinc-50 sm:text-5xl">
            {t.hero.titlePrefix}{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
              {t.hero.titleHighlight}
            </span>
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-zinc-400 sm:text-base">
            {t.hero.subtitleBefore}{' '}
            <span className="text-zinc-200">pgvector</span> {t.hero.subtitleAfter}
          </p>

          {/* Search Form */}
          <form
            className="mt-6"
            onSubmit={(e) => {
              e.preventDefault()
              runSemanticSearch(query)
            }}
          >
            <div className="relative flex flex-col gap-2 rounded-2xl border border-emerald-500/30 bg-zinc-950/90 p-2 shadow-[0_0_50px_-15px_rgba(62,207,142,0.35)] sm:flex-row sm:items-center">
              <div className="flex flex-1 items-center gap-2.5 px-2.5">
                <Search className="h-5 w-5 shrink-0 text-emerald-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.hero.searchPlaceholder}
                  className="w-full bg-transparent py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none sm:text-base"
                />
                {!query && (
                  <kbd
                    title={t.hero.focusShortcutTitle}
                    className="hidden shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline-block"
                  >
                    /
                  </kbd>
                )}
                {query && (
                  <button
                    type="button"
                    onClick={handleResetToCatalog}
                    aria-label={t.hero.clearSearchAria}
                    className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {searching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {t.hero.searchButton}
              </button>
            </div>
          </form>

          {/* Clickable Example Prompts */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            {t.hero.exampleQueries.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => runSemanticSearch(example)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  query.trim().toLowerCase() === example.toLowerCase()
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800/90 bg-zinc-900/60 text-zinc-400 hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200'
                }`}
              >
                {example.length > 48 ? `${example.slice(0, 48)}...` : example}
              </button>
            ))}
          </div>

          {/* Search Mode + Hybrid Filters Row */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 px-4 py-2.5 text-xs">
            {/* Search Mode Switcher */}
            <div
              role="group"
              aria-label={t.filters.rankingModeAria}
              className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-900/90 p-0.5"
            >
              {SEARCH_MODE_KEYS.map((modeKey) => {
                const option = t.filters.modes[modeKey]
                const active = searchMode === modeKey
                return (
                  <button
                    key={modeKey}
                    type="button"
                    title={option.hint}
                    onClick={() => {
                      setSearchMode(modeKey)
                      if (query.trim()) {
                        runSemanticSearch(query, { mode: modeKey })
                      }
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-200 shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>

            <div className="hidden h-4 w-px bg-zinc-800 sm:block" />

            <div className="flex items-center gap-1.5 text-zinc-400">
              <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-medium text-zinc-300">{t.filters.label}</span>
            </div>

            <select
              value={language}
              onChange={(e) => {
                const nextLang = e.target.value
                setLanguage(nextLang)
                if (query.trim()) runSemanticSearch(query, { lang: nextLang })
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 focus:border-emerald-500/50 focus:outline-none"
            >
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang === 'All' ? t.filters.allLanguages : lang}
                </option>
              ))}
            </select>

            <select
              value={minStars}
              onChange={(e) => {
                const nextStars = Number(e.target.value)
                setMinStars(nextStars)
                if (query.trim()) runSemanticSearch(query, { starsMin: nextStars })
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 focus:border-emerald-500/50 focus:outline-none"
            >
              <option value={0}>{t.filters.anyStars}</option>
              <option value={5000}>{t.filters.stars5k}</option>
              <option value={20000}>{t.filters.stars20k}</option>
              <option value={50000}>{t.filters.stars50k}</option>
            </select>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 focus-within:border-emerald-500/50">
              <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <select
                aria-label={t.filters.sortAria}
                value={sortBy}
                onChange={(e) => {
                  const nextSort = e.target.value as SortBy
                  setSortBy(nextSort)
                  syncUrlParams({ sort: nextSort })
                }}
                className="bg-zinc-900 text-xs text-zinc-200 focus:outline-none"
              >
                <option value="relevance">{t.filters.sortOptions.relevance}</option>
                <option value="stars_desc">{t.filters.sortOptions.stars_desc}</option>
                <option value="stars_asc">{t.filters.sortOptions.stars_asc}</option>
                <option value="forks_desc">{t.filters.sortOptions.forks_desc}</option>
                <option value="upvotes_desc">{t.filters.sortOptions.upvotes_desc}</option>
                <option value="newest">{t.filters.sortOptions.newest}</option>
                <option value="name_asc">{t.filters.sortOptions.name_asc}</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-zinc-300">
              <span>{t.filters.minSim}</span>
              <input
                type="range"
                min={50}
                max={92}
                step={2}
                value={minSimilarity}
                onChange={(e) => setMinSimilarity(Number(e.target.value))}
                onMouseUp={() => {
                  if (query.trim()) runSemanticSearch(query, { thresholdPct: minSimilarity })
                }}
                onTouchEnd={() => {
                  if (query.trim()) runSemanticSearch(query, { thresholdPct: minSimilarity })
                }}
                onKeyUp={() => {
                  if (query.trim()) runSemanticSearch(query, { thresholdPct: minSimilarity })
                }}
                className="w-20 accent-emerald-400 sm:w-24"
              />
              <span className="w-9 font-mono font-semibold text-emerald-300">
                {minSimilarity}%
              </span>
            </label>

            <button
              type="button"
              onClick={() => setAutoDiscoverGithub((prev) => !prev)}
              title={t.filters.autoDiscoverTitle}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                autoDiscoverGithub
                  ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Globe className="h-3 w-3" />
              {t.filters.autoDiscoverLabel(autoDiscoverGithub)}
            </button>
          </div>
        </section>

        {/* Configuration / Error Banners */}
        {!isSupabaseConfigured && (
          <div className="mx-auto mt-6 max-w-4xl rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-xs text-amber-200">
            {t.banners.supabaseConfigBefore}{' '}
            <code className="font-mono">VITE_SUPABASE_URL</code>{' '}
            {t.banners.supabaseConfigMiddle}{' '}
            <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code>{' '}
            {t.banners.supabaseConfigAfter}
          </div>
        )}

        {errorMsg && (
          <div className="mx-auto mt-6 flex max-w-4xl items-center justify-between gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label={t.banners.dismissErrorAria}
              className="rounded-lg p-1 text-red-300 hover:bg-red-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 2-Column Main Workspace */}
        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Main Left Column: Search Results OR Saved Collections */}
          <div className="lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-zinc-200">
                  {activeView === 'saved'
                    ? t.workspace.savedCollectionsHeading(savedItems.length)
                    : similarTarget
                      ? t.workspace.closestReposHeading(similarTarget.full_name)
                      : query.trim()
                        ? t.workspace.matchesHeading(searchMode, displayedRepos.length)
                        : t.workspace.indexedReposHeading(displayedRepos.length)}
                </h2>
                {searchTelemetry && activeView === 'search' && (
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                    {searchTelemetry.latencyMs}ms &bull;{' '}
                    {searchTelemetry.searchMode === 'hybrid'
                      ? 'pgvector + FTS RRF'
                      : searchTelemetry.searchMode === 'keyword'
                        ? 'Postgres GIN FTS'
                        : 'pgvector HNSW'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeView === 'search' && query.trim() && !similarTarget && (
                  <button
                    type="button"
                    disabled={searching}
                    onClick={() => runSemanticSearch(query, { forceGithub: true })}
                    title={t.workspace.searchGithubLiveTitle}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-200 transition-colors hover:border-cyan-400/60 hover:bg-cyan-500/20 disabled:opacity-50"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {t.workspace.searchGithubLive}
                  </button>
                )}

                {activeView === 'search' && (query.trim() || similarTarget) && (
                  <button
                    type="button"
                    onClick={() => handleCopyShareLink()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-200"
                  >
                    {linkCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {linkCopied ? t.workspace.copied : t.workspace.copyLink}
                  </button>
                )}

                {similarTarget && (
                  <button
                    type="button"
                    onClick={handleResetToCatalog}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t.workspace.clearReference}
                  </button>
                )}
              </div>
            </div>

            {/* Live GitHub Expansion / Rate-Limit Banners */}
            {activeView === 'search' &&
              searchTelemetry?.githubExpanded &&
              (searchTelemetry.newlyIndexedCount ?? 0) > 0 && (() => {
                const count = searchTelemetry.newlyIndexedCount ?? 0
                const msg = t.banners.githubExpanded(count)
                return (
                  <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-100">
                    <Globe className="h-4 w-4 shrink-0 text-cyan-300" />
                    <span>
                      {msg.before}{' '}
                      <strong className="font-semibold text-cyan-200">{count}</strong>{' '}
                      {msg.middle} <code className="font-mono">pgvector</code>:{' '}
                      <span className="font-mono text-cyan-200">
                        {searchTelemetry.newlyIndexedNames?.join(', ')}
                      </span>
                    </span>
                  </div>
                )
              })()}

            {activeView === 'search' && searchTelemetry?.githubRateLimited && (
              <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  {t.banners.githubRateLimitedBefore}{' '}
                  <code className="font-mono">pgvector</code>.
                </span>
              </div>
            )}

            {activeView === 'saved' ? (
              <Suspense
                fallback={
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-950/60 py-16 text-zinc-400">
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                    <p className="mt-3 text-sm">{t.workspace.loadingSaved}</p>
                  </div>
                }
              >
                <SavedCollectionView
                  items={sortedSavedItems}
                  onUpdateMeta={handleUpdateSavedMeta}
                  onRemove={handleToggleSave}
                  onFindSimilar={(repo) => handleFindSimilar(repo)}
                  onToggleCompare={handleToggleCompare}
                  comparedRepoIds={comparedRepoIds}
                  onExploreSearch={() => setActiveView('search')}
                />
              </Suspense>
            ) : loadingCatalog ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-950/60 py-16 text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                <p className="mt-3 text-sm">{t.workspace.loadingCatalog}</p>
              </div>
            ) : catalogRepos.length === 0 ? (
              <div className="rounded-2xl border border-emerald-500/25 bg-zinc-950/80 p-8 text-center">
                <Database className="mx-auto h-9 w-9 text-emerald-400" />
                <h3 className="mt-3 text-base font-semibold text-zinc-100">
                  {t.workspace.emptyIndexTitle}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-zinc-400">
                  {t.workspace.emptyIndexDescBefore}{' '}
                  <span className="font-mono text-emerald-300">gte-small</span>{' '}
                  {t.workspace.emptyIndexDescAfter}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleSeedCatalog}
                    disabled={seeding}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {seeding ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    {seeding ? t.workspace.seedingButton : t.workspace.seedButton}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIndexModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100 hover:border-emerald-500/40"
                  >
                    <GitBranch className="h-4 w-4" />
                    {t.workspace.indexCustomRepo}
                  </button>
                </div>
              </div>
            ) : displayedRepos.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-8 text-center sm:p-10">
                <p className="text-sm font-medium text-zinc-200">
                  {t.workspace.noMatchesTitle}
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-zinc-400">
                  {t.workspace.noMatchesDesc}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {query.trim() && (
                    <button
                      type="button"
                      disabled={searching}
                      onClick={() => runSemanticSearch(query, { forceGithub: true })}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/45 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      {t.workspace.searchGithubLive}
                    </button>
                  )}
                  {query.trim() && minSimilarity > 60 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMinSimilarity(60)
                        runSemanticSearch(query, { thresholdPct: 60 })
                      }}
                      className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                    >
                      {t.workspace.lowerThreshold}
                    </button>
                  )}
                  {(language !== 'All' || minStars > 0 || searchMode !== 'hybrid' || sortBy !== 'relevance') && (
                    <button
                      type="button"
                      onClick={() => {
                        setLanguage('All')
                        setMinStars(0)
                        setSearchMode('hybrid')
                        setSortBy('relevance')
                        syncUrlParams({ sort: 'relevance' })
                        if (query.trim()) {
                          runSemanticSearch(query, {
                            lang: 'All',
                            starsMin: 0,
                            mode: 'hybrid',
                          })
                        }
                      }}
                      className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-600"
                    >
                      {t.workspace.resetFilters}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIndexModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/40"
                  >
                    <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
                    {t.workspace.indexRepoByUrl}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {displayedRepos.map((repo) => {
                  const isCompared = compareRepos.some((r) => r.id === repo.id)
                  return (
                    <RepoCard
                      key={repo.id}
                      repo={repo}
                      isSelected={selectedRepoId === repo.id}
                      isSaved={savedIds.has(repo.id)}
                      isUpvoted={upvotedIds.has(repo.id)}
                      isCompared={isCompared}
                      compareDisabled={compareRepos.length >= 2 && !isCompared}
                      isNewlyDiscovered={newlyDiscoveredSet.has(repo.full_name)}
                      activeQuery={similarTarget ? '' : query}
                      referenceRepo={similarTarget}
                      onSelect={() => setSelectedRepoId(repo.id)}
                      onFindSimilar={handleFindSimilar}
                      onToggleSave={handleToggleSave}
                      onToggleUpvote={handleToggleUpvote}
                      onToggleCompare={handleToggleCompare}
                      onTopicClick={(topic) => runSemanticSearch(t.workspace.topicQuery(topic))}
                    />
                  )
                })}
              </div>
            )}
          </div>

          {/* Right Sticky Sidebar: Interactive Vector Radar + Realtime Pulse */}
          <aside className="space-y-4 lg:col-span-4">
            <div className="space-y-4 lg:sticky lg:top-20">
              <VectorRadar
                repos={displayedRepos}
                centerLabel={activeQueryLabel}
                isSearching={searching}
                selectedRepoId={selectedRepoId}
                comparedRepoIds={comparedRepoIds}
                newlyDiscoveredNames={newlyDiscoveredNames}
                telemetry={searchTelemetry}
                onSelectRepo={(repo) => setSelectedRepoId(repo.id)}
                onFocusCard={handleFocusCard}
                onFindSimilar={handleFindSimilar}
                onToggleCompare={handleToggleCompare}
              />

              <Suspense fallback={null}>
                <LivePulseSidebar
                  onlineCount={onlineCount}
                  recentSearches={recentSearches}
                  recentRepos={recentIndexedRepos}
                  onRunQuery={(q) => runSemanticSearch(q)}
                  onSelectRepo={(repo) => handleFindSimilar(repo)}
                />
              </Suspense>
            </div>
          </aside>
        </section>
      </main>

      {/* Persistent 1v1 Compare Tray */}
      <CompareTray
        selectedRepos={compareRepos}
        onRemove={(repoId) =>
          setCompareRepos((prev) => prev.filter((r) => r.id !== repoId))
        }
        onClear={() => {
          setCompareRepos([])
          syncUrlParams({ compare: null })
        }}
        onOpenCompare={openCompareModal}
      />

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {indexModalOpen && (
          <IndexRepoModal
            open={indexModalOpen}
            onClose={() => setIndexModalOpen(false)}
            onIndexed={(repo, similar) => {
              setCatalogRepos((prev) => [repo, ...prev.filter((r) => r.id !== repo.id)])
              setSimilarTarget(repo)
              setQuery('')
              setResults(similar.length > 0 ? similar : [repo])
              setActiveSearchQuery(null)
              setSelectedRepoId(similar[0]?.id ?? repo.id)
              setSearchTelemetry(null)
              syncUrlParams({ mode: 'similar', repo: repo.full_name })
              showToast(t.toasts.indexedIntoPgvector(repo.full_name))
            }}
          />
        )}

        {authModalOpen && (
          <AuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            onAuthenticated={() => showToast(t.toasts.authenticated)}
          />
        )}

        {compareModalOpen && (
          <CompareReposModal
            open={compareModalOpen}
            repoA={compareRepos[0] ?? null}
            repoB={compareRepos[1] ?? null}
            allRepos={allKnownRepos}
            onChangeRepoA={(nextA) => {
              const second = compareRepos[1]
              if (second) {
                const pair = normalizeComparePair(nextA, second)
                setCompareRepos(pair)
                syncUrlParams({ compare: pair })
              } else {
                setCompareRepos([nextA])
              }
            }}
            onChangeRepoB={(nextB) => {
              const first = compareRepos[0]
              if (first) {
                const pair = normalizeComparePair(first, nextB)
                setCompareRepos(pair)
                syncUrlParams({ compare: pair })
              }
            }}
            onSwap={() => {
              if (compareRepos.length === 2) {
                const pair = normalizeComparePair(compareRepos[1], compareRepos[0])
                setCompareRepos(pair)
                syncUrlParams({ compare: pair })
              }
            }}
            onClose={() => {
              setCompareModalOpen(false)
              syncUrlParams({ compare: null })
            }}
            onCopyLink={() => handleCopyShareLink(t.toasts.compareLinkCopied)}
            onTopicClick={(topic) => {
              setCompareModalOpen(false)
              syncUrlParams({ compare: null })
              runSemanticSearch(t.workspace.topicQuery(topic))
            }}
          />
        )}

        {demoQrModalOpen && (
          <DemoQrModal
            open={demoQrModalOpen}
            onlineCount={onlineCount}
            indexedCount={catalogRepos.length}
            recentRepos={recentIndexedRepos}
            onClose={() => setDemoQrModalOpen(false)}
            onOpenIndexModal={() => setIndexModalOpen(true)}
            onSelectRepo={(repo) => handleFindSimilar(repo)}
          />
        )}

        {mcpModalOpen && (
          <McpModal
            open={mcpModalOpen}
            defaultRepo={similarTarget?.full_name || results[0]?.full_name || 'midday-ai/midday'}
            defaultQuery={query || undefined}
            onClose={() => setMcpModalOpen(false)}
          />
        )}
      </Suspense>

      {/* Live Toast */}
      {toast && (
        <div
          className={`fixed right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-zinc-950/95 px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md transition-all ${
            compareRepos.length > 0 ? 'bottom-24 sm:bottom-20' : 'bottom-5'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  )
}
