import { cors, json, providerName, requireUser } from '../_shared/guard.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { supabase, user } = await requireUser(req)
    const body = await req.json()
    const allowed = new Set<string>((body.item_ids ?? []) as string[])
    const { data } = await supabase.from('items').select('id').eq('user_id', user.id).in('id', [...allowed])
    const owned = new Set((data ?? []).map((row: { id: string }) => row.id))
    const outfits = ((body.outfits ?? []) as { item_ids: string[]; reason: string; score: number }[])
      .filter((outfit) => outfit.item_ids.every((id) => owned.has(id)))
      .slice(0, 10)

    const provider = providerName('llm')
    if (provider !== 'mock') {
      return json({ error: `LLM provider ${provider} is not enabled yet.` }, 501)
    }

    return json({
      provider: 'mock',
      outfits: outfits.slice(0, 5).map((outfit, index) => ({
        outfit_name: `Look ${index + 1}`,
        item_ids: outfit.item_ids,
        reason: outfit.reason,
        occasion: body.occasion ?? 'casual',
        confidence: Math.min(0.95, (outfit.score ?? 70) / 100),
      })),
      estimated_cost_usd: 0,
    })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Failed' }, 401)
  }
})
