import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { cors, json, requireUser } from '../_shared/guard.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { user } = await requireUser(req)
    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )
    const tables = ['tryon_results', 'body_profiles', 'outfit_feedback', 'outfit_suggestions', 'outfits', 'iron_logs', 'wear_logs', 'usage_events', 'items']
    for (const table of tables) {
      await admin.from(table).delete().eq('user_id', user.id)
    }
    await admin.storage.from('wardrobe').remove([`${user.id}`])
    await admin.storage.from('body').remove([`${user.id}`])
    await admin.auth.admin.deleteUser(user.id)
    return json({ ok: true })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Failed' }, 401)
  }
})
