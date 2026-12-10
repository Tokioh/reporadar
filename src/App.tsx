import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  Bookmark,
  Database,
  GitBranch,
  Loader2,
  LogIn,
  LogOut,
  Plus,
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

const EXAMPLE_QUERIES = [
  'Next.js SaaS starter with Stripe billing, auth, and multi-tenant workspaces',
  'Interactive node graph editor or collaborative whiteboard canvas in React',
  'AI agent workflow engine with tool calling, RAG, and browser automation',
  'Postgres vector search, realtime sync, and open source backend platform',
  'Ultrafast edge API web framework in TypeScript or Rust',
]

const LANGUAGES = ['All', 'TypeScript', 'Python', 'Rust', 'Go', 'JavaScript', 'C', 'Zig', 'Elixir']

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [activeView, setActiveView] = useState<ActiveView>('search')

  // Search state
  const [query, setQuery] = useState('')
  const [activeQueryLabel, setActiveQueryLabel] = useState('Featured Catalog')
  const [similarTarget, setSimilarTarget] = useState<Repository | null>(null)
  const [language, setLanguage] = useState('All')
  const [minSimilarity, setMinSimilarity] = useState(30)
  const [minStars, setMinStars] = useState(0)

  // Data state
  const [catalogRepos, setCatalogRepos] = useState<Repository[]>([])
  const [results, setResults] = useState<Repository[]>([])
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [savedRepos, setSavedRepos] = useState<Repository[]>([])
  const [upvotedIds, setUpvotedIds] = useState<Set<string>>(new Set())
  const [recentSearches, setRecentSearches] = useState<SearchLog[]>([])
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null)

  // Status & Realtime
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [searching, setSearching] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [onlineCount, setOnlineCount] = useState(1)
  const [toast, setToast] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Modals
  const [indexModalOpen, setIndexModalOpen] = useState(false)
  const [authModalOpen, setAuthModalOpen] = useState(false)

  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200)
  }, [])

  // Load initial catalog + search pulse
  const loadInitialData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoadingCatalog(false)
      return
    }
    setLoadingCatalog(true)
    try {
      const [reposRes, logsRes] = await Promise.all([
        supabase
          .from('repositories')
          .select(
            'id, full_name, owner, name, description, readme_excerpt, html_url, homepage_url, avatar_url, language, topics, stars, forks, open_issues, license, upvotes_count, created_at'
          )
          .order('stars', { ascending: false })
          .limit(40),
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
    } finally {
      setLoadingCatalog(false)
    }
  }, [])

  // Load user's saved repos & upvotes
  const loadUserInteractions = useCallback(async (uid: string) => {
    if (!isSupabaseConfigured) return
    const [savedRes, upvotesRes] = await Promise.all([
      supabase
        .from('saved_repositories')
        .select(
          'repository_id, repositories(id, full_name, owner, name, description, readme_excerpt, html_url, homepage_url, avatar_url, language, topics, stars, forks, open_issues, license, upvotes_count, created_at)'
        )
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

  // Initial load + Supabase Realtime subscriptions (Presence + Postgres Changes)
  useEffect(() => {
    loadInitialData()
    if (!isSupabaseConfigured) return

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
      supabase.removeChannel(channel)
    }
  }, [loadInitialData, showToast])

  // Semantic search via Supabase Edge Function (native gte-small + pgvector)
  const runSemanticSearch = useCallback(
    async (
      searchText: string,
      opts?: { lang?: string; thresholdPct?: number; starsMin?: number }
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

      try {
        const { data, error } = await supabase.functions.invoke('semantic-search', {
          body: {
            query: cleaned,
            matchThreshold: thresholdPct / 100,
            matchCount: 24,
            language: langValue === 'All' ? null : langValue,
            minStars: starsMin,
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
    [language, minSimilarity, minStars]
  )

  // Repo-to-repo similarity search via Postgres pgvector RPC
  const handleFindSimilar = useCallback(async (repo: Repository) => {
    setActiveView('search')
    setSearching(true)
    setErrorMsg(null)
    setSimilarTarget(repo)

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
      setErrorMsg(err instanceof Error ? err.message : 'Could not compute similar repositories')
    } finally {
      setSearching(false)
    }
  }, [])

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
      await loadInitialData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not seed catalog')
    } finally {
      setSeeding(false)
    }
  }, [loadInitialData, showToast])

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

  return (
    <div className="min-h-screen bg-[#070b0a] bg-radar-grid text-zinc-100">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#070b0a]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setActiveView('search')
              setQuery('')
              setSimilarTarget(null)
              setActiveQueryLabel('Featured Catalog')
              setLatencyMs(null)
              setResults(catalogRepos)
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_20px_-4px_rgba(62,207,142,0.5)]">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-zinc-50">RepoRadar</span>
                <span className="hidden rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 sm:inline-block">
                  pgvector
                </span>
              </div>
              <p className="hidden text-[11px] text-zinc-400 sm:block">
                Semantic GitHub Discovery &bull; Supabase Edge AI
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveView(activeView === 'saved' ? 'search' : 'saved')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Index Repo
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => supabase.auth.signOut()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-xs text-zinc-300 hover:border-zinc-700"
                title={user.email || 'Guest session'}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="hidden max-w-[110px] truncate sm:inline">
                  {user.is_anonymous ? 'Guest' : user.email?.split('@')[0]}
                </span>
                <LogOut className="h-3.5 w-3.5 text-zinc-400" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-emerald-500/40"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6">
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
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Next.js SaaS starter with Stripe payments, auth, and Postgres..."
                  className="w-full bg-transparent py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none sm:text-base"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('')
                      setSimilarTarget(null)
                      setActiveQueryLabel('Featured Catalog')
                      setLatencyMs(null)
                      setResults(catalogRepos)
                    }}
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
                className="rounded-full border border-zinc-800/90 bg-zinc-900/60 px-3 py-1 text-xs text-zinc-400 transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200"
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
              {LANGUAGES.map((lang) => (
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
                min={15}
                max={80}
                step={5}
                value={minSimilarity}
                onChange={(e) => setMinSimilarity(Number(e.target.value))}
                onMouseUp={() => {
                  if (query.trim()) runSemanticSearch(query, { thresholdPct: minSimilarity })
                }}
                onTouchEnd={() => {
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
          <div className="mx-auto mt-6 max-w-4xl rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {errorMsg}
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

              {similarTarget && (
                <button
                  type="button"
                  onClick={() => {
                    setSimilarTarget(null)
                    setActiveQueryLabel('Featured Catalog')
                    setLatencyMs(null)
                    setResults(catalogRepos)
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear reference
                </button>
              )}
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
                  Seed 36 curated open-source repositories with native{' '}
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
                    {seeding ? 'Generating 384d embeddings...' : 'Seed 36 Real Repos'}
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
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-10 text-center">
                <p className="text-sm font-medium text-zinc-200">
                  {activeView === 'saved'
                    ? 'You have not saved any repositories yet.'
                    : 'No repositories matched above that similarity threshold.'}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  {activeView === 'saved'
                    ? 'Click Save on any repository card to store it in your personal Supabase collection.'
                    : 'Try lowering the Min Similarity slider, clearing filters, or indexing a new GitHub repo live.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {displayedRepos.map((repo) => (
                  <RepoCard
                    key={repo.id}
                    repo={repo}
                    isSelected={selectedRepoId === repo.id}
                    isSaved={savedIds.has(repo.id)}
                    isUpvoted={upvotedIds.has(repo.id)}
                    onSelect={() => setSelectedRepoId(repo.id)}
                    onFindSimilar={handleFindSimilar}
                    onToggleSave={handleToggleSave}
                    onToggleUpvote={handleToggleUpvote}
                    onTopicClick={(topic) => runSemanticSearch(`repositories for ${topic}`)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Right Sticky Sidebar: Interactive Vector Radar + Realtime Pulse */}
          <aside className="space-y-4 lg:col-span-4">
            <div className="sticky top-20 space-y-4">
              <VectorRadar
                repos={displayedRepos}
                centerLabel={activeQueryLabel}
                isSearching={searching}
                selectedRepoId={selectedRepoId}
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

      {/* Modals */}
      <IndexRepoModal
        open={indexModalOpen}
        onClose={() => setIndexModalOpen(false)}
        onIndexed={(repo, similar) => {
          setCatalogRepos((prev) => [repo, ...prev.filter((r) => r.id !== repo.id)])
          setSimilarTarget(repo)
          setResults(similar.length > 0 ? similar : [repo])
          setActiveQueryLabel(`Similar to ${repo.full_name}`)
          setSelectedRepoId(similar[0]?.id ?? repo.id)
          showToast(`Indexed ${repo.full_name} into pgvector!`)
        }}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={() => showToast('Authenticated with Supabase Auth!')}
      />

      {/* Live Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-zinc-950/95 px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  )
}
