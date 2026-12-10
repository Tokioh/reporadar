import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  buildRepoDocument,
  cleanMarkdownExcerpt,
  generateEmbedding,
  parseGitHubRepoInput,
} from '../_shared/embed.ts'

const SERVER_INFO = {
  name: 'reporadar-mcp',
  version: '1.0.0',
}

const SUPPORTED_PROTOCOL_VERSION = '2025-03-26'

const MCP_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, apikey, x-client-info, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version',
}

interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

interface RepoRow {
  id: string
  full_name: string
  owner: string
  name: string
  description: string
  readme_excerpt: string
  html_url: string
  homepage_url: string | null
  language: string | null
  topics: string[]
  stars: number
  forks: number
  license: string | null
  upvotes_count: number
  similarity?: number
}

const TOOLS = [
  {
    name: 'search_repositories',
    description:
      'Search GitHub repositories indexed in RepoRadar by natural-language intent, architecture, or desired features using Supabase pgvector (384d gte-small cosine similarity). Returns full repository metadata and exact similarity percentages.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Natural-language description of what the repository should have (features, stack, architecture, problem solved).',
        },
        language: {
          type: 'string',
          description: 'Optional programming language filter (e.g. TypeScript, Python, Rust, Go).',
        },
        min_stars: {
          type: 'number',
          description: 'Optional minimum GitHub star count (default 0).',
        },
        min_similarity: {
          type: 'number',
          description:
            'Optional minimum cosine similarity threshold between 0.1 and 0.95 (default 0.55).',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of repositories to return (1-20, default 8).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'find_similar_repositories',
    description:
      'Find the semantically closest GitHub repositories to a given reference repository using RepoRadar pgvector embeddings. Automatically indexes the reference repo if it is not in RepoRadar yet.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_full_name: {
          type: 'string',
          description: 'GitHub repository in owner/repo format or full URL (e.g. supabase/supabase).',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of similar repositories to return (1-15, default 6).',
        },
      },
      required: ['repo_full_name'],
    },
  },
  {
    name: 'index_github_repository',
    description:
      'Fetch live metadata and README from any public GitHub repository, compute its 384d gte-small embedding natively on Supabase Edge Runtime, store it in pgvector, and broadcast it live to RepoRadar.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_url: {
          type: 'string',
          description: 'Public GitHub URL or owner/repo shorthand (e.g. https://github.com/honojs/hono).',
        },
      },
      required: ['repo_url'],
    },
  },
  {
    name: 'extract_repo_blueprint',
    description:
      'Inspect a GitHub repository live (real folder tree, package/dependency manifest, README, and pgvector semantic neighbors) and return an actionable Feature Extraction & Adaptation Blueprint so an AI coding assistant can scaffold a new project or adapt specific features into an existing codebase.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_full_name: {
          type: 'string',
          description: 'GitHub repository in owner/repo format or full URL.',
        },
        target_goal: {
          type: 'string',
          description:
            'Optional description of what you want to build or which features you want to extract/adapt (e.g. "extract Stripe billing and multi-tenant auth into my Vite + Supabase app").',
        },
        mode: {
          type: 'string',
          enum: ['new_project', 'adapt_existing'],
          description:
            'Whether you are starting a new project from this blueprint or adapting features into an existing project.',
        },
      },
      required: ['repo_full_name'],
    },
  },
]

const PROMPTS = [
  {
    name: 'discover_and_adapt_features',
    description:
      'Search RepoRadar for repositories matching desired features, inspect similarity scores, extract a technical blueprint from the top match, and plan how to adapt it into your project.',
    arguments: [
      {
        name: 'requirements',
        description: 'Features, stack, or architecture you want to find and build',
        required: true,
      },
      {
        name: 'mode',
        description: 'new_project or adapt_existing',
        required: false,
      },
    ],
  },
]

function getSupabaseAdmin(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  return createClient(supabaseUrl, serviceRoleKey)
}

function buildGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RepoRadar-MCP-Supabase',
  }
  const ghToken = Deno.env.get('GITHUB_TOKEN')
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`
  }
  return headers
}

function formatNumber(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}

function formatRepoSummary(repo: RepoRow, idx: number): string {
  const simPct =
    typeof repo.similarity === 'number'
      ? `${Math.max(1, Math.min(99, Math.round(repo.similarity * 100)))}% similarity`
      : 'indexed'
  const topics = repo.topics?.length ? repo.topics.slice(0, 8).map((t) => `#${t}`).join(' ') : 'none'
  const lines = [
    `### ${idx + 1}. ${repo.full_name} — **${simPct}**`,
    `- **URL:** ${repo.html_url}${repo.homepage_url ? ` | **Homepage:** ${repo.homepage_url}` : ''}`,
    `- **Stack & Stats:** ${repo.language || 'Unknown'} · ⭐ ${formatNumber(repo.stars)} stars · 🍴 ${formatNumber(repo.forks)} forks · License: ${repo.license || 'N/A'}`,
    `- **Topics:** ${topics}`,
    `- **Description:** ${repo.description || 'No description'}`,
  ]
  if (repo.readme_excerpt) {
    lines.push(`- **Key Details:** ${repo.readme_excerpt.slice(0, 320)}${repo.readme_excerpt.length > 320 ? '...' : ''}`)
  }
  return lines.join('\n')
}

async function indexRepoLive(
  supabase: SupabaseClient,
  repoInput: string
): Promise<{ repository: RepoRow; similar: RepoRow[]; latencyMs: number }> {
  const startedAt = performance.now()
  const parsed = parseGitHubRepoInput(repoInput)
  if (!parsed) {
    throw new Error(`Invalid GitHub repository "${repoInput}". Expected owner/repo or GitHub URL.`)
  }

  const ghHeaders = buildGitHubHeaders()
  const repoRes = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.name}`, {
    headers: ghHeaders,
  })
  if (repoRes.status === 404) {
    throw new Error(`Repository "${parsed.owner}/${parsed.name}" not found or private.`)
  }
  if (!repoRes.ok) {
    throw new Error(`GitHub API error (${repoRes.status}) while fetching ${parsed.owner}/${parsed.name}.`)
  }
  const ghRepo = await repoRes.json()

  let readmeExcerpt = ''
  try {
    const readmeRes = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.name}/readme`,
      { headers: { ...ghHeaders, Accept: 'application/vnd.github.raw+json' } }
    )
    if (readmeRes.ok) {
      readmeExcerpt = cleanMarkdownExcerpt(await readmeRes.text())
    }
  } catch {
    // Best-effort README fetch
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

  const embedding = await generateEmbedding(doc)

  const { data: upserted, error: upsertError } = await supabase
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
        embedding,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'full_name' }
    )
    .select(
      'id, full_name, owner, name, description, readme_excerpt, html_url, homepage_url, language, topics, stars, forks, license, upvotes_count'
    )
    .single()

  if (upsertError || !upserted) {
    throw new Error(upsertError?.message ?? 'Failed to upsert repository into pgvector.')
  }

  const { data: similar } = await supabase.rpc('find_similar_repositories', {
    target_repo_id: upserted.id,
    match_count: 6,
  })

  return {
    repository: upserted as RepoRow,
    similar: (similar ?? []) as RepoRow[],
    latencyMs: Math.round(performance.now() - startedAt),
  }
}

