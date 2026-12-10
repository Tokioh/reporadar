import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { generateEmbedding } from '../_shared/embed.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const startedAt = performance.now()

  try {
    const body = await req.json()
    const query = typeof body.query === 'string' ? body.query.trim() : ''
    const matchThreshold =
      typeof body.matchThreshold === 'number' ? Math.max(0.05, Math.min(0.95, body.matchThreshold)) : 0.25
    const matchCount =
      typeof body.matchCount === 'number' ? Math.max(1, Math.min(40, Math.floor(body.matchCount))) : 20
    const language = typeof body.language === 'string' && body.language.trim() ? body.language.trim() : null
    const minStars = typeof body.minStars === 'number' && body.minStars > 0 ? Math.floor(body.minStars) : 0
    const logSearch = body.logSearch !== false

    if (!query || query.length < 2) {
      return jsonResponse({ error: 'Please provide a search description (at least 2 characters).' }, 400)
    }

    const embedding = await generateEmbedding(query)

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, serviceRoleKey)

    const { data, error } = await supabase.rpc('match_repositories', {
      query_embedding: embedding,
      match_threshold: matchThreshold,
      match_count: matchCount,
      filter_language: language,
      min_stars: minStars,
    })

    if (error) {
      console.error('match_repositories error:', error)
      return jsonResponse({ error: error.message }, 500)
    }

    const results = data ?? []
    const top = results[0] ?? null

    // Record live search pulse (non-blocking best-effort) unless explicitly suppressed (e.g., auto-showcase)
    if (logSearch) {
      await supabase.from('search_logs').insert({
        query: query.slice(0, 200),
        result_count: results.length,
        top_match_name: top?.full_name ?? null,
        top_similarity: top?.similarity ?? null,
      })
    }

    const latencyMs = Math.round(performance.now() - startedAt)

    return jsonResponse({
      query,
      results,
      latencyMs,
      model: 'Supabase/gte-small',
      dimensions: embedding.length,
    })
  } catch (err) {
    console.error('semantic-search error:', err)
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected search error' },
      500
    )
  }
})
