-- RepoRadar: Semantic GitHub Repository Search powered by Supabase pgvector
-- Extensions
create extension if not exists vector with schema extensions;

-- 1. Repositories table with 384-dim gte-small embeddings
create table if not exists public.repositories (
  id uuid primary key default gen_random_uuid(),
  full_name text not null unique,
  owner text not null,
  name text not null,
  description text not null default '',
  readme_excerpt text not null default '',
  html_url text not null,
  homepage_url text,
  avatar_url text,
  language text,
  topics text[] not null default '{}',
  stars integer not null default 0,
  forks integer not null default 0,
  open_issues integer not null default 0,
  license text,
  upvotes_count integer not null default 0,
  indexed_by uuid references auth.users(id) on delete set null,
  embedding extensions.vector(384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for fast vector + hybrid search
create index if not exists idx_repositories_embedding
  on public.repositories
  using hnsw (embedding extensions.vector_cosine_ops);

create index if not exists idx_repositories_language
  on public.repositories (language);

create index if not exists idx_repositories_stars
  on public.repositories (stars desc);

create index if not exists idx_repositories_created_at
  on public.repositories (created_at desc);

-- 2. Saved repositories (user bookmarks / collections)
create table if not exists public.saved_repositories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  repository_id uuid not null references public.repositories(id) on delete cascade,
  collection_name text not null default 'Saved',
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, repository_id)
);

create index if not exists idx_saved_repositories_user_id
  on public.saved_repositories (user_id);

create index if not exists idx_saved_repositories_repo_id
  on public.saved_repositories (repository_id);

-- 3. Community upvotes
create table if not exists public.repo_upvotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  repository_id uuid not null references public.repositories(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, repository_id)
);

create index if not exists idx_repo_upvotes_user_id
  on public.repo_upvotes (user_id);

create index if not exists idx_repo_upvotes_repo_id
  on public.repo_upvotes (repository_id);

-- 4. Live semantic search pulse log
create table if not exists public.search_logs (
  id uuid primary key default gen_random_uuid(),
  query text not null,
  result_count integer not null default 0,
  top_match_name text,
  top_similarity double precision,
  created_at timestamptz not null default now()
);

create index if not exists idx_search_logs_created_at
  on public.search_logs (created_at desc);

-- Enable RLS on every public table
alter table public.repositories enable row level security;
alter table public.saved_repositories enable row level security;
alter table public.repo_upvotes enable row level security;
alter table public.search_logs enable row level security;

-- Explicit grants for Data API exposure
grant usage on schema public to anon, authenticated;
grant select on public.repositories to anon, authenticated;
grant select on public.search_logs to anon, authenticated;
grant select, insert, update, delete on public.saved_repositories to authenticated;
grant select on public.repo_upvotes to anon, authenticated;
grant insert, delete on public.repo_upvotes to authenticated;

-- RLS Policies: repositories (public read; writes through Edge Functions)
create policy "Public can read indexed repositories"
  on public.repositories
  for select
  to anon, authenticated
  using (true);

-- RLS Policies: saved_repositories (strict per-user ownership)
create policy "Users can view their own saved repositories"
  on public.saved_repositories
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can save repositories"
  on public.saved_repositories
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own saved repositories"
  on public.saved_repositories
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can remove their own saved repositories"
  on public.saved_repositories
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS Policies: repo_upvotes
create policy "Public can view repository upvotes"
  on public.repo_upvotes
  for select
  to anon, authenticated
  using (true);

create policy "Authenticated users can upvote repositories"
  on public.repo_upvotes
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can remove their own upvotes"
  on public.repo_upvotes
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS Policies: search_logs
create policy "Public can read recent semantic search pulse"
  on public.search_logs
  for select
  to anon, authenticated
  using (true);

-- Trigger to keep upvotes_count synced
create or replace function public.handle_repo_upvote_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.repositories
    set upvotes_count = upvotes_count + 1
    where id = new.repository_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.repositories
    set upvotes_count = greatest(0, upvotes_count - 1)
    where id = old.repository_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_repo_upvote_change on public.repo_upvotes;
create trigger trg_repo_upvote_change
after insert or delete on public.repo_upvotes
for each row execute function public.handle_repo_upvote_change();

-- RPC 1: Semantic + Hybrid Search with pgvector cosine similarity
create or replace function public.match_repositories(
  query_embedding extensions.vector(384),
  match_threshold double precision default 0.2,
  match_count integer default 24,
  filter_language text default null,
  min_stars integer default 0
)
returns table (
  id uuid,
  full_name text,
  owner text,
  name text,
  description text,
  readme_excerpt text,
  html_url text,
  homepage_url text,
  avatar_url text,
  language text,
  topics text[],
  stars integer,
  forks integer,
  open_issues integer,
  license text,
  upvotes_count integer,
  created_at timestamptz,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    r.id,
    r.full_name,
    r.owner,
    r.name,
    r.description,
    r.readme_excerpt,
    r.html_url,
    r.homepage_url,
    r.avatar_url,
    r.language,
    r.topics,
    r.stars,
    r.forks,
    r.open_issues,
    r.license,
    r.upvotes_count,
    r.created_at,
    1 - (r.embedding <=> query_embedding) as similarity
  from public.repositories r
  where r.embedding is not null
    and (1 - (r.embedding <=> query_embedding)) >= match_threshold
    and (filter_language is null or filter_language = '' or lower(r.language) = lower(filter_language))
    and r.stars >= coalesce(min_stars, 0)
  order by r.embedding <=> query_embedding asc
  limit least(coalesce(match_count, 24), 50);
$$;

-- RPC 2: Repo-to-Repo Vector Similarity Search
create or replace function public.find_similar_repositories(
  target_repo_id uuid,
  match_count integer default 12
)
returns table (
  id uuid,
  full_name text,
  owner text,
  name text,
  description text,
  readme_excerpt text,
  html_url text,
  homepage_url text,
  avatar_url text,
  language text,
  topics text[],
  stars integer,
  forks integer,
  open_issues integer,
  license text,
  upvotes_count integer,
  created_at timestamptz,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with target as (
    select embedding
    from public.repositories
    where id = target_repo_id
      and embedding is not null
    limit 1
  )
  select
    r.id,
    r.full_name,
    r.owner,
    r.name,
    r.description,
    r.readme_excerpt,
    r.html_url,
    r.homepage_url,
    r.avatar_url,
    r.language,
    r.topics,
    r.stars,
    r.forks,
    r.open_issues,
    r.license,
    r.upvotes_count,
    r.created_at,
    1 - (r.embedding <=> target.embedding) as similarity
  from public.repositories r, target
  where r.id <> target_repo_id
    and r.embedding is not null
  order by r.embedding <=> target.embedding asc
  limit least(coalesce(match_count, 12), 30);
$$;

grant execute on function public.match_repositories(extensions.vector, double precision, integer, text, integer) to anon, authenticated;
grant execute on function public.find_similar_repositories(uuid, integer) to anon, authenticated;

-- Enable Supabase Realtime for live repository indexing & search pulse
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'repositories'
  ) then
    alter publication supabase_realtime add table public.repositories;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'search_logs'
  ) then
    alter publication supabase_realtime add table public.search_logs;
  end if;
end $$;
