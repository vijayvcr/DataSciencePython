import { createClient } from 'npm:@supabase/supabase-js@2'
import { type Backend, clearFiles, type Context, handleAction } from '../_shared/handlers.ts'
import { createOpenAi } from '../_shared/openai.ts'
import { ServiceError } from '../_shared/provider.ts'

const env = (name: string) => Deno.env.get(name)?.trim() || undefined

function key(dictionary: string, single: string, legacy: string): string {
  const raw = env(dictionary)
  if (raw) {
    const parsed = JSON.parse(raw) as Record<string, string>
    const value = parsed.default ?? Object.values(parsed)[0]
    if (value) return value
  }
  return env(single) ?? env(legacy) ?? ''
}

const supabaseUrl = env('SUPABASE_URL') ?? ''
const admin = createClient(supabaseUrl, key('SUPABASE_SECRET_KEYS', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
})

const origins = (env('APP_ORIGINS') ?? 'https://pressed-closet.apps.grok.bot,http://localhost:5174,http://127.0.0.1:5174')
  .split(',').map((origin) => origin.trim()).filter(Boolean)

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    ...(origins.includes(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
    Vary: 'Origin',
  }
}

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

function backend(userId: string): Backend {
  return {
    async one(table, match) {
      return check(await admin.from(table).select('*').match(match).limit(1).maybeSingle())
    },
    async many(table, match, ids) {
      const query = admin.from(table).select('*').match(match)
      return check(await (ids ? query.in('id', ids) : query)) ?? []
    },
    async insert(table, row) {
      check(await admin.from(table).insert(row))
    },
    async update(table, match, patch) {
      return (check(await admin.from(table).update(patch).match(match).select('id')) ?? []).length
    },
    async remove(table, match) {
      check(await admin.from(table).delete().match(match))
    },
    async reserve(kind, provider, hourly, daily) {
      return check(await admin.rpc('reserve_ai_call', { p_user: userId, p_kind: kind, p_provider: provider, p_hourly: hourly, p_daily: daily }))
    },
    async download(bucket, path) {
      const { data, error } = await admin.storage.from(bucket).download(path)
      if (error || !data) throw new ServiceError('Photo not found. Upload it again.', 404)
      return new Uint8Array(await data.arrayBuffer())
    },
    async upload(bucket, path, bytes, type) {
      check(await admin.storage.from(bucket).upload(path, new Blob([bytes as BlobPart], { type }), { contentType: type, upsert: false }))
    },
    async list(bucket, folder) {
      const files = check(await admin.storage.from(bucket).list(folder, { limit: 100 })) ?? []
      return files.map((file) => `${folder}/${file.name}`)
    },
    async deleteFiles(bucket, paths) {
      const { error } = await admin.storage.from(bucket).remove(paths)
      if (error) throw new Error(error.message)
    },
  }
}

async function safetyId(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pressedcloset:${userId}`))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function providerFor(user: { id: string; email?: string; email_confirmed_at?: string }) {
  const apiKey = env('OPENAI_API_KEY')
  const choice = env('AI_PROVIDER') ?? (apiKey ? 'openai' : 'mock')
  if (choice === 'mock') return null
  if (choice !== 'openai' || !apiKey) throw new ServiceError('Set AI_PROVIDER to openai and add OPENAI_API_KEY in Edge Function secrets.', 500)
  const allowed = env('AI_ALLOWED_EMAILS')?.toLowerCase().split(',').map((email) => email.trim())
  if (allowed && !(user.email && user.email_confirmed_at && allowed.includes(user.email.toLowerCase()))) return null
  return createOpenAi({
    apiKey,
    safetyId: await safetyId(user.id),
    textModel: env('OPENAI_TEXT_MODEL'),
    visionModel: env('OPENAI_VISION_MODEL'),
    imageModel: env('OPENAI_IMAGE_MODEL'),
    tryOnModel: env('OPENAI_TRYON_MODEL'),
    imageQuality: env('OPENAI_IMAGE_QUALITY'),
  })
}

Deno.serve(async (req) => {
  const headers = cors(req)
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data, error } = token ? await admin.auth.getUser(token) : { data: null, error: true }
    const user = data?.user
    if (error || !user) return reply({ error: 'Sign in again to continue.' }, 401)

    const raw = await req.text()
    if (raw.length > 20000) return reply({ error: 'Request too large.' }, 413)
    let body: Record<string, unknown>
    try {
      body = JSON.parse(raw)
    } catch {
      return reply({ error: 'Invalid request.' }, 400)
    }
    if (!body || typeof body !== 'object') return reply({ error: 'Invalid request.' }, 400)

    const db = backend(user.id)
    if (body.action === 'delete_account') {
      const ctx: Context = { userId: user.id, db, provider: null }
      await clearFiles(ctx, 'wardrobe')
      await clearFiles(ctx, 'body')
      // Every table cascades from auth.users.
      const removed = await admin.auth.admin.deleteUser(user.id)
      if (removed.error) throw new Error(removed.error.message)
      return reply({ ok: true })
    }
    const offline = body.action === 'delete_body_data' || body.action === 'tryon_cancel'
    const provider = offline ? null : await providerFor(user)
    return reply(await handleAction({ userId: user.id, db, provider }, body))
  } catch (error) {
    if (error instanceof ServiceError) return reply({ error: error.message }, error.status)
    console.error('ai function failed', error instanceof Error ? error.message : 'unknown')
    return reply({ error: 'Something went wrong. Check that schema.sql has been applied.' }, 500)
  }
})
