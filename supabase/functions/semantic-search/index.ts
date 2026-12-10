import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { buildGitHubSearchQuery, buildRepoDocument, generateEmbedding } from '../_shared/embed.ts'

type SearchMode = 'hybrid' | 'semantic' | 'keyword'

interface GitHubRepoItem {
  full_name: string
  name?: string
  description?: string | null
  html_url: string
  homepage?: string | null
  language?: string | null
  topics?: string[]
  stargazers_count?: number
  forks_count?: number
  open_issues_count?: number
  owner?: {
    login?: string
    avatar_url?: string | null
  } | null
  license?: {
    spdx_id?: string | null
  } | null
}

interface SearchResultRow {
  full_name?: string
  description?: string
  topics?: string[]
  readme_excerpt?: string
  similarity?: number
  fts_rank?: number
  rrf_score?: number
}

function buildGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RepoRadar-Supabase-BuilderDay',
  }
  const ghToken = Deno.env.get('GITHUB_TOKEN')
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`
  }
  return headers
}

async function fetchGitHubSearchPage(
  searchQuery: string,
  headers: Record<string, string>
): Promise<{ items: GitHubRepoItem[]; rateLimited: boolean; ok: boolean }> {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(searchQuery)}&sort=stars&order=desc&per_page=6`
  const res = await fetch(url, { headers })
  if (res.status === 403 || res.status === 429) {
    return { items: [], rateLimited: true, ok: false }
  }
  if (!res.ok) {
    const body = await res.text()
    console.warn(`GitHub search API (${res.status}): ${body.slice(0, 200)}`)
    return { items: [], rateLimited: false, ok: false }
  }
  const json = await res.json()
  const items = Array.isArray(json?.items) ? (json.items as GitHubRepoItem[]) : []
  return { items, rateLimited: false, ok: true }
}

/**
 * Searches GitHub for missing repositories matching the query and indexes up to 5 with embeddings.
 */
