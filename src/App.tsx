import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  Bookmark,
  Check,
  Database,
  GitBranch,
  GitCompareArrows,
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
import type { ActiveView, Repository, SearchLog } from './types'
import { VectorRadar } from './components/VectorRadar'
import { RepoCard } from './components/RepoCard'
import { IndexRepoModal } from './components/IndexRepoModal'
import { AuthModal } from './components/AuthModal'
import { LivePulseSidebar } from './components/LivePulseSidebar'
import { CompareReposModal } from './components/CompareReposModal'
import { CompareTray } from './components/CompareTray'
import { DemoQrModal } from './components/DemoQrModal'

const SHOWCASE_QUERY =
  'Postgres vector search, realtime sync, and open source backend platform'

const EXAMPLE_QUERIES = [
  'Next.js SaaS starter with Stripe billing, auth, and multi-tenant workspaces',
  'Interactive node graph editor or collaborative whiteboard canvas in React',
  'AI agent workflow engine with tool calling, RAG, and browser automation',
  'Postgres vector search, realtime sync, and open source backend platform',
  'Cross-platform mobile framework or embedded fast analytics database',
  'Kubernetes observability dashboard, metrics, or automated security scanner',
]

const REPO_COLUMNS =
  'id, full_name, owner, name, description, readme_excerpt, html_url, homepage_url, avatar_url, language, topics, stars, forks, open_issues, license, upvotes_count, created_at'

