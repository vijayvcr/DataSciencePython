import { describe, expect, it, vi } from 'vitest'
import { type Backend, type Context, handleAction } from './handlers.ts'
import { createOpenAi } from './openai.ts'
import { cleanCandidates, cleanTags, ownedPath, storageRef } from './provider.ts'

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
type Row = Record<string, any>

function memoryDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = structuredClone(seed)
  const files = new Map<string, Uint8Array>()
  const t = (name: string) => (tables[name] ??= [])
  const match = (row: Row, where: Row) => Object.entries(where).every(([key, value]) => row[key] === value)
  const db: Backend = {
    one: async (name, where) => structuredClone(t(name).find((row) => match(row, where)) ?? null),
    many: async (name, where, ids) => t(name).filter((row) => match(row, where) && (!ids || ids.includes(row.id))),
    insert: async (name, row) => { t(name).push({ ...(name === 'tryon_jobs' ? { locked: false } : {}), ...row }) },
    update: async (name, where, patch) => {
      const rows = t(name).filter((row) => match(row, where))
      rows.forEach((row) => Object.assign(row, patch))
      return rows.length
    },
    remove: async (name, where) => {
      tables[name] = t(name).filter((row) => !match(row, where))
      if (name === 'tryon_results') tables.tryon_jobs = t('tryon_jobs').filter((job) => tables.tryon_results.some((row) => row.id === job.id))
    },
    reserve: async (kind, provider, hourly) => {
      if (t('usage_events').filter((row) => row.kind === kind).length >= hourly) return null
      const id = `use-${t('usage_events').length}`
      t('usage_events').push({ id, kind, provider, estimated_cost_usd: 0 })
      return id
    },
    download: async (bucket, path) => {
      const file = files.get(`${bucket}/${path}`)
      if (!file) throw new Error('missing')
      return file
    },
    upload: async (bucket, path, bytes) => { files.set(`${bucket}/${path}`, bytes) },
    list: async (bucket, folder) => [...files.keys()].filter((key) => key.startsWith(`${bucket}/${folder}/`)).map((key) => key.slice(bucket.length + 1)),
    deleteFiles: async (bucket, paths) => { paths.forEach((path) => files.delete(`${bucket}/${path}`)) },
  }
  return { db, tables, files }
}

function fakeOpenAi(answers: Record<string, unknown> = {}, flagged = false) {
  const calls: { path: string; body: Row }[] = []
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.replace('/v1', '')
    const body = JSON.parse(String(init.body))
    calls.push({ path, body })
    if (path === '/moderations') return Response.json({ results: [{ flagged, categories: {} }] })
    if (path === '/images/edits') {
      return Response.json({ data: [{ b64_json: btoa(String.fromCharCode(...JPEG)) }], usage: { input_tokens: 1000, output_tokens: 1000, input_tokens_details: { image_tokens: 900, text_tokens: 100 } } })
    }
    const answer = answers[body.text.format.name]
    return Response.json({ status: 'completed', usage: { input_tokens: 1000, output_tokens: 100 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(answer) }] }] })
  })
  return { calls, provider: createOpenAi({ apiKey: 'test', safetyId: 'abc', fetcher: fetcher as unknown as typeof fetch }) }
}

function item(id: string, category: string, user = USER): Row {
  return { id, user_id: user, name: id, category, colors: [], original_image_url: storageRef('wardrobe', `${user}/uploads/${id}.jpg`) }
}

const approvedCheck = { exactly_one_person: true, clothed: true, possibly_minor: false, full_body_visible: true, issue: '' }
const profile = { id: 'b1', user_id: USER, consent_at: 'now', adult_confirmed: true, photos_consented: true, photo_urls: [] }

function setup(items: Row[], answers: Record<string, unknown> = {}, flagged = false) {
  const mem = memoryDb({ items, body_profiles: [profile] })
  for (const row of items) mem.files.set(`wardrobe/${row.user_id}/uploads/${row.id}.jpg`, JPEG)
  const ai = fakeOpenAi(answers, flagged)
  const ctx: Context = { userId: USER, db: mem.db, provider: ai.provider }
  return { ...mem, ...ai, ctx }
}

