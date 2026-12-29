import type { BodyProfile, IronLog, Item, Outfit, OutfitFeedback, OutfitSuggestion, TryOnResult, UsageEvent, WearLog } from '../types'
import { callAi, requireClient, supabase } from './supabase'

type Bucket = 'wardrobe' | 'body'

/** Signed URL -> storage reference, so expiring links never reach the database. */
const refs = new Map<string, string>()

export function toRef(value: string): string {
  return refs.get(value) ?? value
}

export function rememberRef(signed: string, ref: string) {
  refs.set(signed, ref)
}

function parseRef(ref: string): { bucket: Bucket; path: string } | null {
  const match = /^storage:\/\/(wardrobe|body)\/(.+)$/.exec(ref)
  return match ? { bucket: match[1] as Bucket, path: match[2] } : null
}

export async function signRefs(values: (string | null | undefined)[]): Promise<Map<string, string>> {
  const client = requireClient()
  const out = new Map<string, string>()
  for (const bucket of ['wardrobe', 'body'] as const) {
    const paths = [...new Set(values.filter((value): value is string => !!value && value.startsWith(`storage://${bucket}/`)))]
      .map((value) => parseRef(value)!.path)
    for (let i = 0; i < paths.length; i += 100) {
      const { data, error } = await client.storage.from(bucket).createSignedUrls(paths.slice(i, i + 100), 60 * 60 * 6)
      if (error) throw error
      for (const entry of data) {
        if (!entry.path || !entry.signedUrl) continue
        const ref = `storage://${bucket}/${entry.path}`
        rememberRef(entry.signedUrl, ref)
        out.set(ref, entry.signedUrl)
      }
    }
  }
  return out
}

export async function signRef(ref: string): Promise<string> {
  const signed = (await signRefs([ref])).get(ref)
  if (!signed) throw new Error('Could not open the stored photo.')
  return signed
}

async function uploadImage(bucket: Bucket, userId: string, dataUrl: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob()
  const path = `${userId}/uploads/${crypto.randomUUID()}.jpg`
  const { error } = await requireClient().storage.from(bucket).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false })
  if (error) throw error
  return `storage://${bucket}/${path}`
}

function redirectTo() {
  return `${window.location.origin}${import.meta.env.BASE_URL}`
}

export async function cloudSignIn(email: string, password: string): Promise<void> {
  const { error } = await requireClient().auth.signInWithPassword({ email, password })
  if (error) throw error
}

/** Returns true when the user still has to confirm their email. */
export async function cloudSignUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await requireClient().auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } })
  if (error) throw error
  return !data.session
}

export async function cloudGoogle(): Promise<void> {
  const { error } = await requireClient().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectTo() } })
  if (error) throw error
}

export async function cloudSignOut(): Promise<void> {
  refs.clear()
  if (supabase) await supabase.auth.signOut()
}

export interface CloudData {
  items: Item[]
  wearLogs: WearLog[]
  ironLogs: IronLog[]
  outfits: Outfit[]
  suggestions: OutfitSuggestion[]
  feedback: OutfitFeedback[]
  bodyProfile: BodyProfile | null
  tryOnResults: TryOnResult[]
  usage: UsageEvent[]
}

