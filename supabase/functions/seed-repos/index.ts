import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { buildRepoDocument, generateEmbedding } from '../_shared/embed.ts'

interface SeedRepo {
  full_name: string
  description: string
  readme_excerpt: string
  language: string
  topics: string[]
  stars: number
  forks: number
  license: string
  homepage_url?: string
}

const CURATED_REPOS: SeedRepo[] = [
  {
    full_name: 'supabase/supabase',
    description: 'The Postgres development platform: open source Firebase alternative with Postgres database, Auth, Realtime subscriptions, Edge Functions, Storage, and pgvector AI embeddings.',
    readme_excerpt: 'Build full-stack web and mobile apps with PostgreSQL, Row Level Security, instant REST and GraphQL APIs, realtime websockets, object storage, and vector search.',
    language: 'TypeScript',
    topics: ['postgres', 'supabase', 'baas', 'realtime', 'auth', 'pgvector', 'edge-functions'],
    stars: 92400,
    forks: 10200,
    license: 'Apache-2.0',
    homepage_url: 'https://supabase.com',
  },
  {
    full_name: 'pgvector/pgvector',
    description: 'Open-source vector similarity search extension for PostgreSQL supporting exact and approximate nearest neighbor search with HNSW and IVFFlat indexes.',
    readme_excerpt: 'Store vector embeddings alongside relational data in Postgres and query cosine distance, L2 distance, inner product, and hybrid SQL filters at scale.',
    language: 'C',
    topics: ['postgresql', 'vector-search', 'embeddings', 'ai', 'hnsw', 'rag', 'similarity-search'],
    stars: 18500,
    forks: 980,
    license: 'PostgreSQL',
  },
  {
    full_name: 'shadcn-ui/ui',
    description: 'Accessible and customizable React UI components built with Radix UI and Tailwind CSS that you copy and paste directly into your apps.',
    readme_excerpt: 'Modern design system component collection for Next.js, Vite, and React apps featuring dialogs, command palettes, data tables, forms, charts, and dark mode.',
    language: 'TypeScript',
    topics: ['react', 'tailwindcss', 'ui-components', 'radix-ui', 'design-system', 'nextjs'],
    stars: 96000,
    forks: 6800,
    license: 'MIT',
    homepage_url: 'https://ui.shadcn.com',
  },
  {
    full_name: 'vercel/ai',
    description: 'The AI Toolkit for TypeScript: build AI-powered applications, streaming chat interfaces, tool calling, structured outputs, and multi-agent workflows with React and Next.js.',
    readme_excerpt: 'Unified SDK for OpenAI, Anthropic, Google Gemini, and open models with streaming UI hooks, generative interfaces, embeddings, and agent loops.',
    language: 'TypeScript',
    topics: ['ai', 'llm', 'streaming', 'agents', 'nextjs', 'typescript', 'sdk'],
    stars: 17800,
    forks: 2800,
    license: 'Apache-2.0',
    homepage_url: 'https://ai-sdk.dev',
  },
  {
    full_name: 'langchain-ai/langgraph',
    description: 'Build resilient stateful multi-actor AI agent workflows as graphs with persistence, human-in-the-loop checkpoints, streaming, and cyclic execution.',
    readme_excerpt: 'Orchestrate autonomous LLM agents in Python with memory, tool execution, branching state machines, and production observability.',
    language: 'Python',
    topics: ['ai-agents', 'llm', 'workflow', 'graph', 'python', 'orchestration', 'rag'],
    stars: 19200,
    forks: 3100,
    license: 'MIT',
  },
  {
    full_name: 'honojs/hono',
    description: 'Ultrafast, lightweight Web Standards web framework for Cloudflare Workers, Deno, Bun, Fastly, AWS Lambda, and Node.js with end-to-end TypeScript RPC.',
    readme_excerpt: 'Minimalist router and middleware framework for building edge APIs, microservices, OpenAPI backends, and serverless endpoints with zero dependencies.',
    language: 'TypeScript',
    topics: ['edge', 'api', 'web-framework', 'typescript', 'bun', 'deno', 'cloudflare-workers'],
    stars: 26500,
    forks: 840,
    license: 'MIT',
    homepage_url: 'https://hono.dev',
  },
  {
    full_name: 'drizzle-team/drizzle-orm',
    description: 'Headless TypeScript ORM with SQL-like syntax, zero dependencies, serverless performance, and automatic type-safe migrations for PostgreSQL, MySQL, and SQLite.',
    readme_excerpt: 'Write type-safe SQL queries in TypeScript for Postgres, Supabase, Neon, and edge runtimes with Drizzle Kit migrations and Drizzle Studio.',
    language: 'TypeScript',
    topics: ['orm', 'postgres', 'sql', 'typescript', 'database', 'serverless'],
    stars: 30200,
    forks: 1050,
    license: 'Apache-2.0',
    homepage_url: 'https://orm.drizzle.team',
  },
  {
    full_name: 'better-auth/better-auth',
    description: 'The most comprehensive authentication and authorization framework for TypeScript featuring OAuth, passkeys, 2FA, multi-tenant organizations, and Stripe plugins.',
    readme_excerpt: 'Drop-in self-hosted auth library supporting email/password, magic links, role-based access control, sessions, and Postgres adapters.',
    language: 'TypeScript',
    topics: ['authentication', 'authorization', 'oauth', 'passkeys', 'multi-tenant', 'saas', 'typescript'],
    stars: 21400,
    forks: 1600,
    license: 'MIT',
    homepage_url: 'https://www.better-auth.com',
  },
  {
    full_name: 'excalidraw/excalidraw',
    description: 'Virtual collaborative whiteboard for sketching hand-drawn like architecture diagrams, wireframes, and system designs with end-to-end encryption.',
    readme_excerpt: 'Interactive infinite canvas editor in React with multiplayer cursors, PNG/SVG export, mermaid import, and local-first storage.',
    language: 'TypeScript',
    topics: ['whiteboard', 'canvas', 'diagrams', 'collaboration', 'realtime', 'react'],
    stars: 105000,
    forks: 10800,
    license: 'MIT',
    homepage_url: 'https://excalidraw.com',
  },
  {
    full_name: 'xyflow/xyflow',
    description: 'Highly customizable React Flow and Svelte Flow library for building node-based visual editors, interactive graphs, workflow builders, and pipeline canvases.',
    readme_excerpt: 'Create interactive node diagrams, AI workflow builders, mind maps, and schema visualizers with zooming, panning, minimaps, and custom edges.',
    language: 'TypeScript',
    topics: ['graph', 'node-editor', 'workflow', 'canvas', 'react', 'visualization', 'diagrams'],
    stars: 32500,
    forks: 2100,
    license: 'MIT',
    homepage_url: 'https://reactflow.dev',
  },
  {
    full_name: 'langgenius/dify',
    description: 'Open-source LLM app development platform combining visual AI workflow orchestration, RAG pipelines, agent capabilities, model management, and observability.',
    readme_excerpt: 'Self-hostable visual studio for building production AI agents, knowledge bases with vector search, prompt testing, and API endpoints.',
    language: 'TypeScript',
    topics: ['llm', 'rag', 'ai-workflow', 'agents', 'no-code', 'vector-database'],
    stars: 112000,
    forks: 16800,
    license: 'Apache-2.0',
    homepage_url: 'https://dify.ai',
  },
  {
    full_name: 'n8n-io/n8n',
    description: 'Fair-code workflow automation platform with native AI capabilities, 400+ integrations, webhooks, scheduled jobs, and custom JavaScript/Python nodes.',
    readme_excerpt: 'Automate backend tasks, connect APIs, trigger webhooks, orchestrate AI agents, and run cron automations visually or via self-hosted Docker.',
    language: 'TypeScript',
    topics: ['automation', 'workflow', 'webhooks', 'integrations', 'ai-agents', 'self-hosted'],
    stars: 138000,
    forks: 41000,
    license: 'NOASSERTION',
    homepage_url: 'https://n8n.io',
  },
  {
    full_name: 'coollabsio/coolify',
    description: 'An open-source and self-hostable Heroku, Netlify, and Vercel alternative for deploying apps, databases, Docker containers, and services on your own server.',
    readme_excerpt: 'Self-hosted PaaS with Git push deployments, automatic SSL certificates, Postgres backups, monitoring, and multi-server Docker orchestration.',
    language: 'PHP',
    topics: ['self-hosted', 'paas', 'docker', 'devops', 'deployment', 'heroku-alternative'],
    stars: 44800,
    forks: 2800,
    license: 'Apache-2.0',
    homepage_url: 'https://coolify.io',
  },
  {
    full_name: 'ollama/ollama',
    description: 'Get up and running locally with Llama, DeepSeek, Gemma, Qwen, Mistral, and open-weight vision and embedding models on macOS, Linux, and Windows.',
    readme_excerpt: 'Local LLM runtime and OpenAI-compatible REST API for running quantized AI models and embeddings offline with GPU acceleration.',
    language: 'Go',
    topics: ['llm', 'local-ai', 'inference', 'embeddings', 'go', 'machine-learning'],
    stars: 152000,
    forks: 13100,
    license: 'MIT',
    homepage_url: 'https://ollama.com',
  },
  {
    full_name: 'fastapi/fastapi',
    description: 'High performance, easy to learn Python web framework for building REST APIs with automatic OpenAPI docs, Pydantic validation, and async support.',
    readme_excerpt: 'Build modern Python microservices, ML inference APIs, OAuth2 backends, and WebSocket servers with automatic Swagger UI generation.',
    language: 'Python',
    topics: ['python', 'api', 'rest', 'openapi', 'async', 'backend', 'microservices'],
    stars: 89500,
    forks: 7900,
    license: 'MIT',
    homepage_url: 'https://fastapi.tiangolo.com',
  },
  {
    full_name: 'trpc/trpc',
    description: 'Move fast and break nothing: end-to-end typesafe APIs made easy for full-stack TypeScript monorepos without schemas or code generation.',
    readme_excerpt: 'Call backend procedures directly from React and Next.js with instant autocomplete, Zod input validation, and React Query integration.',
    language: 'TypeScript',
    topics: ['typescript', 'rpc', 'api', 'fullstack', 'nextjs', 'typesafe'],
    stars: 38200,
    forks: 1400,
    license: 'MIT',
    homepage_url: 'https://trpc.io',
  },
  {
    full_name: 'colinhacks/zod',
    description: 'TypeScript-first schema declaration and runtime validation library with static type inference for forms, API payloads, and environment variables.',
    readme_excerpt: 'Zero-dependency runtime parser and validator that infers TypeScript types automatically and integrates with OpenAPI, tRPC, and React Hook Form.',
    language: 'TypeScript',
    topics: ['typescript', 'validation', 'schema', 'parsing', 'forms'],
    stars: 39800,
    forks: 1500,
    license: 'MIT',
    homepage_url: 'https://zod.dev',
  },
  {
    full_name: 'oven-sh/bun',
    description: 'Incredibly fast all-in-one JavaScript and TypeScript runtime, bundler, test runner, and npm-compatible package manager written in Zig.',
    readme_excerpt: 'Run TypeScript natively, install packages in milliseconds, bundle apps, and build fast HTTP and WebSocket servers with built-in SQLite and Postgres drivers.',
    language: 'Zig',
    topics: ['javascript', 'typescript', 'runtime', 'bundler', 'package-manager', 'zig'],
    stars: 80500,
    forks: 3300,
    license: 'MIT',
    homepage_url: 'https://bun.sh',
  },
  {
    full_name: 'calcom/cal.com',
    description: 'Open-source scheduling infrastructure and Calendly alternative built with Next.js, TypeScript, Prisma, and Postgres for teams, bookings, and payments.',
    readme_excerpt: 'Full-featured multi-tenant SaaS calendar booking platform with Stripe payments, Google Calendar sync, webhooks, embeddable widgets, and workflows.',
    language: 'TypeScript',
    topics: ['saas', 'scheduling', 'nextjs', 'stripe', 'multi-tenant', 'calendar', 'postgres'],
    stars: 37600,
    forks: 10200,
    license: 'AGPL-3.0',
    homepage_url: 'https://cal.com',
  },
  {
    full_name: 'dubinc/dub',
    description: 'Open-source link attribution, short links, QR codes, and conversion analytics platform built with Next.js, Tailwind CSS, Prisma, and Tinybird.',
    readme_excerpt: 'Modern SaaS starter architecture featuring custom domains, multi-tenant workspaces, Stripe billing, real-time click analytics, and REST API.',
    language: 'TypeScript',
    topics: ['saas', 'nextjs', 'analytics', 'short-links', 'multi-tenant', 'stripe', 'tailwindcss'],
    stars: 22100,
    forks: 2500,
    license: 'AGPL-3.0',
    homepage_url: 'https://dub.co',
  },
  {
    full_name: 'midday-ai/midday',
    description: 'All-in-one financial workspace for freelancers and startups: invoicing, time tracking, expense receipts, bank sync, and AI assistant built with Next.js and Supabase.',
    readme_excerpt: 'Production monorepo showcasing Supabase Auth, Postgres, Realtime, Storage, background jobs, Stripe billing, and sleek minimalist dashboard UI.',
    language: 'TypeScript',
    topics: ['supabase', 'nextjs', 'saas', 'fintech', 'invoicing', 'dashboard', 'monorepo'],
    stars: 11800,
    forks: 1200,
    license: 'AGPL-3.0',
    homepage_url: 'https://midday.ai',
  },
  {
    full_name: 'formbricks/formbricks',
    description: 'Open-source Qualtrics and Typeform alternative for in-app micro-surveys, product feedback, user research, and NPS tracking.',
    readme_excerpt: 'Embeddable survey SDK and Next.js dashboard with Postgres storage, webhooks, targeted user triggers, and real-time analytics.',
    language: 'TypeScript',
    topics: ['surveys', 'feedback', 'saas', 'nextjs', 'postgres', 'analytics'],
    stars: 10900,
    forks: 1900,
    license: 'AGPL-3.0',
    homepage_url: 'https://formbricks.com',
  },
  {
    full_name: 'posthog/posthog',
    description: 'All-in-one open-source product analytics, session replay, feature flags, A/B experiments, error tracking, and web analytics platform for developers.',
    readme_excerpt: 'Track user events, watch session recordings, roll out feature flags with percentages, run funnel queries, and inspect product metrics.',
    language: 'TypeScript',
    topics: ['analytics', 'feature-flags', 'session-replay', 'ab-testing', 'observability', 'devtools'],
    stars: 28900,
    forks: 1950,
    license: 'MIT',
    homepage_url: 'https://posthog.com',
  },
  {
    full_name: 'triggerdotdev/trigger.dev',
    description: 'Open-source background jobs and durable long-running workflows in TypeScript with no timeouts, automatic retries, queues, cron schedules, and observability.',
    readme_excerpt: 'Run AI pipelines, video processing, webhook handlers, and scheduled cron tasks reliably in TypeScript with realtime run status streaming.',
    language: 'TypeScript',
    topics: ['background-jobs', 'workflows', 'cron', 'queues', 'typescript', 'serverless'],
    stars: 12400,
    forks: 890,
    license: 'Apache-2.0',
    homepage_url: 'https://trigger.dev',
  },
  {
    full_name: 'pocketbase/pocketbase',
    description: 'Open-source realtime backend in a single Go binary with embedded SQLite database, built-in authentication, file storage, and admin dashboard UI.',
    readme_excerpt: 'Lightweight self-hosted backend for small SaaS apps, prototypes, and mobile apps featuring REST API, realtime subscriptions, and JS/Dart SDKs.',
    language: 'Go',
    topics: ['baas', 'sqlite', 'realtime', 'auth', 'go', 'backend', 'self-hosted'],
    stars: 50500,
    forks: 2600,
    license: 'MIT',
    homepage_url: 'https://pocketbase.io',
  },
  {
    full_name: 'tokio-rs/axum',
    description: 'Ergonomic and modular Rust web application framework built with Tokio, Tower, and Hyper for high-throughput async APIs and WebSockets.',
    readme_excerpt: 'Build blazing-fast, memory-safe REST APIs, real-time WebSocket servers, and microservices in Rust with type-safe extractors and middleware.',
    language: 'Rust',
    topics: ['rust', 'web-framework', 'async', 'websockets', 'api', 'backend', 'tokio'],
    stars: 23100,
    forks: 1250,
    license: 'MIT',
  },
  {
    full_name: 'tauri-apps/tauri',
    description: 'Build smaller, faster, and more secure cross-platform desktop and mobile applications with a web frontend (React, Vue, Svelte) and a Rust backend.',
    readme_excerpt: 'Lightweight Electron alternative using native OS webviews, Rust IPC commands, auto-updater, filesystem access, and tiny bundle sizes.',
    language: 'Rust',
    topics: ['desktop', 'mobile', 'rust', 'electron-alternative', 'cross-platform', 'webview'],
    stars: 96500,
    forks: 3050,
    license: 'MIT',
    homepage_url: 'https://tauri.app',
  },
  {
    full_name: 'motiondivision/motion',
    description: 'Modern animation library for React and JavaScript powering spring physics, layout transitions, scroll-linked animations, gestures, and SVG path motion.',
    readme_excerpt: 'Create fluid 60fps UI micro-interactions, shared layout animations, draggable cards, and interactive motion graphics in React.',
    language: 'TypeScript',
    topics: ['animation', 'react', 'ui', 'motion', 'frontend', 'svg', 'physics'],
    stars: 29400,
    forks: 1050,
    license: 'MIT',
    homepage_url: 'https://motion.dev',
  },
  {
    full_name: 'mrdoob/three.js',
    description: 'JavaScript 3D graphics library using WebGL and WebGPU for interactive 3D scenes, shaders, particle galaxies, data visualizations, and browser games.',
    readme_excerpt: 'Render 3D models, lighting, PBR materials, interactive cameras, and creative WebGL visualizations directly in modern web browsers.',
    language: 'JavaScript',
    topics: ['3d', 'webgl', 'webgpu', 'graphics', 'visualization', 'games', 'canvas'],
    stars: 108500,
    forks: 36000,
    license: 'MIT',
    homepage_url: 'https://threejs.org',
  },
  {
    full_name: 'tremorlabs/tremor',
    description: 'React components to build analytical dashboards, KPI cards, bar charts, area charts, and data-rich interfaces fast with Tailwind CSS.',
    readme_excerpt: 'Copy-paste charting and dashboard UI blocks for SaaS analytics, financial metrics, monitoring panels, and responsive data visualization.',
    language: 'TypeScript',
    topics: ['dashboard', 'charts', 'analytics', 'react', 'tailwindcss', 'data-visualization'],
    stars: 16900,
    forks: 680,
    license: 'Apache-2.0',
    homepage_url: 'https://tremor.so',
  },
  {
    full_name: 'electric-sql/electric',
    description: 'Postgres sync engine that streams subsets of your Postgres database into local-first web and mobile apps in real time over HTTP.',
    readme_excerpt: 'Build instant, offline-capable collaborative React apps synced live with PostgreSQL using shapes, reactive queries, and sub-millisecond reads.',
    language: 'Elixir',
    topics: ['postgres', 'local-first', 'realtime', 'sync', 'offline-first', 'database'],
    stars: 9200,
    forks: 280,
    license: 'Apache-2.0',
    homepage_url: 'https://electric-sql.com',
  },
  {
    full_name: 'liveblocks/liveblocks',
    description: 'Realtime collaboration infrastructure for React and TypeScript: multiplayer cursors, live presence, comments, notifications, and collaborative text editing.',
    readme_excerpt: 'Add Figma-style multiplayer presence, CRDT storage, inline threads, and collaborative rich-text editors with Yjs and Tiptap.',
    language: 'TypeScript',
    topics: ['realtime', 'multiplayer', 'collaboration', 'presence', 'crdt', 'react'],
    stars: 3600,
    forks: 290,
    license: 'Apache-2.0',
    homepage_url: 'https://liveblocks.io',
  },
  {
    full_name: 'browser-use/browser-use',
    description: 'Make websites accessible for AI agents: automate Chromium browsers with Playwright and vision/DOM LLMs to fill forms, scrape data, and test apps.',
    readme_excerpt: 'Autonomous web browsing agent framework in Python for end-to-end UI automation, web research, data extraction, and QA workflows.',
    language: 'Python',
    topics: ['ai-agents', 'browser-automation', 'playwright', 'scraping', 'llm', 'python'],
    stars: 68500,
    forks: 7900,
    license: 'MIT',
  },
  {
    full_name: 'firecrawl/firecrawl',
    description: 'Turn entire websites into clean, LLM-ready Markdown or structured JSON data with crawling, scraping, JavaScript rendering, and search APIs.',
    readme_excerpt: 'Web data extraction engine built for RAG pipelines and AI agents supporting sitemaps, dynamic SPAs, caching, and structured schema extraction.',
    language: 'TypeScript',
    topics: ['scraping', 'crawler', 'markdown', 'rag', 'llm', 'api', 'data-extraction'],
    stars: 52000,
    forks: 4500,
    license: 'AGPL-3.0',
    homepage_url: 'https://firecrawl.dev',
  },
  {
    full_name: 'modelcontextprotocol/servers',
    description: 'Reference Model Context Protocol (MCP) server implementations connecting AI assistants to GitHub, Postgres, filesystems, Slack, browsers, and external tools.',
    readme_excerpt: 'Standardized tool-calling protocol servers in TypeScript and Python enabling LLMs and coding agents to securely read context and run actions.',
    language: 'TypeScript',
    topics: ['mcp', 'ai-agents', 'tools', 'llm', 'protocol', 'typescript', 'python'],
    stars: 66000,
    forks: 7800,
    license: 'MIT',
    homepage_url: 'https://modelcontextprotocol.io',
  },
  {
    full_name: 'resend/react-email',
    description: 'Build and send modern responsive transactional emails using React components and Tailwind CSS without fighting legacy HTML tables.',
    readme_excerpt: 'Developer-friendly email templates with live preview server, dark mode support, and instant integration with Resend, Nodemailer, and Supabase Auth.',
    language: 'TypeScript',
    topics: ['email', 'react', 'tailwindcss', 'templates', 'transactional-email', 'devtools'],
    stars: 16800,
    forks: 920,
    license: 'MIT',
    homepage_url: 'https://react.email',
  },
]

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const startedAt = performance.now()

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, serviceRoleKey)

    const { data: existing } = await supabase.from('repositories').select('full_name')
    const existingSet = new Set((existing ?? []).map((r: { full_name: string }) => r.full_name))

    const allMissing = CURATED_REPOS.filter((r) => !existingSet.has(r.full_name))
    const toSeed = allMissing.slice(0, 10)

    let inserted = 0
    for (const repo of toSeed) {
      const [owner, name] = repo.full_name.split('/')
      const doc = buildRepoDocument(repo)
      const embedding = await generateEmbedding(doc)

      const { error } = await supabase.from('repositories').upsert(
        {
          full_name: repo.full_name,
          owner,
          name,
          description: repo.description,
          readme_excerpt: repo.readme_excerpt,
          html_url: `https://github.com/${repo.full_name}`,
          homepage_url: repo.homepage_url ?? null,
          avatar_url: `https://github.com/${owner}.png?size=120`,
          language: repo.language,
          topics: repo.topics,
          stars: repo.stars,
          forks: repo.forks,
          open_issues: 0,
          license: repo.license,
          embedding,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'full_name' }
      )

      if (!error) inserted++
    }

    const latencyMs = Math.round(performance.now() - startedAt)

    return jsonResponse({
      seeded: inserted,
      remaining: Math.max(0, allMissing.length - inserted),
      totalCatalog: CURATED_REPOS.length,
      latencyMs,
      model: 'Supabase/gte-small',
    })
  } catch (err) {
    console.error('seed-repos error:', err)
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Seed failed' },
      500
    )
  }
})
