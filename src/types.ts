export interface Repository {
  id: string
  full_name: string
  owner: string
  name: string
  description: string
  readme_excerpt: string
  html_url: string
  homepage_url: string | null
  avatar_url: string | null
  language: string | null
  topics: string[]
  stars: number
  forks: number
  open_issues: number
  license: string | null
  upvotes_count: number
  created_at: string
  similarity?: number
  fts_rank?: number
  rrf_score?: number
}

export type SearchMode = 'hybrid' | 'semantic' | 'keyword'

export interface SearchTelemetry {
  searchMode: SearchMode
  latencyMs: number
  embedLatencyMs?: number
  dbLatencyMs?: number
  dimensions?: number
  queryVectorPreview?: number[]
  githubExpanded?: boolean
  newlyIndexedCount?: number
  newlyIndexedNames?: string[]
  githubRateLimited?: boolean
}

export interface SavedRepoItem extends Repository {
  saved_id: string
  collection_name: string
  note: string
  saved_at: string
}

export interface SearchLog {
  id: string
  query: string
  result_count: number
  top_match_name: string | null
  top_similarity: number | null
  created_at: string
}

export interface SavedRepositoryRow {
  id: string
  user_id: string
  repository_id: string
  collection_name: string
  note: string
  created_at: string
  repositories?: Repository
}

export type ActiveView = 'search' | 'saved'

export interface RepoComparison {
  cosine_similarity: number
  shared_topics: string[]
  unique_to_a: string[]
  unique_to_b: string[]
  same_language: boolean
}
