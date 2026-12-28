import { describe, expect, it } from 'vitest'
import { canSuggest, matchOutfits } from './matcher'
import { scoreOutfit } from './score'
import type { MatchRequest, ScoreItem } from './types'

function item(partial: Partial<ScoreItem> & Pick<ScoreItem, 'id' | 'category' | 'name'>): ScoreItem {
  return {
    colors: ['navy'],
    color_hex: ['#1f2a44'],
    pattern_type: 'solid',
    season: ['spring', 'fall'],
    status: 'clean',
    formality: 3,
    warmth: 3,
    fabric: 'cotton',
    occasion: ['work', 'casual'],
    ...partial,
  }
}

const wardrobe: ScoreItem[] = [
  item({ id: 't1', category: 'top', name: 'Navy shirt', formality: 4, warmth: 2 }),
  item({ id: 't2', category: 'top', name: 'White tee', colors: ['white'], color_hex: ['#f4f1ea'], formality: 2, warmth: 1, season: ['summer'] }),
  item({ id: 'b1', category: 'bottom', name: 'Charcoal trousers', colors: ['charcoal'], color_hex: ['#333333'], formality: 4 }),
  item({ id: 'b2', category: 'bottom', name: 'Blue jeans', colors: ['blue'], color_hex: ['#2f5d9f'], formality: 2, warmth: 2 }),
  item({ id: 's1', category: 'shoes', name: 'Black loafers', colors: ['black'], color_hex: ['#111111'], formality: 4, warmth: 2 }),
  item({ id: 's2', category: 'shoes', name: 'White sneakers', colors: ['white'], color_hex: ['#f7f7f7'], formality: 1, warmth: 1 }),
  item({ id: 'o1', category: 'outerwear', name: 'Trench coat', colors: ['beige'], color_hex: ['#d8c7a1'], formality: 4, warmth: 3 }),
  item({ id: 'd1', category: 'dress', name: 'Black dress', colors: ['black'], color_hex: ['#161616'], formality: 5, warmth: 2 }),
  item({ id: 'dirty', category: 'top', name: 'Worn shirt', status: 'needs_washing' }),
  item({ id: 'iron', category: 'bottom', name: 'Wrinkled chinos', status: 'needs_ironing', colors: ['khaki'], color_hex: ['#c2b280'] }),
]

const request: MatchRequest = {
  occasion: 'work',
  season: 'fall',
  weather: { temperature_c: 12, precipitation_mm: 1.2 },
  freshnessDays: 3,
  today: '2026-12-27',
}

describe('outfit scoring', () => {
  it('requires a top, bottom, and shoes or a dress and shoes', () => {
    expect(canSuggest(wardrobe)).toBe(true)
    expect(canSuggest(wardrobe.filter((entry) => entry.category === 'top'))).toBe(false)
  })

  it('excludes worn, dirty, dry-cleaner, and recently worn items', () => {
    const result = matchOutfits(wardrobe, [{ item_id: 't1', date: '2026-12-26' }], request)
    const used = new Set(result.outfits.flatMap((outfit) => outfit.item_ids))
    expect(used.has('dirty')).toBe(false)
    expect(used.has('iron')).toBe(false)
    expect(used.has('t1')).toBe(false)
  })

  it('includes needs-ironing items when the toggle is on', () => {
    const result = matchOutfits(wardrobe, [], { ...request, includeNeedsIroning: true, weather: { temperature_c: 18, precipitation_mm: 0 } })
    const used = new Set(result.outfits.flatMap((outfit) => outfit.item_ids))
    expect(used.has('iron')).toBe(true)
  })

  it('adds outerwear for rain and returns scored combinations', () => {
    const result = matchOutfits(wardrobe, [], request)
    expect(result.outfits.length).toBeGreaterThan(0)
    expect(result.outfits[0].score).toBeGreaterThan(50)
    expect(result.outfits.some((outfit) => outfit.item_ids.includes('o1'))).toBe(true)
  })

  it('penalizes too many non-neutral colors and mixed bold patterns', () => {
    const calm = scoreOutfit(
      [
        item({ id: 'a', category: 'top', name: 'Navy', colors: ['navy'], color_hex: ['#1f2a44'] }),
        item({ id: 'b', category: 'bottom', name: 'Gray', colors: ['gray'], color_hex: ['#888888'] }),
        item({ id: 'c', category: 'shoes', name: 'Black', colors: ['black'], color_hex: ['#111111'] }),
      ],
      request,
      [],
    )
    const loud = scoreOutfit(
      [
        item({ id: 'a', category: 'top', name: 'Red stripe', colors: ['red'], color_hex: ['#d7263d'], pattern_type: 'stripe' }),
        item({ id: 'b', category: 'bottom', name: 'Green check', colors: ['green'], color_hex: ['#2f9e44'], pattern_type: 'check' }),
        item({ id: 'c', category: 'shoes', name: 'Purple', colors: ['purple'], color_hex: ['#7b2cbf'], pattern_type: 'graphic' }),
        item({ id: 'd', category: 'outerwear', name: 'Orange floral', colors: ['orange'], color_hex: ['#f08c00'], pattern_type: 'floral' }),
      ],
      request,
      [],
    )
    expect(calm.breakdown.color).toBeGreaterThan(loud.breakdown.color)
    expect(calm.breakdown.pattern).toBeGreaterThan(loud.breakdown.pattern)
    expect(calm.score).toBeGreaterThan(loud.score)
  })

  it('honors an anchor item', () => {
    const result = matchOutfits(wardrobe, [], { ...request, anchorItemId: 'd1', occasion: 'formal' })
    expect(result.outfits.length).toBeGreaterThan(0)
    expect(result.outfits.every((outfit) => outfit.item_ids.includes('d1'))).toBe(true)
  })
})