describe('AI edge function', () => {
  it('rejects storage references owned by someone else', () => {
    expect(ownedPath(storageRef('wardrobe', `${OTHER}/uploads/a.jpg`), 'wardrobe', USER, ['uploads'])).toBeNull()
    expect(ownedPath(`storage://wardrobe/${USER}/uploads/../x.jpg`, 'wardrobe', USER, ['uploads'])).toBeNull()
    expect(ownedPath(storageRef('body', `${USER}/uploads/a.jpg`), 'body', USER, ['approved'])).toBeNull()
  })

  it('normalizes tags and drops foreign candidate ids', () => {
    const tags = cleanTags({ name: 'Tee', category: 'hat', colors: [{ name: 'Red', hex: '#FF0000' }, { name: 'x', hex: 'nope' }], season: [], formality: 9, warmth: 0, fabric: 'Cotton' })
    expect(tags).toMatchObject({ category: 'top', colors: ['red'], color_hex: ['#ff0000'], formality: 5 })
    expect(cleanCandidates([{ item_ids: ['a', 'z'], score: 90 }, { item_ids: ['a', 'b'], score: 80 }], new Set(['a', 'b']))).toEqual([{ item_ids: ['a', 'b'], score: 80 }])
  })

  it('falls back to mock when no provider is configured', async () => {
    const { db } = memoryDb()
    expect(await handleAction({ userId: USER, db, provider: null }, { action: 'iron', item_id: 'a' })).toEqual({ provider: 'mock' })
  })

  it('irons an owned item, stores the result and records cost', async () => {
    const { ctx, tables, files, calls } = setup([item('a', 'top')])
    const result = await handleAction(ctx, { action: 'iron', item_id: 'a' })
    expect(result.processed_image_url).toMatch(new RegExp(`^storage://wardrobe/${USER}/generated/`))
    expect(tables.items[0].processed_image_url).toBe(result.processed_image_url)
    expect(files.has(result.processed_image_url.replace('storage://', ''))).toBe(true)
    expect(tables.usage_events[0].estimated_cost_usd).toBeGreaterThan(0.03)
    expect(calls.find((call) => call.path === '/images/edits')!.body.store).toBe(false)
  })

  it('blocks flagged images before editing', async () => {
    const { ctx, calls } = setup([item('a', 'top')], {}, true)
    await expect(handleAction(ctx, { action: 'iron', item_id: 'a' })).rejects.toThrow('safety check')
    expect(calls.some((call) => call.path === '/images/edits')).toBe(false)
  })

  it('refuses to process another user\'s item', async () => {
    const { ctx } = setup([item('z', 'top', OTHER)])
    await expect(handleAction(ctx, { action: 'tag', item_id: 'z' })).rejects.toThrow('Item not found')
  })

  it('enforces the hourly limit', async () => {
    const { ctx, tables } = setup([item('a', 'top')])
    tables.usage_events = Array.from({ length: 25 }, (_, i) => ({ id: `u${i}`, kind: 'iron' }))
    await expect(handleAction(ctx, { action: 'iron', item_id: 'a' })).rejects.toThrow('limit')
  })

  it('keeps only ranked outfits built from offered, owned ids', async () => {
    const { ctx, calls } = setup([item('a', 'top'), item('b', 'bottom'), item('c', 'shoes', OTHER)], {
      outfit_ranking: { outfits: [
        { outfit_name: 'Good', item_ids: ['a', 'b'], reason: 'Balanced.', occasion: 'work', confidence: 0.8 },
        { outfit_name: 'Bad', item_ids: ['a', 'c'], reason: 'Nope.', occasion: 'work', confidence: 0.9 },
      ] },
    })
    const result = await handleAction(ctx, { action: 'rank', occasion: 'work', outfits: [{ item_ids: ['a', 'b'], score: 80 }, { item_ids: ['a', 'c'], score: 90 }] })
    expect(result.outfits.map((outfit: Row) => outfit.outfit_name)).toEqual(['Good'])
    expect(calls[0].body.store).toBe(false)
  })

  it('discards rejected body photos', async () => {
    const { ctx, files } = setup([], { body_photo_check: { ...approvedCheck, possibly_minor: true } })
    files.set(`body/${USER}/uploads/p.jpg`, JPEG)
    await expect(handleAction(ctx, { action: 'verify_body_photo', photo_ref: storageRef('body', `${USER}/uploads/p.jpg`) })).rejects.toThrow('minors')
    expect([...files.keys()].some((key) => key.startsWith('body/'))).toBe(false)
  })

  it('renders try-on one layer at a time in order and reuses the cache', async () => {
    const { ctx, files, calls, tables } = setup([item('s', 'shoes'), item('t', 'top'), item('o', 'outerwear')], { body_photo_check: approvedCheck })
    files.set(`body/${USER}/uploads/p.jpg`, JPEG)
    const { photo_urls } = await handleAction(ctx, { action: 'verify_body_photo', photo_ref: storageRef('body', `${USER}/uploads/p.jpg`) })
    const job = await handleAction(ctx, { action: 'tryon_start', photo_ref: photo_urls[0], item_ids: ['s', 't', 'o'] })
    let step: Row = job
    for (let i = 0; i < 3; i += 1) step = await handleAction(ctx, { action: 'tryon_step', id: job.id })
    expect(step.status).toBe('done')
    expect(step.layer_progress).toEqual(['top', 'outerwear', 'shoes'])
    expect([...files.keys()].filter((key) => key.includes('/results/'))).toHaveLength(1)
    expect(tables.tryon_jobs).toHaveLength(0)

    const edits = calls.filter((call) => call.path === '/images/edits').length
    const again = await handleAction(ctx, { action: 'tryon_start', photo_ref: photo_urls[0], item_ids: ['o', 's', 't'] })
    expect(again.cached).toBe(true)
    expect(calls.filter((call) => call.path === '/images/edits').length).toBe(edits)

    await handleAction(ctx, { action: 'delete_body_data' })
    expect([...files.keys()].some((key) => key.startsWith('body/'))).toBe(false)
    expect(tables.tryon_results).toHaveLength(0)
  })

  it('cancels a running try-on', async () => {
    const approved = storageRef('body', `${USER}/approved/p.jpg`)
    const { ctx, files, tables } = setup([item('t', 'top'), item('b', 'bottom')])
    tables.body_profiles[0].photo_urls = [approved]
    files.set(`body/${USER}/approved/p.jpg`, JPEG)
    const job = await handleAction(ctx, { action: 'tryon_start', photo_ref: approved, item_ids: ['t', 'b'] })
    await handleAction(ctx, { action: 'tryon_step', id: job.id })
    await handleAction(ctx, { action: 'tryon_cancel', id: job.id })
    expect(tables.tryon_results[0].status).toBe('cancelled')
    expect([...files.keys()].some((key) => key.includes('/results/'))).toBe(false)
    await expect(handleAction(ctx, { action: 'tryon_step', id: job.id })).rejects.toThrow('no longer running')
  })
})