function normalizeComparePair(
  repoA: Repository,
  repoB: Repository
): [Repository, Repository] {
  return [repoA, repoB]
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [activeView, setActiveView] = useState<ActiveView>('search')

  // Search state
  const [query, setQuery] = useState('')
  const [activeQueryLabel, setActiveQueryLabel] = useState('Featured Catalog')
  const [similarTarget, setSimilarTarget] = useState<Repository | null>(null)
  const [language, setLanguage] = useState('All')
  const [minSimilarity, setMinSimilarity] = useState(72)
  const [minStars, setMinStars] = useState(0)

  // Data state
  const [catalogRepos, setCatalogRepos] = useState<Repository[]>([])
  const [results, setResults] = useState<Repository[]>([])
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [savedRepos, setSavedRepos] = useState<Repository[]>([])
  const [upvotedIds, setUpvotedIds] = useState<Set<string>>(new Set())
  const [recentSearches, setRecentSearches] = useState<SearchLog[]>([])
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null)
  const [compareRepos, setCompareRepos] = useState<Repository[]>([])

  // Status & Realtime
  const [loadingCatalog, setLoadingCatalog] = useState(isSupabaseConfigured)
  const [searching, setSearching] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [onlineCount, setOnlineCount] = useState(1)
  const [toast, setToast] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [linkCopied, setLinkCopied] = useState(false)

  // Modals
  const [indexModalOpen, setIndexModalOpen] = useState(false)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [compareModalOpen, setCompareModalOpen] = useState(false)
  const [demoQrModalOpen, setDemoQrModalOpen] = useState(false)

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
      lang?: string
      minSim?: number
      minStars?: number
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
      } else if (patch.mode === 'similar' && patch.repo) {
        params.delete('q')
        params.delete('lang')
        params.delete('minSim')
        params.delete('minStars')
        params.set('repo', patch.repo)
      } else if (patch.mode === 'search' && patch.q?.trim()) {
        params.delete('repo')
        params.set('q', patch.q.trim())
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
        showToast(customMessage || 'Shareable radar link copied!')
      } catch {
        showToast('Copy the URL directly from your browser address bar.')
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
        .limit(200),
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

  // Load user's saved repos & upvotes
  const loadUserInteractions = useCallback(async (uid: string) => {
    if (!isSupabaseConfigured) return
    const [savedRes, upvotesRes] = await Promise.all([
      supabase
        .from('saved_repositories')
        .select(`repository_id, repositories(${REPO_COLUMNS})`)
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
      supabase.from('repo_upvotes').select('repository_id').eq('user_id', uid),
    ])

    if (savedRes.data) {
      const ids = new Set<string>()
      const repos: Repository[] = []
      for (const row of savedRes.data as unknown as Array<{
        repository_id: string
        repositories: Repository | null
      }>) {
        ids.add(row.repository_id)
        if (row.repositories) repos.push(row.repositories)
      }
      setSavedIds(ids)
      setSavedRepos(repos)
    }

    if (upvotesRes.data) {
      setUpvotedIds(new Set(upvotesRes.data.map((r) => r.repository_id)))
    }
  }, [])

  // Semantic search via Supabase Edge Function (native gte-small + pgvector)
  const runSemanticSearch = useCallback(
    async (
      searchText: string,
      opts?: {
        lang?: string
        thresholdPct?: number
        starsMin?: number
        logSearch?: boolean
        skipUrlSync?: boolean
      }
    ) => {
      const cleaned = searchText.trim()
      if (!cleaned) return
      if (!isSupabaseConfigured) {
        setErrorMsg('Supabase environment variables are not configured yet.')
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

      if (!opts?.skipUrlSync) {
        syncUrlParams({
          mode: 'search',
          q: cleaned,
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
            logSearch: opts?.logSearch ?? true,
          },
        })

        if (error) throw new Error(error.message)
        if (data?.error) throw new Error(data.error)

        const matched = (data.results ?? []) as Repository[]
        setResults(matched)
        setLatencyMs(data.latencyMs ?? null)
        setActiveQueryLabel(`"${cleaned}"`)
        setSelectedRepoId(matched[0]?.id ?? null)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Semantic search failed')
      } finally {
        setSearching(false)
      }
    },
    [language, minSimilarity, minStars, syncUrlParams]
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
        setResults(matched)
        setLatencyMs(Math.round(performance.now() - started))
        setActiveQueryLabel(`Similar to ${repo.full_name}`)
        setSelectedRepoId(matched[0]?.id ?? null)
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Could not compute similar repositories'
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
        setSavedRepos([])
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
        const langParam = params.get('lang')
        const minSimParam = Number(params.get('minSim'))
        const minStarsParam = Number(params.get('minStars'))

        const [reposRes, logsRes] = await Promise.all([
          supabase
            .from('repositories')
            .select(REPO_COLUMNS)
            .order('stars', { ascending: false })
            .limit(200),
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
          const safeLang = langParam?.trim() || 'All'
          const safeMinSim =
            Number.isFinite(minSimParam) && minSimParam >= 50 && minSimParam <= 92
              ? Math.round(minSimParam)
              : 72
          const safeMinStars =
            Number.isFinite(minStarsParam) && minStarsParam > 0
              ? Math.floor(minStarsParam)
              : 0

          setLanguage(safeLang)
          setMinSimilarity(safeMinSim)
          setMinStars(safeMinStars)
          await runSemanticSearch(qParam, {
            lang: safeLang,
            thresholdPct: safeMinSim,
            starsMin: safeMinStars,
            logSearch: false,
            skipUrlSync: true,
          })
          return
        }

        // First-3-Seconds "Wow" Showcase on fresh arrival
        await runSemanticSearch(SHOWCASE_QUERY, {
          lang: 'All',
          thresholdPct: 72,
          starsMin: 0,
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
          showToast(`Live indexed: ${newRepo.full_name}`)
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'repositories' },
        (payload) => {
          const updated = payload.new as Repository
          const patch = (list: Repository[]) =>
            list.map((r) =>
              r.id === updated.id
                ? { ...r, upvotes_count: updated.upvotes_count, stars: updated.stars }
                : r
            )
          setCatalogRepos(patch)
          setResults(patch)
          setSavedRepos(patch)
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
      showToast('Signed in instantly as Guest (Supabase Auth + RLS)')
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
          setSavedRepos((prev) => prev.filter((r) => r.id !== repo.id))
          showToast(`Removed ${repo.full_name} from Saved`)
        }
      } else {
        const { error } = await supabase.from('saved_repositories').insert({
          user_id: activeUser.id,
          repository_id: repo.id,
          collection_name: 'Saved',
        })
        if (!error) {
          setSavedIds((prev) => new Set(prev).add(repo.id))
          setSavedRepos((prev) => [repo, ...prev.filter((r) => r.id !== repo.id)])
          showToast(`Saved ${repo.full_name} to your collection`)
        }
      }
    },
    [ensureSession, savedIds, showToast]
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
      showToast(`Seeded ${data.seeded} repositories with native gte-small vectors!`)
      await reloadCatalog()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not seed catalog')
    } finally {
      setSeeding(false)
    }
  }, [reloadCatalog, showToast])

  const handleResetToCatalog = useCallback(() => {
    setActiveView('search')
    setQuery('')
    setSimilarTarget(null)
    setActiveQueryLabel('Featured Catalog')
    setLatencyMs(null)
    setErrorMsg(null)
    setResults(catalogRepos)
    setSelectedRepoId(catalogRepos[0]?.id ?? null)
    syncUrlParams({ mode: 'clear' })
  }, [catalogRepos, syncUrlParams])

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
            showToast(`Ready to compare ${next[0].name} vs ${next[1].name}`)
          }
          return next
        }
        showToast(`Swapped 2nd compare slot to ${repo.name}`)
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
    if (activeView === 'saved') return savedRepos
    if (!similarTarget && !query.trim()) {
      return catalogRepos.filter((r) => {
        if (language !== 'All' && (r.language ?? '').toLowerCase() !== language.toLowerCase()) {
          return false
        }
        if (minStars > 0 && r.stars < minStars) return false
        return true
      })
    }
    return results
  }, [activeView, savedRepos, similarTarget, query, catalogRepos, language, minStars, results])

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
    for (const r of savedRepos) map.set(r.id, r)
    for (const r of compareRepos) map.set(r.id, r)
    return Array.from(map.values())
  }, [catalogRepos, results, savedRepos, compareRepos])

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
      showToast('Need at least 2 indexed repositories to compare.')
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
                Semantic GitHub Discovery &bull; Supabase Edge AI
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={openCompareModal}
              title="Compare 2 repositories side by side in vector space"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors sm:px-3 ${
                compareRepos.length > 0
                  ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200 hover:border-cyan-400/70'
                  : 'border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Compare</span>
              {compareRepos.length > 0 && (
                <span className="rounded-md bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                  {compareRepos.length}/2
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDemoQrModalOpen(true)}
              title="Open Live Demo QR Code for attendees & mobile"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-200 sm:px-3"
            >
              <QrCode className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden md:inline">QR Demo</span>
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
              <span className="hidden sm:inline">Saved</span>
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
              <span className="hidden sm:inline">Index Repo</span>
              <span className="sm:hidden">Index</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => supabase.auth.signOut()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-2 text-xs text-zinc-300 hover:border-zinc-700 sm:px-3"
                title={user.email || 'Guest session'}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="hidden max-w-[100px] truncate lg:inline">
                  {user.is_anonymous ? 'Guest' : user.email?.split('@')[0]}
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
                <span className="hidden sm:inline">Sign In</span>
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
              {catalogRepos.length} GitHub repos indexed in{' '}
              <span className="font-mono font-semibold">pgvector (384d)</span>
            </span>
            <span className="text-emerald-500/50">&bull;</span>
            <span className="font-mono">Supabase.ai gte-small</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-zinc-50 sm:text-5xl">
            Find GitHub repos by{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
              what they actually do
            </span>
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-zinc-400 sm:text-base">
            Describe the architecture, stack, or problem in plain language. RepoRadar embeds your
            intent inside Supabase Edge Functions and ranks matching repositories by real cosine
            similarity.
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
                  placeholder="e.g. Next.js SaaS starter with Stripe payments, auth, and Postgres..."
                  className="w-full bg-transparent py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none sm:text-base"
                />
                {!query && (
                  <kbd
                    title="Press / anywhere to focus search"
                    className="hidden shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline-block"
                  >
                    /
                  </kbd>
                )}
                {query && (
                  <button
                    type="button"
                    onClick={handleResetToCatalog}
                    aria-label="Clear search query"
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
                Search Vectors
              </button>
            </div>
          </form>

          {/* Clickable Example Prompts */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            {EXAMPLE_QUERIES.map((example) => (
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

          {/* Hybrid Filters Row */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 text-zinc-400">
              <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-medium text-zinc-300">Hybrid Filters:</span>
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
                  {lang === 'All' ? 'All Languages' : lang}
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
              <option value={0}>Any Stars</option>
              <option value={5000}>5k+ Stars</option>
              <option value={20000}>20k+ Stars</option>
              <option value={50000}>50k+ Stars</option>
            </select>

            <label className="flex items-center gap-2 text-zinc-300">
              <span>Min Similarity:</span>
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
                className="w-24 accent-emerald-400"
              />
              <span className="w-9 font-mono font-semibold text-emerald-300">
                {minSimilarity}%
              </span>
            </label>
          </div>
        </section>

        {/* Configuration / Error Banners */}
        {!isSupabaseConfigured && (
          <div className="mx-auto mt-6 max-w-4xl rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-xs text-amber-200">
            Connect <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
            <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> to activate live
            pgvector search.
          </div>
        )}

        {errorMsg && (
          <div className="mx-auto mt-6 flex max-w-4xl items-center justify-between gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Dismiss error"
              className="rounded-lg p-1 text-red-300 hover:bg-red-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 2-Column Main Workspace */}
        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Results List */}
          <div className="lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-zinc-200">
                  {activeView === 'saved'
                    ? `Your Saved Collection (${savedRepos.length})`
                    : similarTarget
                      ? `Closest Repositories to ${similarTarget.full_name}`
                      : query.trim()
                        ? `Semantic Matches (${displayedRepos.length})`
                        : `Indexed Repositories (${displayedRepos.length})`}
                </h2>
                {latencyMs !== null && activeView === 'search' && (
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                    {latencyMs}ms &bull; pgvector HNSW
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
                    {linkCopied ? 'Copied!' : 'Copy Link'}
                  </button>
                )}

                {similarTarget && (
                  <button
                    type="button"
                    onClick={handleResetToCatalog}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear reference
                  </button>
                )}
              </div>
            </div>

            {loadingCatalog ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-950/60 py-16 text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                <p className="mt-3 text-sm">Loading indexed GitHub repositories...</p>
              </div>
            ) : catalogRepos.length === 0 && activeView === 'search' ? (
              <div className="rounded-2xl border border-emerald-500/25 bg-zinc-950/80 p-8 text-center">
                <Database className="mx-auto h-9 w-9 text-emerald-400" />
                <h3 className="mt-3 text-base font-semibold text-zinc-100">
                  Vector index is ready to populate
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-zinc-400">
                  Seed 60 curated open-source repositories with native{' '}
                  <span className="font-mono text-emerald-300">gte-small</span> embeddings or index
                  any public GitHub repository live.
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
                    {seeding ? 'Generating 384d embeddings...' : 'Seed Real Repos'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIndexModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100 hover:border-emerald-500/40"
                  >
                    <GitBranch className="h-4 w-4" />
                    Index Custom Repo
                  </button>
                </div>
              </div>
            ) : displayedRepos.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-8 text-center sm:p-10">
                <p className="text-sm font-medium text-zinc-200">
                  {activeView === 'saved'
                    ? 'You have not saved any repositories yet.'
                    : 'No repositories matched above that similarity threshold.'}
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-zinc-400">
                  {activeView === 'saved'
                    ? 'Click Save on any repository card to store it in your personal Supabase collection.'
                    : 'Try lowering the Min Similarity slider, clearing filters, or indexing a new GitHub repo live.'}
                </p>
                {activeView === 'search' && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {query.trim() && minSimilarity > 60 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMinSimilarity(60)
                          runSemanticSearch(query, { thresholdPct: 60 })
                        }}
                        className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                      >
                        Lower threshold to 60%
                      </button>
                    )}
                    {(language !== 'All' || minStars > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setLanguage('All')
                          setMinStars(0)
                          if (query.trim()) {
                            runSemanticSearch(query, { lang: 'All', starsMin: 0 })
                          }
                        }}
                        className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-600"
                      >
                        Reset filters
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIndexModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/40"
                    >
                      <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
                      Index repo from GitHub
                    </button>
                  </div>
                )}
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
                      activeQuery={similarTarget ? '' : query}
                      referenceRepo={similarTarget}
                      onSelect={() => setSelectedRepoId(repo.id)}
                      onFindSimilar={handleFindSimilar}
                      onToggleSave={handleToggleSave}
                      onToggleUpvote={handleToggleUpvote}
                      onToggleCompare={handleToggleCompare}
                      onTopicClick={(topic) => runSemanticSearch(`repositories for ${topic}`)}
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
                onSelectRepo={(repo) => setSelectedRepoId(repo.id)}
              />

              <LivePulseSidebar
                onlineCount={onlineCount}
                recentSearches={recentSearches}
                recentRepos={recentIndexedRepos}
                onRunQuery={(q) => runSemanticSearch(q)}
                onSelectRepo={(repo) => handleFindSimilar(repo)}
              />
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

      {/* Modals */}
      <IndexRepoModal
        open={indexModalOpen}
        onClose={() => setIndexModalOpen(false)}
        onIndexed={(repo, similar) => {
          setCatalogRepos((prev) => [repo, ...prev.filter((r) => r.id !== repo.id)])
          setSimilarTarget(repo)
          setQuery('')
          setResults(similar.length > 0 ? similar : [repo])
          setActiveQueryLabel(`Similar to ${repo.full_name}`)
          setSelectedRepoId(similar[0]?.id ?? repo.id)
          syncUrlParams({ mode: 'similar', repo: repo.full_name })
          showToast(`Indexed ${repo.full_name} into pgvector!`)
        }}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={() => showToast('Authenticated with Supabase Auth!')}
      />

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
        onCopyLink={() => handleCopyShareLink('Shareable 1v1 comparison link copied!')}
        onTopicClick={(topic) => {
          setCompareModalOpen(false)
          syncUrlParams({ compare: null })
          runSemanticSearch(`repositories for ${topic}`)
        }}
      />

      <DemoQrModal
        open={demoQrModalOpen}
        onlineCount={onlineCount}
        indexedCount={catalogRepos.length}
        recentRepos={recentIndexedRepos}
        onClose={() => setDemoQrModalOpen(false)}
        onOpenIndexModal={() => setIndexModalOpen(true)}
        onSelectRepo={(repo) => handleFindSimilar(repo)}
      />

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
