# RepoRadar — Architecture & Build Plan

> **Event:** Supabase Builder Day Manta (90-minute solo build challenge)  
> **Repository:** `https://github.com/Tokioh/reporadar`  
> **Concept:** Semantic GitHub repository discovery engine powered by Supabase `pgvector`, native Edge AI (`Supabase.ai.Session('gte-small')`), Auth, and Realtime — describe what you want to build in plain language, inspect matches ranked by real cosine similarity on an interactive orbital radar, find repo-to-repo neighbors, and index any public GitHub repository live.

---

## 1. Current State (V2 — Verified & Ready for Production Deploy)

### Supabase Backend (`reporadar` · `us-east-1`)
- **Project Ref:** `ufyisopiajsapkiaftli`
- **Database + `pgvector` (384d HNSW cosine index) + RLS:**
  - Migration files:
    - `supabase/migrations/20261210161500_init_reporadar.sql`
    - `supabase/migrations/20261210162500_revoke_trigger_fn_execute.sql`
    - `supabase/migrations/20261210164339_v2_compare_rpc_and_indexes.sql`
  - Tables (all with RLS enabled):
    - `public.repositories` — GitHub metadata, README excerpt, topics, stars, `upvotes_count`, `embedding extensions.vector(384)`, plus covering index `idx_repositories_indexed_by`.
    - `public.saved_repositories` — per-user bookmarked repos protected by `(select auth.uid()) = user_id` RLS.
    - `public.repo_upvotes` — per-user upvotes synced to `repositories.upvotes_count` via hardened trigger `handle_repo_upvote_change()`.
    - `public.search_logs` — live feed of recent semantic searches.
  - Postgres RPCs (`SECURITY INVOKER`):
    - `public.match_repositories(query_embedding, match_threshold, match_count, filter_language, min_stars)`
    - `public.find_similar_repositories(target_repo_id, match_count)`
    - `public.compare_repositories(repo_a_id, repo_b_id)`
- **Supabase Edge Functions (deployed with `--no-verify-jwt`, zero external AI API keys):**
  - `supabase/functions/_shared/embed.ts` — native `new Supabase.ai.Session('gte-small')` (`mean_pool: true, normalize: true`) + GitHub URL parser + Markdown cleaner.
  - `supabase/functions/semantic-search` — embeds natural-language query, runs `match_repositories`, optionally logs to `search_logs` (`logSearch !== false`), returns ranked matches + latency.
  - `supabase/functions/index-repo` — fetches live repo metadata & README from GitHub API, embeds with `gte-small`, upserts to `repositories` (broadcasting via Realtime), returns repo + top similar neighbors.
  - `supabase/functions/seed-repos` — batched (10 repos/call) seeder for 60 curated real open-source repositories across Web/SaaS, AI/ML, Mobile, DevOps/K8s, Security, and GameDev.
  - **Current seeded count:** 61 real repositories indexed in production (60 curated + `Tokioh/reporadar` indexed live from GitHub API, 100% embedded).
- **Supabase Auth:**
  - `enable_anonymous_sign_ins = true` pushed to production (`supabase/config.toml`).
  - Supports 1-click Anonymous Guest sessions + Email/Password sign-up/sign-in.
- **Supabase Realtime:**
  - Presence channel (`reporadar:live`) tracking live developers exploring the app.
  - Postgres Changes on `public.repositories` (live newly indexed repos + upvote counts) and `public.search_logs` (live community search stream).

