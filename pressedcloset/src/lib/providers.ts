import type { Item, OutfitSuggestion, TagResult, TryOnMode } from '../types'
import { dominantColors, mockIronImage } from './image'
import { hashIds } from './ids'

export const IRON_PROMPT =
  'Same garment, same color, pattern, texture and logo. Remove wrinkles and creases, make the fabric look freshly ironed and flat, centered, front view, clean white or light-grey background, soft studio lighting. Do not change the design.'

export const TRYON_PROMPT =
  "Keep the person's face, body shape, pose and background unchanged. Replace only the clothing with the provided garments. Preserve each garment's color, pattern, logo and length."

export interface ImageEditProvider {
  id: string
  iron(image: string, prompt: string): Promise<string>
}

export interface TaggingProvider {
  id: string
  tag(image: string, hint?: string): Promise<TagResult>
}

export interface OutfitRankProvider {
  id: string
  rank(input: {
    outfits: { item_ids: string[]; score: number; reason: string }[]
    items: Pick<Item, 'id' | 'name' | 'category' | 'colors' | 'formality'>[]
    occasion: string
  }): Promise<{ outfit_name: string; item_ids: string[]; reason: string; occasion: string; confidence: number }[]>
}

export interface TryOnProvider {
  id: string
  render(input: {
    mode: TryOnMode
    baseImage: string
    garments: { id: string; category: string; image: string }[]
    prompt: string
    onLayer?: (label: string) => void
    signal?: AbortSignal
  }): Promise<string>
}

function guessCategory(hint?: string): TagResult['category'] {
  const text = (hint ?? '').toLowerCase()
  if (text.includes('shoe') || text.includes('boot') || text.includes('sneaker')) return 'shoes'
  if (text.includes('dress')) return 'dress'
  if (text.includes('coat') || text.includes('jacket') || text.includes('trench')) return 'outerwear'
  if (text.includes('pant') || text.includes('jean') || text.includes('skirt') || text.includes('short')) return 'bottom'
  if (text.includes('bag') || text.includes('belt') || text.includes('scarf')) return 'accessory'
  return 'top'
}

export const mockImageEdit: ImageEditProvider = {
  id: 'mock',
  async iron(image) {
    await wait(450)
    return mockIronImage(image)
  },
}

export const mockTagging: TaggingProvider = {
  id: 'mock',
  async tag(image, hint) {
    const colors = await dominantColors(image)
    const category = guessCategory(hint)
    return {
      category,
      colors: colors.colors,
      color_hex: colors.color_hex,
      pattern_type: colors.colors.length > 1 ? 'print' : 'solid',
      season: category === 'outerwear' ? ['fall', 'winter'] : ['spring', 'fall'],
      formality: category === 'shoes' ? 3 : 2,
      warmth: category === 'outerwear' ? 4 : 2,
      fabric: category === 'shoes' ? 'leather' : 'cotton',
    }
  },
}

export const mockOutfitRank: OutfitRankProvider = {
  id: 'mock',
  async rank(input) {
    await wait(180)
    return input.outfits.slice(0, 5).map((outfit, index) => {
      const names = outfit.item_ids
        .map((id) => input.items.find((item) => item.id === id)?.name)
        .filter(Boolean)
        .join(', ')
      return {
        outfit_name: `${capitalize(input.occasion)} look ${index + 1}`,
        item_ids: outfit.item_ids,
        reason: `A ${input.occasion} combination of ${names}. Colors, formality, and weather scored ${Math.round(outfit.score)} out of 100.`,
        occasion: input.occasion,
        confidence: Math.max(0.55, Math.min(0.96, outfit.score / 100)),
      }
    })
  },
}

export const mockTryOn: TryOnProvider = {
  id: 'mock',
  async render(input) {
    const order = ['top', 'dress', 'bottom', 'outerwear', 'shoes', 'accessory']
    const garments = [...input.garments].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category))
    for (const garment of garments) {
      if (input.signal?.aborted) throw new Error('cancelled')
      input.onLayer?.(garment.category)
      await wait(input.mode === 'photo' ? 280 : 80)
    }
    return composeLook(input.baseImage, garments, input.mode)
  },
}

async function composeLook(
  baseImage: string,
  garments: { category: string; image: string }[],
  mode: TryOnMode,
): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = 560
  canvas.height = 840
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const base = await load(baseImage)
  ctx.fillStyle = '#f4f4f2'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const baseScale = Math.min(canvas.width / base.width, canvas.height / base.height)
  const baseW = base.width * baseScale
  const baseH = base.height * baseScale
  ctx.drawImage(base, (canvas.width - baseW) / 2, (canvas.height - baseH) / 2, baseW, baseH)
  const slots: Record<string, { x: number; y: number; w: number; h: number }> = {
    outerwear: { x: 70, y: 130, w: 420, h: 360 },
    top: { x: 115, y: 145, w: 330, h: 280 },
    dress: { x: 110, y: 145, w: 340, h: 420 },
    bottom: { x: 118, y: 400, w: 324, h: 400 },
    shoes: { x: 120, y: 730, w: 320, h: 100 },
    accessory: { x: 400, y: 230, w: 120, h: 120 },
  }
  for (const garment of garments) {
    const slot = slots[garment.category] ?? slots.accessory
    const image = await load(garment.image)
    ctx.save()
    ctx.globalAlpha = mode === 'photo' ? 0.92 : 1
    ctx.globalCompositeOperation = garment.image.startsWith('data:image/svg') ? 'source-over' : 'multiply'
    const scale = garment.image.startsWith('data:image/svg') ? 1.35 : 1
    const w = slot.w * scale
    const h = slot.h * scale
    ctx.drawImage(image, slot.x - (w - slot.w) / 2, slot.y - (h - slot.h) / 2, w, h)
    ctx.restore()
  }
  return canvas.toDataURL('image/jpeg', 0.9)
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Image failed'))
    image.src = src
  })
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function suggestionCacheKey(parts: Record<string, unknown>): string {
  return JSON.stringify(parts)
}

export function tryOnCacheKey(photoId: string, itemIds: string[]): string {
  return `${photoId}:${hashIds(itemIds)}`
}

export function validateRankedIds(
  ranked: { item_ids: string[] }[],
  allowed: Set<string>,
): { item_ids: string[] }[] {
  return ranked.filter((entry) => entry.item_ids.length > 0 && entry.item_ids.every((id) => allowed.has(id)))
}

export type { OutfitSuggestion }
