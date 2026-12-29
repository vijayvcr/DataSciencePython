import {
  type AiProvider,
  cleanCandidates,
  cleanRanked,
  type ImageFile,
  orderLayers,
  ownedPath,
  ServiceError,
  sniffImage,
  storageRef,
  type Usage,
  type WardrobeItem,
} from './provider.ts'

type Row = Record<string, any>

export interface Backend {
  one(table: string, match: Row): Promise<Row | null>
  many(table: string, match: Row, ids?: string[]): Promise<Row[]>
  insert(table: string, row: Row): Promise<void>
  /** Updates matching rows and returns how many changed. */
  update(table: string, match: Row, patch: Row): Promise<number>
  remove(table: string, match: Row): Promise<void>
  reserve(kind: string, provider: string, hourly: number, daily: number): Promise<string | null>
  download(bucket: 'wardrobe' | 'body', path: string): Promise<Uint8Array>
  upload(bucket: 'wardrobe' | 'body', path: string, bytes: Uint8Array, type: string): Promise<void>
  list(bucket: 'wardrobe' | 'body', folder: string): Promise<string[]>
  deleteFiles(bucket: 'wardrobe' | 'body', paths: string[]): Promise<void>
}

export interface Context {
  userId: string
  db: Backend
  provider: AiProvider | null
}

const HOURLY = { iron: 25, tag: 25, outfit: 30, tryon: 10, body: 10 }
const DAILY = 100
const OCCASIONS = ['casual', 'work', 'formal', 'date', 'sport', 'travel']

const FOLDERS: Record<'wardrobe' | 'body', string[]> = { wardrobe: ['uploads', 'generated'], body: ['uploads', 'approved', 'results'] }

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function load(db: Backend, bucket: 'wardrobe' | 'body', path: string): Promise<ImageFile> {
  const bytes = await db.download(bucket, path)
  const type = sniffImage(bytes)
  if (!type) throw new ServiceError('Only JPEG, PNG and WebP photos are supported.')
  return { bytes, type }
}