export async function pullWardrobe(userId: string): Promise<CloudData> {
  const client = requireClient()
  async function rows<T>(table: string, order?: string, limit = 1000): Promise<T[]> {
    let query = client.from(table).select('*').eq('user_id', userId).limit(limit)
    if (order) query = query.order(order, { ascending: false })
    const { data, error } = await query
    if (error) throw error
    return (data ?? []) as T[]
  }
  const [items, wearLogs, ironLogs, outfits, suggestions, feedback, bodies, tryOnResults, usage] = await Promise.all([
    rows<Item>('items', 'created_at'),
    rows<WearLog>('wear_logs', 'date'),
    rows<IronLog>('iron_logs', 'date'),
    rows<Outfit>('outfits', 'created_at'),
    rows<OutfitSuggestion>('outfit_suggestions', 'created_at', 100),
    rows<OutfitFeedback>('outfit_feedback', 'created_at', 200),
    rows<BodyProfile>('body_profiles'),
    rows<TryOnResult>('tryon_results', 'created_at', 30),
    rows<UsageEvent>('usage_events', 'created_at', 500),
  ])
  const body = bodies[0] ?? null
  const signed = await signRefs([
    ...items.flatMap((item) => [item.original_image_url, item.processed_image_url]),
    ...(body?.photo_urls ?? []),
    ...tryOnResults.map((entry) => entry.result_url),
  ])
  const view = (value: string | null) => (value ? signed.get(value) ?? value : null)
  return {
    items: items.map((item) => ({
      ...item,
      original_image_url: view(item.original_image_url) ?? '',
      processed_image_url: view(item.processed_image_url),
      processing_status: item.processing_status === 'processing' || item.processing_status === 'queued' ? 'failed' : item.processing_status,
      processing_error: item.processing_status === 'processing' || item.processing_status === 'queued'
        ? 'Processing was interrupted. Retry to continue.'
        : item.processing_error,
    })),
    wearLogs,
    ironLogs,
    outfits,
    suggestions,
    feedback,
    bodyProfile: body ? { ...body, photo_urls: body.photo_urls.map((value) => view(value)!) } : null,
    tryOnResults: tryOnResults.map((entry) => ({ ...entry, result_url: view(entry.result_url) })),
    usage,
  }
}

async function storeImage(value: string, bucket: Bucket, userId: string): Promise<string> {
  const ref = toRef(value)
  if (!ref.startsWith('data:')) return ref
  const stored = await uploadImage(bucket, userId, ref)
  rememberRef(ref, stored)
  return stored
}

export async function upsertItem(item: Item): Promise<void> {
  const original = await storeImage(item.original_image_url, 'wardrobe', item.user_id)
  const processed = item.processed_image_url ? await storeImage(item.processed_image_url, 'wardrobe', item.user_id) : null
  const { error } = await requireClient().from('items').upsert({ ...item, original_image_url: original, processed_image_url: processed })
  if (error) throw error
}

export async function deleteRemoteItem(item: Item): Promise<void> {
  const client = requireClient()
  const { error } = await client.from('items').delete().eq('id', item.id)
  if (error) throw error
  const paths = [item.original_image_url, item.processed_image_url]
    .map((value) => (value ? parseRef(toRef(value)) : null))
    .filter((entry): entry is { bucket: Bucket; path: string } => entry?.bucket === 'wardrobe')
    .map((entry) => entry.path)
  if (paths.length) await client.storage.from('wardrobe').remove(paths)
}

export async function insertRows(table: string, rows: object[]): Promise<void> {
  if (!rows.length) return
  const { error } = await requireClient().from(table).insert(rows)
  if (error) throw error
}

export async function upsertOutfit(outfit: Outfit): Promise<void> {
  const { error } = await requireClient().from('outfits').upsert(outfit)
  if (error) throw error
}

export async function upsertBody(profile: BodyProfile): Promise<void> {
  const photos = profile.photo_urls.map(toRef).filter((value) => value.startsWith('storage://body/'))
  const { error } = await requireClient().from('body_profiles').upsert({ ...profile, photo_urls: photos }, { onConflict: 'user_id' })
  if (error) throw error
}

/** Uploads a body photo to a staging folder and asks the server to screen it. */
export async function uploadBodyPhoto(userId: string, dataUrl: string): Promise<string[]> {
  const ref = await uploadImage('body', userId, dataUrl)
  try {
    const result = await callAi<{ provider: string; photo_urls?: string[] }>('verify_body_photo', { photo_ref: ref })
    if (!result.photo_urls) throw new Error('Photo try-on needs OpenAI to be connected. Use the mannequin for now.')
    const signed = await signRefs(result.photo_urls)
    return result.photo_urls.map((value) => signed.get(value)!).filter(Boolean)
  } catch (error) {
    const path = parseRef(ref)!.path
    await requireClient().storage.from('body').remove([path])
    throw error
  }
}

export async function insertQuickTryOn(result: TryOnResult): Promise<void> {
  if (!result.result_url) return
  const stored = await storeImage(result.result_url, 'body', result.user_id)
  await insertRows('tryon_results', [{ ...result, result_url: stored }])
}

export async function reportTryOn(id: string): Promise<void> {
  const { error } = await requireClient().from('tryon_results').update({ reported: true }).eq('id', id)
  if (error) throw error
}
