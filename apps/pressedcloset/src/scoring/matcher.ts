import { isEligible, needsOuterwear, seasonFits, warmthFits } from './filters'
import { scoreOutfit } from './score'
import type { MatchRequest, MatchResult, ScoreItem, ScoredOutfit, WearRecord } from './types'

function byCategory(items: ScoreItem[], category: ScoreItem['category']): ScoreItem[] {
  return items.filter((item) => item.category === category)
}

function takeBest<T>(values: T[], limit: number, rank: (value: T) => number): T[] {
  return [...values].sort((a, b) => rank(b) - rank(a)).slice(0, limit)
}

function combinations(
  bases: ScoreItem[][],
  outers: Array<ScoreItem | undefined>,
  accessories: Array<ScoreItem | undefined>,
): ScoreItem[][] {
  const results: ScoreItem[][] = []
  for (const base of bases) {
    for (const outer of outers) {
      for (const accessory of accessories) {
        const outfit = [...base]
        if (outer) outfit.push(outer)
        if (accessory) outfit.push(accessory)
        results.push(outfit)
      }
    }
  }
  return results
}

export function wardrobeGaps(items: ScoreItem[]): string[] {
  const gaps: string[] = []
  if (!items.some((item) => item.category === 'top')) gaps.push('Add at least one top.')
  if (!items.some((item) => item.category === 'bottom') && !items.some((item) => item.category === 'dress')) {
    gaps.push('Add at least one bottom or a dress.')
  }
  if (!items.some((item) => item.category === 'shoes')) gaps.push('Add at least one pair of shoes.')
  if (!items.some((item) => item.category === 'outerwear')) {
    gaps.push('A rain or cool-weather layer would unlock more outfits.')
  }
  const clean = items.filter((item) => item.status === 'clean').length
  if (items.length > 0 && clean < 3) gaps.push('Several pieces are unavailable. A wash cycle would reopen more combinations.')
  return gaps
}

export function matchOutfits(items: ScoreItem[], wears: WearRecord[], request: MatchRequest): MatchResult {
  const gaps = wardrobeGaps(items)
  const eligible = items.filter((item) => isEligible(item, request, wears))
  const seasonal = eligible.filter((item) => seasonFits(item, request.season) && warmthFits(item, request.weather.temperature_c))
  const pool = seasonal.length >= 3 ? seasonal : eligible

  const tops = takeBest(byCategory(pool, 'top'), 8, (item) => item.formality)
  const bottoms = takeBest(byCategory(pool, 'bottom'), 8, (item) => item.formality)
  const dresses = takeBest(byCategory(pool, 'dress'), 6, (item) => item.formality)
  const shoes = takeBest(byCategory(pool, 'shoes'), 6, (item) => item.formality)
  const outers = [undefined, ...takeBest(byCategory(pool, 'outerwear'), 4, (item) => item.warmth)]
  const accessories = [undefined, ...takeBest(byCategory(pool, 'accessory'), 4, (item) => item.formality)]

  const bases: ScoreItem[][] = []
  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes) bases.push([top, bottom, shoe])
    }
  }
  for (const dress of dresses) {
    for (const shoe of shoes) bases.push([dress, shoe])
  }

  const includeOuter = needsOuterwear(request.weather.temperature_c, request.weather.precipitation_mm >= 0.5)
  const outerChoices: Array<ScoreItem | undefined> = includeOuter
    ? (outers.filter(Boolean) as ScoreItem[])
    : outers
  let candidates = combinations(bases, outerChoices.length ? outerChoices : [undefined], accessories)
  if (includeOuter && !(outers.filter(Boolean) as ScoreItem[]).length) {
    candidates = combinations(bases, [undefined], accessories)
  }

  if (request.anchorItemId) {
    candidates = candidates.filter((outfit) => outfit.some((item) => item.id === request.anchorItemId))
  }

  const seen = new Set<string>()
  const scored: ScoredOutfit[] = []
  for (const outfit of candidates) {
    const key = outfit.map((item) => item.id).sort().join('|')
    if (seen.has(key)) continue
    seen.add(key)
    scored.push(scoreOutfit(outfit, request, wears))
  }

  scored.sort((a, b) => b.score - a.score)
  return {
    outfits: scored.slice(0, 10),
    gaps,
    eligibleCount: eligible.length,
    excludedCount: items.length - eligible.length,
  }
}

export function canSuggest(items: ScoreItem[]): boolean {
  const hasTop = items.some((item) => item.category === 'top')
  const hasBottom = items.some((item) => item.category === 'bottom' || item.category === 'dress')
  const hasShoes = items.some((item) => item.category === 'shoes')
  return (hasTop && hasBottom && hasShoes) || (items.some((item) => item.category === 'dress') && hasShoes)
}