### Frontend (`Vite + React 19 + TypeScript + Tailwind CSS v4`)
- `index.html` — Title, meta description, OpenGraph metadata, and inline SVG radar favicon (ready for Builder Day preview capture).
- `src/lib/supabase.ts` — Supabase JS client using `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (stored locally in `.env.local`, gitignored).
- `src/lib/matchSignals.ts` — Pure query/reference token extraction, "Why it matched" signal detection (topics, keywords, semantic bridge), and safe text highlighting.
- `src/App.tsx` — First-3-seconds auto-showcase query, shareable URL state (`?q=`, `?repo=`, `?compare=`, `?action=index`), dynamic language filter, keyboard shortcuts (`/` & `Esc`), 2-column workspace, saved collection view, Auth & Realtime hooks.
- `src/components/VectorRadar.tsx` — Interactive orbital SVG radar plotting cosine proximity from center query/reference node, smooth coordinate transitions, search pulse ring, and compared-repo halos.
- `src/components/RepoCard.tsx` — Repository card with similarity % badge & bar, "Why it matched" signals, keyword highlighting, expandable README excerpt drawer, Compare toggle, Find Similar, Upvote, Save, and GitHub link.
- `src/components/CompareReposModal.tsx` & `src/components/CompareTray.tsx` — Persistent comparison tray + 1 vs 1 Vector Comparator modal powered by `compare_repositories` RPC (cosine gauge, metrics, Topic Venn breakdown).
- `src/components/DemoQrModal.tsx` — Live Demo QR modal generating scannable local QR codes (`?action=index` or current view) with live Realtime counters.
- `src/components/IndexRepoModal.tsx` — Live GitHub URL / `owner/repo` indexer modal with categorized ecosystem quick presets.
- `src/components/AuthModal.tsx` — 1-click Guest Auth + Email/Password modal.
- `src/components/LivePulseSidebar.tsx` — Realtime Presence badge, live semantic query stream, and recently indexed repos.

---

## 2. Next Priorities (V2 Roadmap — High Impact for Scouts & Judges)

> **Reminder from Builder Day Rules:** Submit once (`supabase.com/builderday`) when the core feature works on a public URL with crisp title/description/icon, then continue polishing the live site up to minute 90. Keep pushing progressive commits to `origin/main`.

### P0 — Deploy Public Production URL
- [x] Linked Vercel project `reporadar` (`tokiohzs-projects`), configured `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` cleanly across Production/Preview/Development, and deployed V2 live to **https://reporadar-henna.vercel.app** (`dpl_2UqaTuU4RH9dKg1tFyCZyhhKw3rv`, HTTP 200 + live JS bundle verified against `ufyisopiajsapkiaftli.supabase.co`).
- [ ] Optional manual smoke-check in an **incognito browser window** on `https://reporadar-henna.vercel.app`:
  - Auto-showcase semantic search returns real similarity percentages and plots on `VectorRadar`.
  - "Find similar repos" & "1 vs 1 Compare" work via `find_similar_repositories` and `compare_repositories` RPCs.
  - Indexing a live GitHub repo updates the UI and broadcasts via Realtime.
  - 1-click Guest Auth persists Save & Upvote via RLS.

### P1 — First-3-Seconds "Wow" Experience (Scout Optimization)
- [x] **Auto-run a showcase semantic query on initial load** (with `logSearch: false` so it never spams Realtime) so any scout opening the URL sees the glowing orbital radar with real `% match` badges immediately without even typing first.
- [x] **Shareable Search & Similarity URLs** (`?q=...`, `?repo=owner/name`, `?compare=a,b`) + "Copy Link" button so anyone can share exact vector search views.
- [x] **"Why it Matched" Signals** on each `RepoCard`: highlight overlapping terms/topics between the user's query and the repository description/topics + expandable README excerpt preview drawer.

### P2 — Standout Developer Features
- [x] **1 vs 1 Repo Vector Comparator**: pick any 2 repositories (`CompareTray` + `CompareReposModal`) to inspect their direct `pgvector` cosine similarity score, shared vs unique topics, language, stars, license, and architecture summary side by side.
- [x] **Live Demo QR Mode ("Index Your Builder Day Repo")**: sleek header `QR Demo` button (`DemoQrModal`) generating scannable QR codes (`?action=index` or current radar view) with live Realtime developer/repo telemetry.
- [x] **Catalog Expansion**: expanded curated catalog to **60** real open-source repositories (**61** total in production including `Tokioh/reporadar`) across Mobile/Flutter/React Native, DevOps/K8s, Security, GameDev, Data/ML, and Core Web Tooling + categorized ecosystem quick presets in `IndexRepoModal`.

### P3 — Polish & Demo Readiness
- [x] Verify responsive mobile UX (compact header, stacked forms, responsive radar/comparator/QR modals).
- [x] Add crisp empty/error states (1-click recovery actions + dismissible errors), keyboard shortcuts (`/` to focus search, `Esc` to close modals/blur search), smooth radar transitions, and real-star catalog view without fake `50% match`.
- [x] Keep `bun run build` and `bun run lint` passing with **0 errors and 0 warnings** before every push.

---

## 3. Guardrails for Any Collaborating AI
1. **Never commit secrets**: `.env.local` and `.supabase_db_pass.local` are gitignored. Never expose `service_role` keys in client code (`src/`).
2. **Use `bun` / `bunx`** (PowerShell execution policy blocks `npx.ps1`; `bun` and `bunx` work natively).
3. **Database changes**: always add a timestamped SQL migration in `supabase/migrations/`, keep RLS enabled on every `public` table, avoid `SECURITY DEFINER` RPCs in `public`, and push with `bunx supabase db push --remote=ufyisopiajsapkiaftli`.
4. **Edge Functions**: deploy with `bunx supabase functions deploy <name> --remote=ufyisopiajsapkiaftli --no-verify-jwt --yes`.
5. **Commit & push progressively** to `https://github.com/Tokioh/reporadar` after each meaningful milestone.
