import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export async function requireUser(req: Request) {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } },
  )
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) throw new Error('Unauthorized')
  return { supabase, user: data.user }
}

export function providerName(kind: 'image' | 'llm' | 'tryon'): string {
  if (kind === 'image') return Deno.env.get('IMAGE_EDIT_PROVIDER') ?? 'mock'
  if (kind === 'llm') return Deno.env.get('LLM_PROVIDER') ?? 'mock'
  return Deno.env.get('TRYON_PROVIDER') ?? 'mock'
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}