async function store(ctx: Context, bucket: 'wardrobe' | 'body', folder: string, image: ImageFile): Promise<string> {
  const ext = image.type === 'image/png' ? 'png' : image.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${ctx.userId}/${folder}/${crypto.randomUUID()}.${ext}`
  await ctx.db.upload(bucket, path, image.bytes, image.type)
  return path
}

async function addCost(db: Backend, usageId: string, usage: Usage) {
  if (usage.costUsd <= 0) return
  const row = await db.one('usage_events', { id: usageId })
  const total = Number(row?.estimated_cost_usd ?? 0) + usage.costUsd
  await db.update('usage_events', { id: usageId }, { estimated_cost_usd: Number(total.toFixed(6)) })
}

async function reserve(ctx: Context, kind: keyof typeof HOURLY, provider: AiProvider): Promise<string> {
  const id = await ctx.db.reserve(kind, provider.id, HOURLY[kind], DAILY)
  if (!id) throw new ServiceError('You have reached the AI usage limit. Try again later.', 429)
  return id
}

async function metered<T>(ctx: Context, kind: keyof typeof HOURLY, provider: AiProvider, run: (usage: Usage) => Promise<T>): Promise<T & { provider: string; cost_usd: number }> {
  const usageId = await reserve(ctx, kind, provider)
  const usage = { costUsd: 0 }
  try {
    const result = await run(usage)
    return { ...result, provider: provider.id, cost_usd: usage.costUsd }
  } finally {
    await addCost(ctx.db, usageId, usage)
  }
}

async function ownedItem(ctx: Context, id: unknown): Promise<Row> {
  if (typeof id !== 'string') throw new ServiceError('Missing item.')
  const item = await ctx.db.one('items', { id, user_id: ctx.userId })
  if (!item) throw new ServiceError('Item not found.', 404)
  return item
}

function garmentPath(ctx: Context, item: Row, preferProcessed = true): string {
  const ref = preferProcessed && !item.keep_original && item.processed_image_url ? item.processed_image_url : item.original_image_url
  const path = ownedPath(ref, 'wardrobe', ctx.userId, ['uploads', 'generated'])
  if (!path) throw new ServiceError(`${item.name || 'This item'} has no uploaded photo.`)
  return path
}

async function consentedProfile(ctx: Context): Promise<Row> {
  const profile = await ctx.db.one('body_profiles', { user_id: ctx.userId })
  if (!profile?.consent_at || !profile.adult_confirmed || !profile.photos_consented) {
    throw new ServiceError('Confirm you are an adult and that everyone in the photo consented.', 403)
  }
  return profile
}

export async function clearFiles(ctx: Context, bucket: 'wardrobe' | 'body') {
  for (const folder of FOLDERS[bucket]) {
    let last = ''
    for (;;) {
      const files = await ctx.db.list(bucket, `${ctx.userId}/${folder}`)
      if (!files.length) break
      if (files[0] === last) throw new ServiceError('Could not delete stored photos.', 500)
      last = files[0]
      await ctx.db.deleteFiles(bucket, files)
    }
  }
}

interface Layer {
  id: string
  category: string
  name: string
  path: string
}

async function stepTryOn(ctx: Context, provider: AiProvider, id: string) {
  const { db, userId } = ctx
  const job = await db.one('tryon_jobs', { id, user_id: userId })
  if (!job) throw new ServiceError('This try-on is no longer running.', 404)
  if (!(await db.update('tryon_jobs', { id, locked: false }, { locked: true }))) throw new ServiceError('A layer is already processing.', 409)
  const usage = { costUsd: 0 }
  const layers = job.layers as Layer[]
  const layer = layers[job.next_layer]
  let output: string | null = null
  try {
    await consentedProfile(ctx)
    const [person, garment] = await Promise.all([load(db, 'body', job.current_path), load(db, 'wardrobe', layer.path)])
    const image = await provider.tryOnLayer({ person, garment, category: layer.category, label: layer.name.slice(0, 60) }, usage)
    await provider.moderate(image, usage)
    output = await store(ctx, 'body', 'results', image)
    // The user may have cancelled or deleted body data while the edit ran.
    const stillRunning = await db.one('tryon_jobs', { id })
    const done = job.next_layer + 1 >= layers.length
    const progress = layers.slice(0, job.next_layer + 1).map((entry) => entry.category)
    const changed = stillRunning
      ? await db.update('tryon_results', { id, status: 'processing' }, { layer_progress: progress, ...(done ? { status: 'done', result_url: storageRef('body', output) } : {}) })
      : 0
    if (!changed) {
      await db.deleteFiles('body', job.next_layer > 0 ? [output, job.current_path] : [output])
      return { id, status: 'cancelled', layer_progress: progress.slice(0, -1) }
    }
    if (job.next_layer > 0) await db.deleteFiles('body', [job.current_path])
    if (done) {
      await db.remove('tryon_jobs', { id })
      return { id, status: 'done', layer_progress: progress, result_url: storageRef('body', output) }
    }
    await db.update('tryon_jobs', { id }, { next_layer: job.next_layer + 1, current_path: output, locked: false })
    return { id, status: 'processing', layer_progress: progress }
  } catch (error) {
    const message = error instanceof ServiceError ? error.message : 'Try-on failed.'
    await db.update('tryon_results', { id, status: 'processing' }, { status: 'failed', error: message })
    await db.remove('tryon_jobs', { id })
    if (job.next_layer > 0) await db.deleteFiles('body', [job.current_path])
    throw error
  } finally {
    await addCost(db, job.usage_id, usage)
  }
}

async function startTryOn(ctx: Context, provider: AiProvider, body: Row) {
  const profile = await consentedProfile(ctx)
  const photoRef = body.photo_ref ?? profile.photo_urls?.[0]
  const photo = ownedPath(photoRef, 'body', ctx.userId, ['approved'])
  if (!photo || !(profile.photo_urls ?? []).includes(photoRef)) throw new ServiceError('Add a verified reference photo first.')
  const ids = Array.isArray(body.item_ids) ? [...new Set<string>(body.item_ids.filter((id: unknown) => typeof id === 'string'))] : []
  if (!ids.length || ids.length > 8) throw new ServiceError('Choose between 1 and 8 items.')
  const items = await ctx.db.many('items', { user_id: ctx.userId }, ids)
  if (items.length !== ids.length) throw new ServiceError('One of these items is not in your closet.', 404)
  const layers: Layer[] = orderLayers(items.map((item) => ({ id: item.id, category: item.category, name: item.name || item.category, path: garmentPath(ctx, item) })))
  const cacheKey = await sha256(JSON.stringify([provider.id, photo, layers.map((layer) => layer.path)]))
  const cached = await ctx.db.one('tryon_results', { user_id: ctx.userId, cache_key: cacheKey, status: 'done' })
  if (cached && !cached.reported) return { ...cached, cached: true }

  const usageId = await reserve(ctx, 'tryon', provider)
  const usage = { costUsd: 0 }
  try {
    for (const layer of layers) {
      if (layer.path.includes('/uploads/')) await provider.moderate(await load(ctx.db, 'wardrobe', layer.path), usage)
    }
  } finally {
    await addCost(ctx.db, usageId, usage)
  }
  const result = {
    id: newId('try'),
    user_id: ctx.userId,
    outfit_id: typeof body.outfit_id === 'string' ? body.outfit_id.slice(0, 80) : null,
    item_ids: layers.map((layer) => layer.id),
    body_profile_id: profile.id,
    mode: 'photo',
    result_url: null,
    status: 'processing',
    provider: provider.id,
    cache_key: cacheKey,
    layer_progress: [] as string[],
    error: null,
  }
  await ctx.db.insert('tryon_results', result)
  await ctx.db.insert('tryon_jobs', { id: result.id, user_id: ctx.userId, photo_path: photo, layers, next_layer: 0, current_path: photo, usage_id: usageId })
  return { ...result, cached: false }
}

export async function handleAction(ctx: Context, body: Row): Promise<Row> {
  const { db, userId, provider } = ctx
  switch (body.action) {
    case 'status':
      return { provider: provider?.id ?? 'mock' }

    case 'delete_body_data':
      await db.remove('tryon_results', { user_id: userId })
      await db.remove('body_profiles', { user_id: userId })
      await clearFiles(ctx, 'body')
      return { ok: true }

    case 'tryon_cancel': {
      const id = String(body.id)
      const job = await db.one('tryon_jobs', { id, user_id: userId })
      await db.update('tryon_results', { id, user_id: userId, status: 'processing' }, { status: 'cancelled' })
      if (job) {
        await db.remove('tryon_jobs', { id })
        if (!job.locked && job.next_layer > 0) await db.deleteFiles('body', [job.current_path])
      }
      return { id, status: 'cancelled' }
    }
  }

  if (!provider) return { provider: 'mock' }

  switch (body.action) {
    case 'iron': {
      const item = await ownedItem(ctx, body.item_id)
      const path = garmentPath(ctx, item, false)
      return metered(ctx, 'iron', provider, async (usage) => {
        const input = await load(db, 'wardrobe', path)
        await provider.moderate(input, usage)
        const output = await provider.iron(input, usage)
        await provider.moderate(output, usage)
        const ref = storageRef('wardrobe', await store(ctx, 'wardrobe', 'generated', output))
        await db.update('items', { id: item.id, user_id: userId }, { processed_image_url: ref })
        const previous = ownedPath(item.processed_image_url, 'wardrobe', userId, ['generated'])
        if (previous) await db.deleteFiles('wardrobe', [previous])
        return { processed_image_url: ref }
      })
    }

    case 'tag': {
      const item = await ownedItem(ctx, body.item_id)
      const path = garmentPath(ctx, item)
      return metered(ctx, 'tag', provider, async (usage) => {
        const input = await load(db, 'wardrobe', path)
        if (path.includes('/uploads/')) await provider.moderate(input, usage)
        return { tags: await provider.tag(input, usage) }
      })
    }

    case 'rank': {
      const offeredIds = Array.isArray(body.outfits)
        ? [...new Set<string>(body.outfits.slice(0, 10).flatMap((entry: Row) => (Array.isArray(entry?.item_ids) ? entry.item_ids.slice(0, 8) : [])).filter((id: unknown) => typeof id === 'string'))]
        : []
      if (!offeredIds.length) throw new ServiceError('No outfits to rank.')
      const rows = await db.many('items', { user_id: userId }, offeredIds)
      const owned = new Set<string>(rows.map((row) => row.id))
      const candidates = cleanCandidates(body.outfits, owned)
      if (!candidates.length) throw new ServiceError('No valid outfits to rank.')
      const occasion = OCCASIONS.includes(body.occasion) ? body.occasion : 'casual'
      const items: WardrobeItem[] = rows.map((row) => ({
        id: row.id, name: row.name, category: row.category, colors: row.colors ?? [], pattern_type: row.pattern_type,
        formality: row.formality, warmth: row.warmth, fabric: row.fabric,
      }))
      return metered(ctx, 'outfit', provider, async (usage) => {
        const ranked = await provider.rank({
          candidates, items, occasion,
          weather: String(body.weather ?? '').slice(0, 120),
          style: String(body.style ?? '').slice(0, 120),
        }, usage)
        const offered = new Set(candidates.flatMap((candidate) => candidate.item_ids))
        const outfits = cleanRanked(ranked, offered, owned, occasion)
        if (!outfits.length) throw new ServiceError('OpenAI returned no usable outfits.', 502)
        return { outfits }
      })
    }

    case 'verify_body_photo': {
      const profile = await consentedProfile(ctx)
      const pending = ownedPath(body.photo_ref, 'body', userId, ['uploads'])
      if (!pending) throw new ServiceError('Upload the photo first.')
      try {
        return await metered(ctx, 'body', provider, async (usage) => {
          const image = await load(db, 'body', pending)
          await provider.moderate(image, usage)
          const check = await provider.checkBodyPhoto(image, usage)
          if (!check.allowed) throw new ServiceError(check.reason, 422)
          const approved = storageRef('body', await store(ctx, 'body', 'approved', image))
          const existing = (profile.photo_urls as string[] ?? []).filter((ref) => ownedPath(ref, 'body', userId, ['approved']))
          const photos = [...existing, approved].slice(-3)
          await db.update('body_profiles', { id: profile.id, user_id: userId }, { photo_urls: photos, avatar_type: 'photo' })
          const dropped = existing.filter((ref) => !photos.includes(ref)).map((ref) => ownedPath(ref, 'body', userId, ['approved'])!)
          if (dropped.length) await db.deleteFiles('body', dropped)
          return { photo_urls: photos }
        })
      } finally {
        await db.deleteFiles('body', [pending])
      }
    }

    case 'tryon_start':
      return startTryOn(ctx, provider, body)

    case 'tryon_step':
      return stepTryOn(ctx, provider, String(body.id))

    default:
      throw new ServiceError('Unknown action.')
  }
}
