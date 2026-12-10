# RepoRadar — Semantic GitHub Repository Discovery

Built live in 90 minutes for **Supabase Builder Day Manta**.

Describe the architecture, stack, or problem you want to solve in plain language and discover the closest GitHub repositories ranked by real **`pgvector` cosine similarity**, visualized on an interactive **Vector Proximity Radar**.

## Powered by 4 Core Supabase Features

1. **Postgres + `pgvector` (HNSW Index & RPCs):**
   - Stores 384-dimensional embeddings alongside GitHub metadata, topics, and stars.
   - `match_repositories` RPC runs hybrid semantic + SQL filtering (language, min stars, similarity threshold).
   - `find_similar_repositories` RPC enables instant **Repo-to-Repo** similarity discovery.
   - Strict **Row Level Security (RLS)** on every public table (`repositories`, `saved_repositories`, `repo_upvotes`, `search_logs`).
2. **Supabase Edge Functions + Native AI (`Supabase.ai.Session('gte-small')`):**
   - `semantic-search`: embeds natural-language queries natively in Edge Runtime (zero external AI API keys required) and queries `pgvector`.
   - `index-repo`: fetches live metadata + README excerpts from the GitHub API, computes embeddings on the fly, and upserts into Postgres.
   - `seed-repos`: populates 36 real open-source repositories with native 384d embeddings.
3. **Supabase Auth:**
   - 1-click Anonymous Guest sessions + Email/Password sign-in so developers can save personal collections and upvote repositories protected by `auth.uid()` RLS policies.
4. **Supabase Realtime (Presence + Postgres Changes):**
   - Live count of developers exploring RepoRadar (`Presence`).
   - Live stream of semantic searches (`search_logs`), newly indexed repositories (`repositories`), and real-time upvote counters.

## Local Development

```bash
bun install
cp .env.example .env.local
bun dev
```
