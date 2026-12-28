import { cors, json, providerName, requireUser } from '../_shared/guard.ts'

const PROMPT =
  'Same garment, same color, pattern, texture and logo. Remove wrinkles and creases, make the fabric look freshly ironed and flat, centered, front view, clean white or light-grey background, soft studio lighting. Do not change the design.'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    await requireUser(req)
    const body = await req.json()
    const provider = providerName('image')
    // Paid providers stay unimplemented until the owner chooses one.
    // Keys are read only here, never by the browser.
    if (provider !== 'mock') {
      return json({
        error: `Provider ${provider} is configured but not enabled in this build. Switch IMAGE_EDIT_PROVIDER back to mock or ask to wire the chosen vendor.`,
        prompt: PROMPT,
      }, 501)
    }
    return json({
      provider: 'mock',
      prompt: PROMPT,
      image: body.image,
      note: 'Demo mode returns the source image. The browser mock composites a catalog preview locally.',
      retention: 'no-store',
      estimated_cost_usd: 0,
    })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Failed' }, 401)
  }
})
