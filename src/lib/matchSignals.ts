import type { Repository } from '../types'

export interface MatchSignals {
  matchedTopics: string[]
  matchedKeywords: string[]
  sharedLanguage: boolean
  isSemanticBridge: boolean
  summary: string
}

const STOP_WORDS = new Set([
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
  'los',
  'las',
  'que',
  'como',
])

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchesTokenInText(textLower: string, token: string): boolean {
  if (!textLower) return false
  if (token.length === 2) {
    return new RegExp(`\\b${escapeRegex(token)}\\b`).test(textLower)
  }
  return textLower.includes(token)
}

function matchesTopicToken(topicLower: string, token: string): boolean {
  if (token.length === 2 || topicLower.length === 2) {
    return topicLower === token
  }
  return topicLower.includes(token) || token.includes(topicLower)
}

/**
 * Extract normalized, deduplicated alphanumeric/hyphen tokens of length >= 2,
 * excluding common English and Spanish stop words.
 */
export function extractQueryTokens(text: string): string[] {
  if (!text) return []
  const matches = text.toLowerCase().match(/[a-z0-9][a-z0-9-]*/g)
  if (!matches) return []

  const seen = new Set<string>()
  const tokens: string[] = []

  for (const raw of matches) {
    const token = raw.replace(/-+$/, '')
    if (token.length < 2 || STOP_WORDS.has(token) || seen.has(token)) {
      continue
    }
    seen.add(token)
    tokens.push(token)
  }

  return tokens
}

/**
 * Compute explainability signals showing why a repository matched a natural-language
 * query or a reference repository in vector similarity search.
 */
export function computeMatchSignals(
  repo: Repository,
  context: { query?: string; referenceRepo?: Repository | null },
): MatchSignals {
  const repoTopics = repo.topics ?? []
  let matchedTopics: string[] = []
  let matchedKeywords: string[] = []
  let sharedLanguage = false

  if (context.referenceRepo) {
    const ref = context.referenceRepo
    const refTopicSet = new Set((ref.topics ?? []).map((t) => t.toLowerCase()))
    const seenTopics = new Set<string>()

    for (const topic of repoTopics) {
      const lower = topic.toLowerCase()
      if (refTopicSet.has(lower) && !seenTopics.has(lower)) {
        seenTopics.add(lower)
        matchedTopics.push(topic)
      }
    }

    sharedLanguage = Boolean(
      repo.language &&
        ref.language &&
        repo.language.toLowerCase() === ref.language.toLowerCase(),
    )

    const refTokens = extractQueryTokens(ref.description ?? '')
    const targetText = `${repo.description ?? ''} ${repo.readme_excerpt ?? ''}`.toLowerCase()
    matchedKeywords = refTokens
      .filter((tok) => matchesTokenInText(targetText, tok))
      .slice(0, 6)
  } else if (context.query && context.query.trim()) {
    const tokens = extractQueryTokens(context.query)
    const seenTopics = new Set<string>()

    for (const topic of repoTopics) {
      const lower = topic.toLowerCase()
      if (!seenTopics.has(lower) && tokens.some((tok) => matchesTopicToken(lower, tok))) {
        seenTopics.add(lower)
        matchedTopics.push(topic)
      }
    }

    sharedLanguage = Boolean(
      repo.language &&
        tokens.some((tok) => tok === repo.language!.toLowerCase()),
    )

    const searchable = `${repo.description ?? ''} ${repo.readme_excerpt ?? ''} ${repo.full_name ?? ''}`.toLowerCase()
    matchedKeywords = tokens
      .filter((tok) => matchesTokenInText(searchable, tok))
      .slice(0, 6)
  }

  const isSemanticBridge = Boolean(
    typeof repo.similarity === 'number' &&
      repo.similarity >= 0.72 &&
      matchedTopics.length === 0 &&
      matchedKeywords.length <= 1,
  )

  let summary: string
  if (matchedTopics.length > 0) {
    summary = `Matched topics: ${matchedTopics.slice(0, 3).map((t) => `#${t}`).join(', ')}`
  } else if (matchedKeywords.length > 0) {
    summary = `Keywords: ${matchedKeywords.slice(0, 4).join(', ')}`
  } else if (sharedLanguage && repo.language) {
    summary = `Aligned stack: ${repo.language}`
  } else {
    summary = 'Conceptual vector match via gte-small embeddings'
  }

  return {
    matchedTopics,
    matchedKeywords,
    sharedLanguage,
    isSemanticBridge,
    summary,
  }
}

/**
 * Split text into highlighted and plain segments without using HTML injection.
 */
export function highlightTextParts(
  text: string,
  keywords: string[],
): Array<{ text: string; match: boolean }> {
  if (!text) return [{ text: text ?? '', match: false }]

  const seen = new Set<string>()
  const valid = keywords
    .map((k) => k.trim())
    .filter((k) => {
      if (k.length < 2) return false
      const lower = k.toLowerCase()
      if (seen.has(lower)) return false
      seen.add(lower)
      return true
    })
    .sort((a, b) => b.length - a.length)

  if (valid.length === 0) {
    return [{ text, match: false }]
  }

  const patterns = valid.map((kw) =>
    kw.length === 2 ? `\\b${escapeRegex(kw)}\\b` : escapeRegex(kw),
  )
  const splitRegex = new RegExp(`(${patterns.join('|')})`, 'gi')
  const matchRegex = new RegExp(`^(?:${patterns.join('|')})$`, 'i')

  const parts = text
    .split(splitRegex)
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      match: matchRegex.test(part),
    }))

  return parts.length > 0 ? parts : [{ text, match: false }]
}
