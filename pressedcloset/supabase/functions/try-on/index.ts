import { cors, json, providerName, requireUser } from '../_shared/guard.ts'

const PROMPT =
  "Keep the person's face, body shape, pose and background unchanged. Replace only the clothing with the provided garments. Preserve each garment's color, pattern, logo and length."

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    await requireUser(req)
    const body = await req.json()
    if (body.minor === true) return json({ error: 'Photos of minors are not allowed.' }, 400)
    const provider = providerName('tryon')
    if (provider !== 'mock') {
      return json({ error: `Try-on provider ${provider} is not enabled yet.` }, 501)
    }
    return json({
      provider: 'mock',
      prompt: PROMPT,
      mode: body.mode ?? 'quick',
      cache_key: body.cache_key,
      note: 'Quick mode and the mock photo pass run in the browser until a paid try-on vendor is chosen.',
      retention: 'no-store',
      estimated_cost_usd: 0,
    })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Failed' }, 401)
  }
})