async function handleSearchRepositories(args: Record<string, unknown>): Promise<string> {
  const startedAt = performance.now()
  const query = typeof args.query === 'string' ? args.query.trim() : ''
  if (query.length < 2) {
    throw new Error('Argument "query" is required (at least 2 characters).')
  }

  const language =
    typeof args.language === 'string' && args.language.trim() ? args.language.trim() : null
  const minStars =
    typeof args.min_stars === 'number' && args.min_stars > 0 ? Math.floor(args.min_stars) : 0
  const minSimilarity =
    typeof args.min_similarity === 'number'
      ? Math.max(0.1, Math.min(0.95, args.min_similarity))
      : 0.55
  const limit =
    typeof args.limit === 'number' ? Math.max(1, Math.min(20, Math.floor(args.limit))) : 8

  const embedding = await generateEmbedding(query)
  const supabase = getSupabaseAdmin()

  // Prefer V3 hybrid_search_repositories if available; seamlessly fallback to match_repositories
  let results: RepoRow[] = []
  let engineLabel = 'pgvector HNSW (Supabase/gte-small 384d)'

  const hybridRes = await supabase.rpc('hybrid_search_repositories', {
    query_text: query,
    query_embedding: embedding,
    match_threshold: minSimilarity,
    match_count: limit,
    filter_language: language,
    min_stars: minStars,
    search_mode: 'hybrid',
  })

  if (!hybridRes.error && Array.isArray(hybridRes.data)) {
    results = hybridRes.data as RepoRow[]
    engineLabel = 'Hybrid RRF + pgvector HNSW (Supabase/gte-small 384d)'
  } else {
    const vecRes = await supabase.rpc('match_repositories', {
      query_embedding: embedding,
      match_threshold: minSimilarity,
      match_count: limit,
      filter_language: language,
      min_stars: minStars,
    })
    if (vecRes.error) {
      throw new Error(`pgvector query failed: ${vecRes.error.message}`)
    }
    results = (vecRes.data ?? []) as RepoRow[]
  }

  // Prune unrelated semantic tail so MCP returns only closely related repositories
  if (results.length > 0) {
    const maxSim = Math.max(...results.map((r) => r.similarity ?? 0))
    const floor = Math.max(minSimilarity, Math.min(0.82, maxSim - 0.055), 0.76)
    const tokens = query
      .toLowerCase()
      .split(/[^a-z0-9+#-]+/)
      .filter((t) => t.length >= 3)

    results = results
      .filter((r) => {
        const sim = r.similarity ?? 0
        const hay = `${r.full_name} ${r.description} ${(r.topics ?? []).join(' ')}`.toLowerCase()
        const kwHit = tokens.some((tok) => hay.includes(tok))
        if (kwHit && sim >= Math.max(0.68, minSimilarity - 0.05)) return true
        return sim >= floor
      })
      .slice(0, limit)
  }

  const top = results[0] ?? null
  await supabase.from('search_logs').insert({
    query: `[MCP] ${query}`.slice(0, 200),
    result_count: results.length,
    top_match_name: top?.full_name ?? null,
    top_similarity: top?.similarity ?? null,
  })

  const latencyMs = Math.round(performance.now() - startedAt)

  if (results.length === 0) {
    return [
      `# RepoRadar Semantic Search — 0 matches`,
      `- **Query:** "${query}"`,
      `- **Engine:** ${engineLabel} (${latencyMs}ms)`,
      `- **Tip:** Lower \`min_similarity\` (e.g. 0.45), clear filters, or call \`index_github_repository\` to add a specific GitHub repo live.`,
    ].join('\n')
  }

  const formatted = results.map((r, i) => formatRepoSummary(r, i)).join('\n\n')
  return [
    `# RepoRadar Semantic Search Results`,
    `- **Query:** "${query}"`,
    `- **Engine:** ${engineLabel}`,
    `- **Matches Returned:** ${results.length} in **${latencyMs}ms**`,
    language ? `- **Language Filter:** ${language}` : null,
    minStars > 0 ? `- **Min Stars:** ${minStars}` : null,
    '',
    formatted,
    '',
    `---`,
    `> **Next Step for AI Assistant:** Call \`extract_repo_blueprint\` with any \`full_name\` above and your \`target_goal\` to fetch its live folder structure, real dependencies, and a step-by-step feature extraction/adaptation blueprint.`,
  ]
    .filter((line) => line !== null)
    .join('\n')
}

async function handleFindSimilar(args: Record<string, unknown>): Promise<string> {
  const startedAt = performance.now()
  const rawRepo = typeof args.repo_full_name === 'string' ? args.repo_full_name.trim() : ''
  const parsed = parseGitHubRepoInput(rawRepo)
  if (!parsed) {
    throw new Error('Provide "repo_full_name" as owner/repo or a GitHub URL.')
  }
  const limit =
    typeof args.limit === 'number' ? Math.max(1, Math.min(15, Math.floor(args.limit))) : 6

  const supabase = getSupabaseAdmin()
  const fullNameTarget = `${parsed.owner}/${parsed.name}`

  let { data: existing } = await supabase
    .from('repositories')
    .select(
      'id, full_name, owner, name, description, readme_excerpt, html_url, homepage_url, language, topics, stars, forks, license, upvotes_count'
    )
    .ilike('full_name', fullNameTarget)
    .maybeSingle()

  let autoIndexed = false
  if (!existing) {
    const indexed = await indexRepoLive(supabase, fullNameTarget)
    existing = indexed.repository
    autoIndexed = true
  }

  const { data: similar, error } = await supabase.rpc('find_similar_repositories', {
    target_repo_id: existing.id,
    match_count: limit,
  })
  if (error) throw new Error(error.message)

  const rows = (similar ?? []) as RepoRow[]
  const latencyMs = Math.round(performance.now() - startedAt)

  return [
    `# Repositories Most Similar to ${existing.full_name}`,
    `- **Reference Repo:** ${existing.html_url} (${existing.language || 'Unknown'}, ⭐ ${formatNumber(existing.stars)})`,
    autoIndexed ? `- **Live Indexed:** Automatically fetched & embedded into RepoRadar pgvector just now.` : null,
    `- **Vector Lookup Time:** ${latencyMs}ms`,
    '',
    rows.length > 0
      ? rows.map((r, i) => formatRepoSummary(r, i)).join('\n\n')
      : 'No other repositories indexed yet.',
  ]
    .filter((l) => l !== null)
    .join('\n')
}

async function handleIndexRepo(args: Record<string, unknown>): Promise<string> {
  const repoUrl = typeof args.repo_url === 'string' ? args.repo_url.trim() : ''
  if (!repoUrl) throw new Error('Argument "repo_url" is required.')

  const supabase = getSupabaseAdmin()
  const { repository, similar, latencyMs } = await indexRepoLive(supabase, repoUrl)

  return [
    `# Indexed Repository into RepoRadar pgvector`,
    `- **Repository:** ${repository.full_name} (${repository.html_url})`,
    `- **Embedding:** 384d \`Supabase/gte-small\` computed & stored in **${latencyMs}ms**`,
    `- **Realtime:** Broadcast live to all connected RepoRadar clients.`,
    `- **Stack:** ${repository.language || 'Unknown'} · ⭐ ${formatNumber(repository.stars)} · Topics: ${repository.topics?.join(', ') || 'none'}`,
    '',
    `## Top Semantic Neighbors`,
    similar.length > 0
      ? similar.slice(0, 5).map((r, i) => formatRepoSummary(r, i)).join('\n\n')
      : 'No neighbors yet.',
  ].join('\n')
}

async function fetchTextFile(
  owner: string,
  name: string,
  path: string,
  headers: Record<string, string>
): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${name}/contents/${encodeURIComponent(path)}`,
      { headers: { ...headers, Accept: 'application/vnd.github.raw+json' } }
    )
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  }
}

async function handleExtractBlueprint(args: Record<string, unknown>): Promise<string> {
  const startedAt = performance.now()
  const rawRepo = typeof args.repo_full_name === 'string' ? args.repo_full_name.trim() : ''
  const targetGoal =
    typeof args.target_goal === 'string' && args.target_goal.trim()
      ? args.target_goal.trim()
      : 'Start a clean project or adapt the core features and architecture patterns from this repository'
  const mode = args.mode === 'adapt_existing' ? 'adapt_existing' : 'new_project'

  const parsed = parseGitHubRepoInput(rawRepo)
  if (!parsed) {
    throw new Error('Provide "repo_full_name" as owner/repo or a GitHub URL.')
  }

  const ghHeaders = buildGitHubHeaders()
  const supabase = getSupabaseAdmin()
  const fullNameTarget = `${parsed.owner}/${parsed.name}`

  // 1. Fetch live GitHub repo info + top-level contents + README in parallel
  const [repoRes, rootContentsRes, readmeRes] = await Promise.all([
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.name}`, { headers: ghHeaders }),
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.name}/contents`, {
      headers: ghHeaders,
    }),
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.name}/readme`, {
      headers: { ...ghHeaders, Accept: 'application/vnd.github.raw+json' },
    }),
  ])

  if (repoRes.status === 404) {
    throw new Error(`Repository "${fullNameTarget}" not found or private.`)
  }
  const ghRepo = repoRes.ok ? await repoRes.json() : null
  const rootItems: Array<{ name: string; type: string; path: string }> = rootContentsRes.ok
    ? await rootContentsRes.json()
    : []
  const rawReadme = readmeRes.ok ? await readmeRes.text() : ''

  // 2. Inspect src/ or app/ or packages/ directory + manifest file in parallel
  const rootNames = new Set(Array.isArray(rootItems) ? rootItems.map((i) => i.name) : [])
  const subDirToInspect = rootNames.has('src')
    ? 'src'
    : rootNames.has('app')
      ? 'app'
      : rootNames.has('packages')
        ? 'packages'
        : null

  const manifestCandidate = rootNames.has('package.json')
    ? 'package.json'
    : rootNames.has('pyproject.toml')
      ? 'pyproject.toml'
      : rootNames.has('Cargo.toml')
        ? 'Cargo.toml'
        : rootNames.has('go.mod')
          ? 'go.mod'
          : null

  const [subDirItems, manifestText, dbRepoRes] = await Promise.all([
    subDirToInspect
      ? fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.name}/contents/${subDirToInspect}`, {
          headers: ghHeaders,
        })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      : Promise.resolve([]),
    manifestCandidate
      ? fetchTextFile(parsed.owner, parsed.name, manifestCandidate, ghHeaders)
      : Promise.resolve(null),
    supabase
      .from('repositories')
      .select('id, full_name, description, language, topics, stars, license')
      .ilike('full_name', fullNameTarget)
      .maybeSingle(),
  ])

  // Parse package.json cleanly if present
  let stackSummary = 'No manifest file detected at repository root.'
  if (manifestCandidate === 'package.json' && manifestText) {
    try {
      const pkg = JSON.parse(manifestText)
      const deps = Object.keys(pkg.dependencies ?? {})
      const devDeps = Object.keys(pkg.devDependencies ?? {})
      const scripts = Object.entries(pkg.scripts ?? {})
        .slice(0, 8)
        .map(([k, v]) => `\`${k}\`: \`${v}\``)
      stackSummary = [
        `- **Manifest:** \`package.json\` (name: \`${pkg.name ?? parsed.name}\`)`,
        `- **Runtime Dependencies (${deps.length}):** ${deps.slice(0, 25).join(', ') || 'none'}`,
        `- **Dev Dependencies (${devDeps.length}):** ${devDeps.slice(0, 15).join(', ') || 'none'}`,
        scripts.length ? `- **Key Scripts:** ${scripts.join(' | ')}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    } catch {
      stackSummary = `- **Manifest:** \`package.json\` (unparseable JSON)\n\`\`\`\n${manifestText.slice(0, 800)}\n\`\`\``
    }
  } else if (manifestCandidate && manifestText) {
    stackSummary = `- **Manifest:** \`${manifestCandidate}\`\n\`\`\`\n${manifestText.slice(0, 1000)}\n\`\`\``
  }

  // Fetch semantic alternatives from RepoRadar pgvector if indexed
  let similarRepos: RepoRow[] = []
  if (dbRepoRes.data?.id) {
    const { data: simData } = await supabase.rpc('find_similar_repositories', {
      target_repo_id: dbRepoRes.data.id,
      match_count: 4,
    })
    similarRepos = (simData ?? []) as RepoRow[]
  }

  // Build directory tree preview
  const topTree = Array.isArray(rootItems)
    ? rootItems
        .slice(0, 30)
        .map((i) => `${i.type === 'dir' ? '📁' : '📄'} ${i.name}`)
        .join('\n')
    : 'Unavailable'

  const subTree =
    subDirToInspect && Array.isArray(subDirItems) && subDirItems.length > 0
      ? `\n\n### Inside \`${subDirToInspect}/\`\n` +
        subDirItems
          .slice(0, 25)
          .map((i: { type: string; name: string }) => `${i.type === 'dir' ? '📁' : '📄'} ${subDirToInspect}/${i.name}`)
          .join('\n')
      : ''

  // Clean README keeping headings and structure (up to 3200 chars)
  const cleanReadme = rawReadme
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 3200)

  const latencyMs = Math.round(performance.now() - startedAt)
  const topics: string[] = Array.isArray(ghRepo?.topics)
    ? ghRepo.topics
    : (dbRepoRes.data?.topics ?? [])

  return [
    `# RepoRadar Feature Extraction Blueprint: ${ghRepo?.full_name ?? fullNameTarget}`,
    `- **GitHub URL:** https://github.com/${ghRepo?.full_name ?? fullNameTarget}`,
    `- **Default Branch:** \`${ghRepo?.default_branch ?? 'main'}\` · **Language:** ${ghRepo?.language ?? dbRepoRes.data?.language ?? 'Unknown'} · ⭐ ${formatNumber(ghRepo?.stargazers_count ?? dbRepoRes.data?.stars ?? 0)} · **License:** ${ghRepo?.license?.spdx_id ?? dbRepoRes.data?.license ?? 'Check LICENSE before reusing'}`,
    `- **Topics:** ${topics.length ? topics.map((t) => `#${t}`).join(' ') : 'none'}`,
    `- **Mode:** \`${mode}\` · **Target Goal:** ${targetGoal}`,
    `- **Blueprint Generated In:** ${latencyMs}ms`,
    '',
    `## 1. Repository Summary`,
    ghRepo?.description || dbRepoRes.data?.description || 'No description provided.',
    '',
    `## 2. Detected Tech Stack & Dependencies`,
    stackSummary,
    '',
    `## 3. Repository Structure`,
    topTree + subTree,
    '',
    `## 4. README Reference (Features & Setup)`,
    cleanReadme || 'README unavailable.',
    '',
    `## 5. Adaptation & Extraction Guidance for AI Assistant`,
    mode === 'new_project'
      ? [
          `1. **License Check:** Verify \`${ghRepo?.license?.spdx_id ?? 'LICENSE'}\` compatibility before copying code.`,
          `2. **Core Stack to Replicate:** Mirror the essential dependencies above relevant to: *${targetGoal}*.`,
          `3. **Minimal Scaffold:** Recreate only the key architectural modules visible in \`${subDirToInspect ?? 'root'}\` instead of cloning unnecessary boilerplate.`,
          `4. **Implementation Plan:** Present the user a concise module-by-module plan (stack, folder layout, core features extracted) and ask which modules to generate first.`,
        ].join('\n')
      : [
          `1. **License Check:** Verify \`${ghRepo?.license?.spdx_id ?? 'LICENSE'}\` compatibility with the user's existing project.`,
          `2. **Delta Analysis:** Compare the detected dependencies above against the user's current manifest and install only missing packages needed for: *${targetGoal}*.`,
          `3. **Targeted Extraction:** Inspect the relevant folders inside \`${subDirToInspect ?? 'root'}\` and adapt the pattern cleanly to the user's existing conventions/types.`,
          `4. **Integration Steps:** Propose exact files to create/edit in the user's workspace before writing code.`,
        ].join('\n'),
    '',
    similarRepos.length > 0
      ? [
          `## 6. Closest Semantic Alternatives in RepoRadar (pgvector)`,
          ...similarRepos.map(
            (r) =>
              `- **${r.full_name}** (${Math.round((r.similarity ?? 0) * 100)}% similarity) — ${r.description.slice(0, 120)} (${r.html_url})`
          ),
        ].join('\n')
      : '',
  ]
    .filter(Boolean)
    .join('\n')
}

