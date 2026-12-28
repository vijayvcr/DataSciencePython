import { cors, json, providerName, requireUser } from '../_shared/guard.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    await requireUser(req)
    const provider = providerName('llm')
    if (provider !== 'mock') {
      return json({ error: `Tagging provider ${provider} is not enabled yet.` }, 501)
    }
    return json({
      provider: 'mock',
      tags: null,
      note: 'Client mock tagging fills category, colors, pattern, season, formality, warmth, and fabric.',
      estimated_cost_usd: 0,
    })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Failed' }, 401)
  }
})
