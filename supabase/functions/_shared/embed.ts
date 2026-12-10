// Native Supabase Edge Runtime inference — zero external AI API key required
declare const Supabase: {
  ai: {
    Session: new (model: string) => {
      run: (
        input: string,
        options?: { mean_pool?: boolean; normalize?: boolean }
      ) => Promise<number[]>
    }
  }
}

let cachedSession: InstanceType<typeof Supabase.ai.Session> | null = null

export function getEmbeddingSession() {
  if (!cachedSession) {
    cachedSession = new Supabase.ai.Session('gte-small')
  }
  return cachedSession
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const session = getEmbeddingSession()
  const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 1800)
  const output = await session.run(cleaned, {
    mean_pool: true,
    normalize: true,
  })
  return Array.from(output)
}

export function buildRepoDocument(repo: {
  full_name: string
  description: string
  language?: string | null
  topics?: string[]
  readme_excerpt?: string
}): string {
  const parts = [
    `Repository: ${repo.full_name}`,
    repo.description ? `Description: ${repo.description}` : '',
    repo.language ? `Primary Language: ${repo.language}` : '',
    repo.topics && repo.topics.length > 0 ? `Topics: ${repo.topics.join(', ')}` : '',
    repo.readme_excerpt ? `Details: ${repo.readme_excerpt}` : '',
  ].filter(Boolean)

  return parts.join('. ')
}

export function parseGitHubRepoInput(input: string): { owner: string; name: string } | null {
  const trimmed = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '')

  // Match full GitHub URL
  const urlMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i
  )
  if (urlMatch) {
    return { owner: urlMatch[1], name: urlMatch[2] }
  }

  // Match owner/repo shorthand
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
  if (shortMatch) {
    return { owner: shortMatch[1], name: shortMatch[2] }
  }

  return null
}

export function cleanMarkdownExcerpt(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900)
}