async function discoverAndIndexGitHubRepos(
  supabase: SupabaseClient,
  query: string,
  language: string | null,
  minStars: number
): Promise<{ newlyIndexedNames: string[]; githubRateLimited: boolean }> {
  const { primary, fallback } = buildGitHubSearchQuery(query, language, minStars)
  if (!primary) {
    return { newlyIndexedNames: [], githubRateLimited: false }
  }

  const ghHeaders = buildGitHubHeaders()
  const newlyIndexedNames: string[] = []

  try {
    let searchRes = await fetchGitHubSearchPage(primary, ghHeaders)
    if (searchRes.rateLimited) {
      return { newlyIndexedNames, githubRateLimited: true }
    }

    if (searchRes.ok && searchRes.items.length === 0 && fallback && fallback !== primary) {
      searchRes = await fetchGitHubSearchPage(fallback, ghHeaders)
      if (searchRes.rateLimited) {
        return { newlyIndexedNames, githubRateLimited: true }
      }
    }

    const candidates = searchRes.items
      .filter((item) => typeof item?.full_name === 'string' && item.full_name.includes('/'))
      .slice(0, 6)

    if (candidates.length === 0) {
      return { newlyIndexedNames, githubRateLimited: false }
    }

    const candidateNames = candidates.map((item) => item.full_name)
    const { data: existingRows } = await supabase
      .from('repositories')
      .select('full_name')
      .in('full_name', candidateNames)

    const existingSet = new Set(
      (existingRows ?? []).map((row: { full_name: string }) => row.full_name.toLowerCase())
    )

    const missing = candidates
      .filter((item) => !existingSet.has(item.full_name.toLowerCase()))
      .slice(0, 5)

    for (const item of missing) {
      try {
        const fullName = item.full_name
        const [fallbackOwner = '', fallbackName = ''] = fullName.split('/')
        const owner = item.owner?.login ?? fallbackOwner
        const name = item.name ?? fallbackName
        const description = typeof item.description === 'string' ? item.description : ''
        const repoLang =
          typeof item.language === 'string' && item.language.trim() ? item.language.trim() : null
        const topics = Array.isArray(item.topics) ? item.topics.slice(0, 12) : []

        const doc = buildRepoDocument({
          full_name: fullName,
          description,
          language: repoLang,
          topics,
          readme_excerpt: '',
        })

        const repoEmbedding = await generateEmbedding(doc)

        const { error: upsertErr } = await supabase
          .from('repositories')
          .upsert(
            {
              full_name: fullName,
              owner,
              name,
              description,
              readme_excerpt: '',
              html_url: item.html_url,
              homepage_url: item.homepage || null,
              avatar_url: item.owner?.avatar_url || null,
              language: repoLang,
              topics,
              stars: item.stargazers_count ?? 0,
              forks: item.forks_count ?? 0,
              open_issues: item.open_issues_count ?? 0,
              license: item.license?.spdx_id ?? null,
              embedding: repoEmbedding,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'full_name' }
          )

        if (!upsertErr) {
          newlyIndexedNames.push(fullName)
        } else {
          console.error(`Upsert failed for ${fullName}:`, upsertErr)
        }
      } catch (itemErr) {
        console.error('Error indexing discovered repo:', itemErr)
      }
    }

    return { newlyIndexedNames, githubRateLimited: false }
  } catch (err) {
    console.warn('GitHub auto-discovery failed gracefully:', err)
    return { newlyIndexedNames, githubRateLimited: false }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const startedAt = performance.now()

  try {
    const body = await req.json()
    const query = typeof body.query === 'string' ? body.query.trim() : ''
    const matchThreshold =
      typeof body.matchThreshold === 'number' && Number.isFinite(body.matchThreshold)
        ? Math.max(0.05, Math.min(0.95, body.matchThreshold))
        : 0.25
    const matchCount =
      typeof body.matchCount === 'number' && Number.isFinite(body.matchCount)
        ? Math.max(1, Math.min(40, Math.floor(body.matchCount)))
        : 24
    const language =
      typeof body.language === 'string' && body.language.trim() ? body.language.trim() : null
    const minStars =
      typeof body.minStars === 'number' && Number.isFinite(body.minStars) && body.minStars > 0
        ? Math.floor(body.minStars)
        : 0
    const searchMode: SearchMode =
      body.searchMode === 'semantic' || body.searchMode === 'keyword' || body.searchMode === 'hybrid'
        ? body.searchMode
        : 'hybrid'
    const logSearch = body.logSearch !== false
    const forceGithub = body.forceGithub === true
    const shouldAutoDiscover =
      body.discoverGithub === true ? true : body.discoverGithub !== false && logSearch

    if (!query || query.length < 2) {
      return jsonResponse({ error: 'Please provide a search description (at least 2 characters).' }, 400)
    }

    const embedStart = performance.now()
    const embedding = await generateEmbedding(query)
    const embedLatencyMs = Math.round(performance.now() - embedStart)
    const queryVectorPreview = embedding.slice(0, 8).map((n) => Number(n.toFixed(4)))

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, serviceRoleKey)

    const dbStart = performance.now()
    const { data, error } = await supabase.rpc('hybrid_search_repositories', {
      query_text: query,
      query_embedding: embedding,
      match_threshold: matchThreshold,
      match_count: matchCount,
      filter_language: language,
      min_stars: minStars,
      search_mode: searchMode,
      rrf_k: 50,
    })
    let dbLatencyMs = Math.round(performance.now() - dbStart)

    if (error) {
      console.error('hybrid_search_repositories error:', error)
      return jsonResponse({ error: error.message }, 500)
    }

    let results = (data ?? []) as SearchResultRow[]
    const queryTokens = buildGitHubSearchQuery(query)
      .primary.split(/\s+/)
      .filter((t) => t.length >= 2)
    const hasFtsHit = results.some((r) => {
      if ((r.fts_rank ?? 0) <= 0) return false
      if (queryTokens.length === 0) return true
      const haystack = `${r.full_name ?? ''} ${r.description ?? ''} ${(r.topics ?? []).join(' ')} ${r.readme_excerpt ?? ''}`.toLowerCase()
      return queryTokens.every((tok) => haystack.includes(tok))
    })
    const topSim = results[0]?.similarity ?? 0

    let newlyIndexedNames: string[] = []
    let githubRateLimited = false

    const shouldTriggerDiscovery =
      forceGithub ||
      (shouldAutoDiscover &&
        (results.length < 3 ||
          (!hasFtsHit && topSim < 0.86) ||
          (searchMode === 'keyword' && results.length === 0)))

    if (shouldTriggerDiscovery) {
      const discovery = await discoverAndIndexGitHubRepos(supabase, query, language, minStars)
      newlyIndexedNames = discovery.newlyIndexedNames
      githubRateLimited = discovery.githubRateLimited

      if (newlyIndexedNames.length > 0 || forceGithub) {
        const effectiveThreshold =
          searchMode === 'keyword' ? matchThreshold : Math.min(matchThreshold, 0.52)
        const rerunStart = performance.now()
        const { data: refreshedData, error: rerunError } = await supabase.rpc(
          'hybrid_search_repositories',
          {
            query_text: query,
            query_embedding: embedding,
            match_threshold: effectiveThreshold,
            match_count: matchCount,
            filter_language: language,
            min_stars: minStars,
            search_mode: searchMode,
            rrf_k: 50,
          }
        )
        dbLatencyMs += Math.round(performance.now() - rerunStart)

        if (!rerunError && refreshedData) {
          results = refreshedData as SearchResultRow[]
        } else if (rerunError) {
          console.error('hybrid_search_repositories rerun error:', rerunError)
        }
      }
    }

    // Prune weak semantic tail so only genuinely related repositories are returned
    if (results.length > 0 && searchMode !== 'keyword') {
      const newlySet = new Set(newlyIndexedNames.map((n) => n.toLowerCase()))
      const maxSim = Math.max(...results.map((r) => r.similarity ?? 0))
      const strongFloor = Math.max(matchThreshold, Math.min(0.82, maxSim - 0.055), 0.76)

      const queryWordSet = new Set(queryTokens.map((t) => t.toLowerCase()))
      const hasTokenOverlap = (r: SearchResultRow): boolean => {
        if ((r.fts_rank ?? 0) > 0) return true
        if (queryWordSet.size === 0) return false
        const hay = `${r.full_name ?? ''} ${(r as { description?: string }).description ?? ''} ${((r as { topics?: string[] }).topics ?? []).join(' ')}`.toLowerCase()
        for (const tok of queryWordSet) {
          if (tok.length >= 3 && hay.includes(tok)) return true
        }
        return false
      }

      const relevant = results.filter((r) => {
        const sim = r.similarity ?? 0
        const hasKw = hasTokenOverlap(r)
        const isFresh = newlySet.has((r.full_name ?? '').toLowerCase())
        if (hasKw && sim >= Math.max(0.68, matchThreshold - 0.06)) return true
        if (isFresh && sim >= 0.72) return true
        return sim >= strongFloor
      })

      results = relevant.slice(0, matchCount)
    }

    const top = results[0] ?? null

    // Record live search pulse (non-blocking best-effort) unless explicitly suppressed (e.g., auto-showcase)
    if (logSearch) {
      const { error: logErr } = await supabase.from('search_logs').insert({
        query: query.slice(0, 200),
        result_count: results.length,
        top_match_name: top?.full_name ?? null,
        top_similarity: top?.similarity ?? null,
      })
      if (logErr) {
        console.warn('search_logs insert warning:', logErr.message)
      }
    }

    const latencyMs = Math.round(performance.now() - startedAt)

    return jsonResponse({
      query,
      searchMode,
      results,
      latencyMs,
      embedLatencyMs,
      dbLatencyMs,
      model: 'Supabase/gte-small',
      dimensions: embedding.length,
      queryVectorPreview,
      githubExpanded: newlyIndexedNames.length > 0,
      newlyIndexedCount: newlyIndexedNames.length,
      newlyIndexedNames,
      githubRateLimited,
    })
  } catch (err) {
    console.error('semantic-search error:', err)
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected search error' },
      500
    )
  }
})
