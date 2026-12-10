-- RepoRadar V3: Full-Text Search (tsvector + GIN) + Reciprocal Rank Fusion (RRF) Hybrid Search RPC

-- 1. Add fts tsvector column to public.repositories
alter table public.repositories
  add column if not exists fts tsvector;

-- 2. Trigger function to keep fts synced without non-IMMUTABLE generated columns
create or replace function public.update_repositories_fts()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.fts :=
    setweight(to_tsvector('simple', coalesce(new.full_name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.full_name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(array_to_string(new.topics, ' '), '')), 'A') ||
    setweight(to_tsvector('english', coalesce(array_to_string(new.topics, ' '), '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(new.language, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.description, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.readme_excerpt, '')), 'C');
  return new;
end;
$$;

revoke all on function public.update_repositories_fts() from public;
revoke all on function public.update_repositories_fts() from anon;
revoke all on function public.update_repositories_fts() from authenticated;

drop trigger if exists trg_repositories_fts on public.repositories;
create trigger trg_repositories_fts
before insert or update of full_name, description, readme_excerpt, topics, language
on public.repositories
for each row execute function public.update_repositories_fts();

-- 3. Backfill all existing rows and create GIN index
update public.repositories
set fts =
  setweight(to_tsvector('simple', coalesce(full_name, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(full_name, '')), 'A') ||
  setweight(to_tsvector('simple', coalesce(array_to_string(topics, ' '), '')), 'A') ||
  setweight(to_tsvector('english', coalesce(array_to_string(topics, ' '), '')), 'A') ||
  setweight(to_tsvector('simple', coalesce(language, '')), 'B') ||
  setweight(to_tsvector('english', coalesce(description, '')), 'B') ||
  setweight(to_tsvector('english', coalesce(readme_excerpt, '')), 'C');

create index if not exists idx_repositories_fts
  on public.repositories
  using gin (fts);

-- 4. Hybrid Search RPC supporting 'hybrid' (RRF), 'semantic' (pgvector), and 'keyword' (FTS)
create or replace function public.hybrid_search_repositories(
  query_text text,
  query_embedding extensions.vector(384),
  match_threshold double precision default 0.5,
  match_count integer default 24,
  filter_language text default null,
  min_stars integer default 0,
  search_mode text default 'hybrid',
  rrf_k integer default 50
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
  similarity double precision,
  fts_rank double precision,
  rrf_score double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with params as (
    select
      nullif(trim(coalesce(query_text, '')), '') as clean_query,
      lower(coalesce(nullif(trim(search_mode), ''), 'hybrid')) as mode,
      coalesce(match_threshold, 0.5) as threshold,
      least(greatest(coalesce(match_count, 24), 1), 50) as lim,
      greatest(coalesce(rrf_k, 50), 1) as k
  ),
  tsq as (
    select
      case
        when p.clean_query is null then null::tsquery
        else nullif(websearch_to_tsquery('english', p.clean_query), ''::tsquery)
      end as tsq_en,
      case
        when p.clean_query is null then null::tsquery
        else nullif(websearch_to_tsquery('simple', p.clean_query), ''::tsquery)
      end as tsq_simple,
      p.mode,
      p.threshold,
      p.lim,
      p.k
    from params p
  ),
  filtered as (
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
      (1.0 - (r.embedding <=> query_embedding))::double precision as sim,
      case
        when (t.tsq_en is not null and r.fts @@ t.tsq_en)
          or (t.tsq_simple is not null and r.fts @@ t.tsq_simple)
        then greatest(
          case
            when t.tsq_en is not null and r.fts @@ t.tsq_en
            then ts_rank_cd(r.fts, t.tsq_en)::double precision
            else 0.0::double precision
          end,
          case
            when t.tsq_simple is not null and r.fts @@ t.tsq_simple
            then ts_rank_cd(r.fts, t.tsq_simple)::double precision
            else 0.0::double precision
          end
        )
        else 0.0::double precision
      end as kw_score
    from public.repositories r
    cross join tsq t
    where r.embedding is not null
      and (filter_language is null or filter_language = '' or lower(r.language) = lower(filter_language))
      and r.stars >= coalesce(min_stars, 0)
  ),
  semantic_top as (
    select
      f.id,
      row_number() over (order by f.sim desc, f.stars desc) as sem_rank
    from filtered f
    cross join tsq t
    where t.mode not in ('semantic', 'keyword')
      and f.sim >= t.threshold
    order by f.sim desc, f.stars desc
    limit 40
  ),
  keyword_top as (
    select
      f.id,
      row_number() over (order by f.kw_score desc, f.stars desc) as kw_rank
    from filtered f
    cross join tsq t
    where t.mode not in ('semantic', 'keyword')
      and f.kw_score > 0.0
    order by f.kw_score desc, f.stars desc
    limit 40
  ),
  hybrid_rrf as (
    select
      coalesce(s.id, k.id) as id,
      (
        coalesce(1.0::double precision / (t.k + s.sem_rank), 0.0::double precision) +
        coalesce(1.2::double precision / (t.k + k.kw_rank), 0.0::double precision)
      )::double precision as rrf_score
    from semantic_top s
    full outer join keyword_top k on s.id = k.id
    cross join tsq t
  ),
  combined as (
    select
      f.id,
      f.full_name,
      f.owner,
      f.name,
      f.description,
      f.readme_excerpt,
      f.html_url,
      f.homepage_url,
      f.avatar_url,
      f.language,
      f.topics,
      f.stars,
      f.forks,
      f.open_issues,
      f.license,
      f.upvotes_count,
      f.created_at,
      f.sim as similarity,
      f.kw_score as fts_rank,
      f.sim as rrf_score
    from filtered f
    cross join tsq t
    where t.mode = 'semantic'
      and f.sim >= t.threshold

    union all

    select
      f.id,
      f.full_name,
      f.owner,
      f.name,
      f.description,
      f.readme_excerpt,
      f.html_url,
      f.homepage_url,
      f.avatar_url,
      f.language,
      f.topics,
      f.stars,
      f.forks,
      f.open_issues,
      f.license,
      f.upvotes_count,
      f.created_at,
      f.sim as similarity,
      f.kw_score as fts_rank,
      f.kw_score as rrf_score
    from filtered f
    cross join tsq t
    where t.mode = 'keyword'
      and f.kw_score > 0.0

    union all

    select
      f.id,
      f.full_name,
      f.owner,
      f.name,
      f.description,
      f.readme_excerpt,
      f.html_url,
      f.homepage_url,
      f.avatar_url,
      f.language,
      f.topics,
      f.stars,
      f.forks,
      f.open_issues,
      f.license,
      f.upvotes_count,
      f.created_at,
      f.sim as similarity,
      f.kw_score as fts_rank,
      h.rrf_score
    from hybrid_rrf h
    join filtered f on f.id = h.id
    cross join tsq t
    where t.mode not in ('semantic', 'keyword')
  )
  select
    c.id,
    c.full_name,
    c.owner,
    c.name,
    c.description,
    c.readme_excerpt,
    c.html_url,
    c.homepage_url,
    c.avatar_url,
    c.language,
    c.topics,
    c.stars,
    c.forks,
    c.open_issues,
    c.license,
    c.upvotes_count,
    c.created_at,
    c.similarity,
    c.fts_rank,
    c.rrf_score
  from combined c
  cross join tsq t
  order by
    c.rrf_score desc,
    case when t.mode = 'keyword' then c.stars::double precision else c.similarity end desc,
    c.similarity desc,
    c.stars desc
  limit (select lim from params);
$$;

grant execute on function public.hybrid_search_repositories(text, extensions.vector, double precision, integer, text, integer, text, integer) to anon, authenticated;
