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

const GITHUB_SEARCH_STOP_WORDS = new Set([
  'the',
  'and',
  'with',
  'for',
  'in',
  'a',
  'an',
  'to',
  'of',
  'or',
  'on',
  'by',
  'is',
  'are',
  'that',
  'this',
  'build',
  'want',
  'app',
  'apps',
  'repo',
  'repos',
  'repositories',
  'open',
  'source',
  'using',
  'from',
  'into',
  'your',
  'para',
  'con',
  'una',
  'uno',
  'los',
  'las',
  'ver',
  'buscar',
  'hacer',
  'crear',
  'que',
  'como',
  'por',
  'del',
  'en',
  'de',
])

/**
 * Builds concise primary and fallback GitHub search queries from natural-language input.
 */
export function buildGitHubSearchQuery(
  rawQuery: string,
  language?: string | null,
  minStars?: number
): { primary: string; fallback: string } {
  const normalized = rawQuery
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  const rawTokens = normalized.match(/[a-z0-9+#-]+/g) ?? []
  const seen = new Set<string>()
  const meaningful: string[] = []

  for (const raw of rawTokens) {
    const token = raw.replace(/^-+|-+$/g, '')
    if (!token || !/[a-z0-9]/.test(token)) continue
    if (GITHUB_SEARCH_STOP_WORDS.has(token)) continue
    if (!seen.has(token)) {
      seen.add(token)
      meaningful.push(token)
    }
  }

  const trimmedRaw = rawQuery.trim()
  const primaryBase = meaningful.length > 0 ? meaningful.slice(0, 4).join(' ') : trimmedRaw
  const fallbackBase = meaningful.length > 0 ? meaningful.slice(0, 2).join(' ') : trimmedRaw

  const qualifiers: string[] = []
  const trimmedLang = typeof language === 'string' ? language.trim() : ''
  if (trimmedLang) {
    qualifiers.push(/\s/.test(trimmedLang) ? `language:"${trimmedLang}"` : `language:${trimmedLang}`)
  }
  if (typeof minStars === 'number' && Number.isFinite(minStars) && minStars > 0) {
    qualifiers.push(`stars:>=${Math.floor(minStars)}`)
  }

  const suffix = qualifiers.length > 0 ? ` ${qualifiers.join(' ')}` : ''
  return {
    primary: `${primaryBase}${suffix}`.trim(),
    fallback: `${fallbackBase}${suffix}`.trim(),
  }
}