async function handleJsonRpc(reqBody: JsonRpcRequest): Promise<Record<string, unknown> | null> {
  const { id, method, params } = reqBody

  // Notifications have no id and expect no JSON-RPC response body
  if (method?.startsWith('notifications/')) {
    return null
  }

  try {
    switch (method) {
      case 'initialize': {
        const clientVersion =
          typeof params?.protocolVersion === 'string'
            ? params.protocolVersion
            : SUPPORTED_PROTOCOL_VERSION
        return {
          jsonrpc: '2.0',
          id: id ?? null,
          result: {
            protocolVersion: clientVersion,
            capabilities: {
              tools: { listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: SERVER_INFO,
            instructions:
              'Use search_repositories to find GitHub repos by natural-language requirements with real pgvector cosine similarity scores, then call extract_repo_blueprint on the best matches to inspect their structure, dependencies, and adapt their features into a new or existing project.',
          },
        }
      }

      case 'ping':
        return { jsonrpc: '2.0', id: id ?? null, result: {} }

      case 'tools/list':
        return { jsonrpc: '2.0', id: id ?? null, result: { tools: TOOLS } }

      case 'prompts/list':
        return { jsonrpc: '2.0', id: id ?? null, result: { prompts: PROMPTS } }

      case 'prompts/get': {
        const promptName = typeof params?.name === 'string' ? params.name : ''
        if (promptName !== 'discover_and_adapt_features') {
          return {
            jsonrpc: '2.0',
            id: id ?? null,
            error: { code: -32602, message: `Unknown prompt: ${promptName}` },
          }
        }
        const promptArgs = (params?.arguments ?? {}) as Record<string, string>
        const requirements = promptArgs.requirements || 'modern full-stack starter with Supabase'
        const mode = promptArgs.mode === 'adapt_existing' ? 'adapt_existing' : 'new_project'
        return {
          jsonrpc: '2.0',
          id: id ?? null,
          result: {
            description: 'Discover repositories in RepoRadar and extract an adaptation blueprint.',
            messages: [
              {
                role: 'user',
                content: {
                  type: 'text',
                  text: `1) Call RepoRadar's search_repositories tool with query: "${requirements}".\n2) Summarize the top matches with their exact similarity percentages, stack, and stars.\n3) Call extract_repo_blueprint on the #1 best match with mode="${mode}" and target_goal="${requirements}".\n4) Propose a concrete plan to extract and adapt those features into my project.`,
                },
              },
            ],
          },
        }
      }

      case 'tools/call': {
        const toolName = typeof params?.name === 'string' ? params.name : ''
        const toolArgs = (params?.arguments ?? {}) as Record<string, unknown>

        let textResult = ''
        if (toolName === 'search_repositories') {
          textResult = await handleSearchRepositories(toolArgs)
        } else if (toolName === 'find_similar_repositories') {
          textResult = await handleFindSimilar(toolArgs)
        } else if (toolName === 'index_github_repository') {
          textResult = await handleIndexRepo(toolArgs)
        } else if (toolName === 'extract_repo_blueprint') {
          textResult = await handleExtractBlueprint(toolArgs)
        } else {
          return {
            jsonrpc: '2.0',
            id: id ?? null,
            error: { code: -32602, message: `Unknown tool: ${toolName}` },
          }
        }

        return {
          jsonrpc: '2.0',
          id: id ?? null,
          result: {
            content: [{ type: 'text', text: textResult }],
            isError: false,
          },
        }
      }

      default:
        return {
          jsonrpc: '2.0',
          id: id ?? null,
          error: { code: -32601, message: `Method not found: ${method}` },
        }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected MCP tool error'
    if (method === 'tools/call') {
      return {
        jsonrpc: '2.0',
        id: id ?? null,
        result: {
          content: [{ type: 'text', text: `Error: ${message}` }],
          isError: true,
        },
      }
    }
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32603, message },
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: MCP_CORS_HEADERS })
  }

  // Friendly discovery payload when visited via GET in browser
  if (req.method === 'GET') {
    return new Response(
      JSON.stringify(
        {
          name: SERVER_INFO.name,
          version: SERVER_INFO.version,
          transport: 'streamable-http',
          protocolVersion: SUPPORTED_PROTOCOL_VERSION,
          description:
            'RepoRadar Remote MCP Server powered by Supabase Edge Functions + pgvector (gte-small). Connect any MCP client via POST JSON-RPC 2.0.',
          tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
        },
        null,
        2
      ),
      {
        status: 200,
        headers: { ...MCP_CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    )
  }

  if (req.method === 'DELETE') {
    return new Response(null, { status: 204, headers: MCP_CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...MCP_CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }

  try {
    const payload = await req.json()

    // Handle JSON-RPC batch or single message
    if (Array.isArray(payload)) {
      const responses = (
        await Promise.all(payload.map((item) => handleJsonRpc(item as JsonRpcRequest)))
      ).filter((r) => r !== null)

      if (responses.length === 0) {
        return new Response(null, { status: 202, headers: MCP_CORS_HEADERS })
      }
      return new Response(JSON.stringify(responses), {
        status: 200,
        headers: { ...MCP_CORS_HEADERS, 'Content-Type': 'application/json' },
      })
    }

    const response = await handleJsonRpc(payload as JsonRpcRequest)
    if (response === null) {
      return new Response(null, { status: 202, headers: MCP_CORS_HEADERS })
    }

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { ...MCP_CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: err instanceof Error ? `Parse error: ${err.message}` : 'Parse error',
        },
      }),
      {
        status: 400,
        headers: { ...MCP_CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    )
  }
})
