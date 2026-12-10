import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import {
  buildRepoDocument,
  cleanMarkdownExcerpt,
  generateEmbedding,
  parseGitHubRepoInput,
} from '../_shared/embed.ts'

const REPO_COLUMNS =
  'id, full_name, owner, name, description, readme_excerpt, html_url, homepage_url, avatar_url, language, topics, stars, forks, open_issues, license, upvotes_count, created_at'
const CACHE_TTL_MS = 15 * 60 * 1000

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const startedAt = performance.now()

  try {
    const body = await req.json()
    const rawInput = typeof body.repoUrl === 'string' ? body.repoUrl : ''
    const forceRefresh = body.forceRefresh === true
    const parsed = parseGitHubRepoInput(rawInput)

    if (!parsed) {
      return jsonResponse(
        { error: 'Enter a valid GitHub URL or owner/repo (e.g. supabase/supabase).' },
        400
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? serviceRoleKey
    const adminClient = createClient(supabaseUrl, serviceRoleKey)

    const escapedFullName = `${parsed.owner}/${parsed.name}`.replace(/[%_\\]/g, '\\$&')
    const { data: existing } = await adminClient
      .from('repositories')
      .select(`${REPO_COLUMNS}, updated_at`)
      .ilike('full_name', escapedFullName)
      .maybeSingle()

    if (
      existing &&
      !forceRefresh &&
      existing.updated_at &&
      Date.now() - new Date(existing.updated_at).getTime() < CACHE_TTL_MS
    ) {
      const { data: similar } = await adminClient.rpc('find_similar_repositories', {
        target_repo_id: existing.id,
        match_count: 8,
      })

      const { updated_at: _updatedAt, ...cachedRepo } = existing
      const latencyMs = Math.round(performance.now() - startedAt)

      return jsonResponse({
        repository: cachedRepo,
        similar: similar ?? [],
        latencyMs,
        model: 'Supabase/gte-small',
        cached: true,
      })
    }

    const ghHeaders: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'RepoRadar-Supabase-BuilderDay',
    }
    const ghToken = Deno.env.get('GITHUB_TOKEN')
    if (ghToken) {
      ghHeaders.Authorization = `Bearer ${ghToken}`
    }

    // 1. Fetch repository metadata from GitHub
    const repoRes = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.name}`, {
      headers: ghHeaders,
    })

    if (repoRes.status === 403 || repoRes.status === 429) {
      if (existing) {
        const { data: similar } = await adminClient.rpc('find_similar_repositories', {
          target_repo_id: existing.id,
          match_count: 8,
        })

        const { updated_at: _updatedAt, ...cachedRepo } = existing
        const latencyMs = Math.round(performance.now() - startedAt)

        return jsonResponse({
          repository: cachedRepo,
          similar: similar ?? [],
          latencyMs,
          model: 'Supabase/gte-small',
          cached: true,
          rateLimitedFallback: true,
        })
      }

      return jsonResponse(
        {
          error:
            'GitHub API rate limit reached temporarily. Try again in a minute or explore already indexed repos.',
        },
        429
      )
    }

    if (repoRes.status === 404) {
      return jsonResponse(
        { error: `Repository "${parsed.owner}/${parsed.name}" was not found or is private.` },
        404
      )
    }
    if (!repoRes.ok) {
      const errText = await repoRes.text()
      return jsonResponse(
        { error: `GitHub API error (${repoRes.status}): ${errText.slice(0, 200)}` },
        502
      )
    }

    const ghRepo = await repoRes.json()

    // 2. Fetch README excerpt (optional, best-effort)
    let readmeExcerpt = ''
    try {
      const readmeRes = await fetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.name}/readme`,
        {
          headers: {
            ...ghHeaders,
            Accept: 'application/vnd.github.raw+json',
          },
        }
      )
      if (readmeRes.ok) {
        const rawMd = await readmeRes.text()
        readmeExcerpt = cleanMarkdownExcerpt(rawMd)
      }
    } catch {
      // Proceed with metadata even if README is absent
    }

    // Extract optional authenticated user id for indexed_by attribution
    let indexedBy: string | null = null
    const authHeader = req.headers.get('Authorization')
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const userClient = createClient(supabaseUrl, anonKey, {
          global: { headers: { Authorization: authHeader } },
        })
        const { data: userData } = await userClient.auth.getUser()
        indexedBy = userData?.user?.id ?? null
      } catch {
        indexedBy = null
      }
    }

    const topics: string[] = Array.isArray(ghRepo.topics) ? ghRepo.topics.slice(0, 12) : []
    const description: string = ghRepo.description ?? ''

    const doc = buildRepoDocument({
      full_name: ghRepo.full_name,
      description,
      language: ghRepo.language,
      topics,
      readme_excerpt: readmeExcerpt,
    })

    // 3. Generate native 384-dim gte-small embedding
    const embedding = await generateEmbedding(doc)

    // 4. Upsert into Postgres + pgvector (triggers Supabase Realtime)
    const { data: upserted, error: upsertError } = await adminClient
      .from('repositories')
      .upsert(
        {
          full_name: ghRepo.full_name,
          owner: ghRepo.owner?.login ?? parsed.owner,
          name: ghRepo.name ?? parsed.name,
          description,
          readme_excerpt: readmeExcerpt,
          html_url: ghRepo.html_url,
          homepage_url: ghRepo.homepage || null,
          avatar_url: ghRepo.owner?.avatar_url || null,
          language: ghRepo.language || null,
          topics,
          stars: ghRepo.stargazers_count ?? 0,
          forks: ghRepo.forks_count ?? 0,
          open_issues: ghRepo.open_issues_count ?? 0,
          license: ghRepo.license?.spdx_id ?? null,
          indexed_by: indexedBy,
          embedding,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'full_name' }
      )
      .select(REPO_COLUMNS)
      .single()

    if (upsertError || !upserted) {
      console.error('Upsert error:', upsertError)
      return jsonResponse({ error: upsertError?.message ?? 'Failed to save repository' }, 500)
    }

    // 5. Find immediate semantic neighbors for this newly indexed repo
    const { data: similar } = await adminClient.rpc('find_similar_repositories', {
      target_repo_id: upserted.id,
      match_count: 8,
    })

    const latencyMs = Math.round(performance.now() - startedAt)

    return jsonResponse({
      repository: upserted,
      similar: similar ?? [],
      latencyMs,
      model: 'Supabase/gte-small',
      cached: false,
    })
  } catch (err) {
    console.error('index-repo error:', err)
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected indexing error' },
      500
    )
  }
})
