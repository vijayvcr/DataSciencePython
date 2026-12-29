// Provider-agnostic AI interface used by the edge functions.

export interface ImageFile {
  bytes: Uint8Array
  type: string
}

export interface Usage {
  costUsd: number
}

export const CATEGORIES = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory'] as const
export const PATTERNS = ['solid', 'stripe', 'check', 'floral', 'graphic', 'print', 'texture'] as const
export const SEASONS = ['spring', 'summer', 'fall', 'winter'] as const

export const IRON_PROMPT =
  'Same garment, same color, pattern, texture and logo. Remove wrinkles and creases, make the fabric look freshly ironed and flat, centered, front view, clean white or light-grey background, soft studio lighting. Do not change the design.'

export const TRYON_PROMPT =
  "Keep the person's face, body shape, pose and background unchanged. Replace only the clothing with the provided garments. Preserve each garment's color, pattern, logo and length."

export interface Tags {
  name: string
  category: (typeof CATEGORIES)[number]
  colors: string[]
  color_hex: string[]
  pattern_type: (typeof PATTERNS)[number]
  season: (typeof SEASONS)[number][]
  formality: number
  warmth: number
  fabric: string
}

export interface Candidate {
  item_ids: string[]
  score: number
}

export interface WardrobeItem {
  id: string
  name: string
  category: string
  colors: string[]
  pattern_type: string
  formality: number
  warmth: number
  fabric: string
}

export interface RankedOutfit {
  outfit_name: string
  item_ids: string[]
  reason: string
  occasion: string
  confidence: number
}

export interface BodyCheck {
  allowed: boolean
  reason: string
}

export interface AiProvider {
  id: string
  moderate(image: ImageFile, usage: Usage): Promise<void>
  iron(image: ImageFile, usage: Usage): Promise<ImageFile>
  tag(image: ImageFile, usage: Usage): Promise<Tags>
  rank(
    input: { candidates: Candidate[]; items: WardrobeItem[]; occasion: string; weather: string; style: string },
    usage: Usage,
  ): Promise<RankedOutfit[]>
  checkBodyPhoto(image: ImageFile, usage: Usage): Promise<BodyCheck>
  tryOnLayer(input: { person: ImageFile; garment: ImageFile; label: string; category: string }, usage: Usage): Promise<ImageFile>
}

export class ServiceError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export const LAYER_ORDER = ['top', 'dress', 'bottom', 'outerwear', 'shoes', 'accessory']

export function orderLayers<T extends { category: string }>(items: T[]): T[] {
  const rank = (category: string) => {
    const index = LAYER_ORDER.indexOf(category)
    return index < 0 ? LAYER_ORDER.length : index
  }
  return [...items].sort((a, b) => rank(a.category) - rank(b.category))
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback
const scale = (value: unknown) => Math.max(1, Math.min(5, Math.round(Number(value) || 3)))

export function cleanTags(raw: Record<string, unknown>): Tags {
  const colors = Array.isArray(raw.colors) ? (raw.colors as { name?: unknown; hex?: unknown }[]) : []
  const valid = colors
    .map((entry) => ({ name: text(entry?.name, 30).toLowerCase(), hex: text(entry?.hex, 7).toLowerCase() }))
    .filter((entry) => entry.name && /^#[0-9a-f]{6}$/.test(entry.hex))
    .slice(0, 3)
  const seasons = Array.isArray(raw.season) ? SEASONS.filter((season) => (raw.season as unknown[]).includes(season)) : []
  const category = pick(raw.category, CATEGORIES, 'top')
  return {
    name: text(raw.name, 60) || category,
    category,
    colors: valid.length ? valid.map((entry) => entry.name) : ['gray'],
    color_hex: valid.length ? valid.map((entry) => entry.hex) : ['#8d8d8d'],
    pattern_type: pick(raw.pattern_type, PATTERNS, 'solid'),
    season: seasons.length ? seasons : [...SEASONS],
    formality: scale(raw.formality),
    warmth: scale(raw.warmth),
    fabric: text(raw.fabric, 40).toLowerCase() || 'unknown',
  }
}

export function cleanCandidates(raw: unknown, owned: Set<string>): Candidate[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: Candidate[] = []
  for (const entry of raw as Candidate[]) {
    if (!Array.isArray(entry?.item_ids) || entry.item_ids.length < 2 || entry.item_ids.length > 8) continue
    const ids = [...new Set(entry.item_ids.filter((id) => typeof id === 'string'))]
    if (ids.length !== entry.item_ids.length || !ids.every((id) => owned.has(id))) continue
    const key = [...ids].sort().join('|')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ item_ids: ids, score: Math.max(0, Math.min(100, Number(entry.score) || 0)) })
    if (out.length === 10) break
  }
  return out
}

/** Keeps only outfits made of ids that were offered to the model and belong to the user. */
export function cleanRanked(raw: unknown, offered: Set<string>, owned: Set<string>, occasion: string): RankedOutfit[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: RankedOutfit[] = []
  for (const entry of raw as Record<string, unknown>[]) {
    const ids = entry?.item_ids
    if (!Array.isArray(ids) || ids.length < 2 || ids.length > 8) continue
    if (!ids.every((id) => typeof id === 'string' && offered.has(id) && owned.has(id))) continue
    if (new Set(ids).size !== ids.length) continue
    const key = [...ids].sort().join('|')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      outfit_name: text(entry.outfit_name, 60) || `Look ${out.length + 1}`,
      item_ids: ids as string[],
      reason: text(entry.reason, 280),
      occasion,
      confidence: Math.max(0, Math.min(1, Number(entry.confidence) || 0.6)),
    })
    if (out.length === 5) break
  }
  return out
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function dataUrl(image: ImageFile): string {
  return `data:${image.type};base64,${toBase64(image.bytes)}`
}

export function sniffImage(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp'
  return null
}

const REF = /^storage:\/\/(wardrobe|body)\/([0-9a-f-]{36})\/([a-z]+)\/([A-Za-z0-9-]+\.(?:jpg|png|webp))$/

export function storageRef(bucket: 'wardrobe' | 'body', path: string): string {
  return `storage://${bucket}/${path}`
}

/** Parses a storage reference owned by this user. Returns null for anything else. */
export function ownedPath(ref: unknown, bucket: 'wardrobe' | 'body', userId: string, folders: string[]): string | null {
  if (typeof ref !== 'string') return null
  const match = REF.exec(ref)
  if (!match || match[1] !== bucket || match[2] !== userId || !folders.includes(match[3])) return null
  return `${match[2]}/${match[3]}/${match[4]}`
}
