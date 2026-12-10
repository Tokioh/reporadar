# RepoRadar — Semantic GitHub Repository Discovery

Built live in 90 minutes for **Supabase Builder Day Manta**.

Describe the architecture, stack, or problem you want to solve in plain language and discover the closest GitHub repositories ranked by real **`pgvector` cosine similarity**, visualized on an interactive **Vector Proximity Radar**.

## Powered by 4 Core Supabase Features

1. **Postgres + `pgvector` (HNSW Index, GIN FTS & RPCs):**
   - Stores 384-dimensional embeddings alongside GitHub metadata, topics, stars, and trigger-maintained `tsvector` full-text indexes (**65+ curated & live-indexed repositories** across Web/SaaS, AI/ML, Mobile, DevOps/K8s, Security, GameDev, and live GitHub discoveries).
   - `hybrid_search_repositories` RPC runs true **Hybrid Reciprocal Rank Fusion (RRF)** combining `pgvector` cosine similarity and Postgres `tsvector` lexical search (`Hybrid RRF` · `Semantic` · `Keyword`).
   - `find_similar_repositories` RPC enables instant **Repo-to-Repo** similarity discovery.
   - `compare_repositories` RPC powers the **1 vs 1 Vector Comparator** with direct cosine similarity and topic overlap breakdowns.
   - Strict **Row Level Security (RLS)** on every public table (`repositories`, `saved_repositories`, `repo_upvotes`, `search_logs`).
2. **Supabase Edge Functions + Native AI (`Supabase.ai.Session('gte-small')`):**
   - `semantic-search`: embeds natural-language queries natively in Edge Runtime, runs Hybrid RRF against `pgvector`, and auto-discovers + embeds missing repositories live from GitHub when needed.
   - `index-repo`: fetches live metadata + README excerpts from the GitHub API with 15-minute caching and rate-limit fallback, computes embeddings on the fly, and upserts into Postgres.
   - `seed-repos`: populates 60 real open-source repositories in batches with native 384d embeddings.
3. **Supabase Auth:**
   - 1-click Anonymous Guest sessions + Email/Password sign-in so developers can save personal collections with custom names/notes and upvote repositories protected by `auth.uid()` RLS policies.
4. **Supabase Realtime (Presence + Postgres Changes):**
   - Live count of developers exploring RepoRadar (`Presence`).
   - Live stream of semantic searches (`search_logs`), newly indexed repositories (`repositories`), and real-time upvote counters.

## V2 & V3 Discovery & Demo Highlights

- **First-3-Seconds Auto-Showcase & Hybrid Mode Switcher:** Automatically runs a showcase semantic query on arrival and lets judges toggle `Hybrid RRF` · `Semantic` · `Keyword` live.
- **Live GitHub Auto-Discovery:** Searching any niche or out-of-catalog topic automatically fetches matching repositories from GitHub, embeds them on the fly with `gte-small`, and plots them on the radar.
- **Ecosystem Vector Radar + 384d Inspector:** Organizes matches into ecosystem quadrants (`Web & JS`, `AI & Data`, `Systems`, `Apps & Infra`), smooth-scrolls to cards, and reveals a collapsible 384d Vector & SQL telemetry inspector.
- **"Why it Matched" Signals & README Drawer:** Highlights matching topics, keywords, or conceptual vector matches directly on every card alongside an expandable README excerpt.
- **1 vs 1 Vector Comparator & Named Collections:** Pin any two repositories to inspect their direct cosine score & topic Venn diagram, or organize saved repos into named collections with notes and 1-click `Markdown` / `git clone` export.
- **Live Demo QR Mode & Shareable URLs:** Generate a scannable QR code (`?action=index`) for live audiences to index their own repos from mobile, or copy shareable `?q=`, `?mode=`, `?repo=`, and `?compare=` deep links.

## Local Development

```bash
bun install
cp .env.example .env.local
bun dev
```
