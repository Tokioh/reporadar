-- RepoRadar V2: Covering FK index for repositories.indexed_by + compare_repositories RPC

-- 1. Covering index for repositories.indexed_by FK (resolves unindexed_foreign_keys advisor)
create index if not exists idx_repositories_indexed_by
  on public.repositories (indexed_by);

-- 2. Repo-to-Repo Vector & Topic Comparison RPC
create or replace function public.compare_repositories(
  repo_a_id uuid,
  repo_b_id uuid
)
returns table (
  cosine_similarity double precision,
  shared_topics text[],
  unique_to_a text[],
  unique_to_b text[],
  same_language boolean
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    1 - (a.embedding <=> b.embedding) as cosine_similarity,
    coalesce(
      (
        select array_agg(t order by t)
        from (
          select lower(x) as t from unnest(a.topics) as x
          intersect
          select lower(y) as t from unnest(b.topics) as y
        ) s
      ),
      '{}'::text[]
    ) as shared_topics,
    coalesce(
      (
        select array_agg(t order by t)
        from (
          select lower(x) as t from unnest(a.topics) as x
          except
          select lower(y) as t from unnest(b.topics) as y
        ) s
      ),
      '{}'::text[]
    ) as unique_to_a,
    coalesce(
      (
        select array_agg(t order by t)
        from (
          select lower(y) as t from unnest(b.topics) as y
          except
          select lower(x) as t from unnest(a.topics) as x
        ) s
      ),
      '{}'::text[]
    ) as unique_to_b,
    (
      a.language is not null
      and b.language is not null
      and lower(a.language) = lower(b.language)
    ) as same_language
  from public.repositories a
  join public.repositories b
    on b.id = repo_b_id
  where a.id = repo_a_id
    and a.embedding is not null
    and b.embedding is not null;
$$;

grant execute on function public.compare_repositories(uuid, uuid) to anon, authenticated;
