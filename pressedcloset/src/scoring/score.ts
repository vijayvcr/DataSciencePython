import { uniqueNonNeutralHues } from './colors'
import { daysBetween, lastWornDate, targetWarmth } from './filters'
import type { MatchRequest, ScoreItem, ScoredOutfit, WearRecord } from './types'

const BOLD_PATTERNS = new Set(['stripe', 'check', 'floral', 'graphic', 'print'])

const OCCASION_FORMALITY: Record<MatchRequest['occasion'], number> = {
  sport: 1,
  casual: 2,
  travel: 2,
  work: 3.5,
  date: 3.5,
  formal: 5,
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value))
}

function colorScore(items: ScoreItem[]): number {
  const hues = uniqueNonNeutralHues(items)
  if (hues.length <= 2) return 100
  if (hues.length === 3) return 82
  if (hues.length === 4) return 48
  return 20
}

function patternScore(items: ScoreItem[]): number {
  const bold = items.filter((item) => BOLD_PATTERNS.has(item.pattern_type))
  if (bold.length <= 1) return 100
  const kinds = new Set(bold.map((item) => item.pattern_type))
  if (bold.length === 2 && kinds.size === 1) return 62
  return 28
}

function formalityScore(items: ScoreItem[], occasion: MatchRequest['occasion']): number {
  const target = OCCASION_FORMALITY[occasion]
  const avg = items.reduce((sum, item) => sum + item.formality, 0) / items.length
  const spread = Math.max(...items.map((item) => item.formality)) - Math.min(...items.map((item) => item.formality))
  const distance = Math.abs(avg - target)
  return clamp(100 - distance * 22 - spread * 8)
}

function weatherScore(items: ScoreItem[], request: MatchRequest): number {
  const target = targetWarmth(request.weather.temperature_c)
  const clothing = items.filter((item) => item.category !== 'accessory' && item.category !== 'shoes')
  const avgWarmth = clothing.reduce((sum, item) => sum + item.warmth, 0) / Math.max(clothing.length, 1)
  let score = clamp(100 - Math.abs(avgWarmth - target) * 22)
  const rainy = request.weather.precipitation_mm >= 0.5
  const hasOuter = items.some((item) => item.category === 'outerwear')
  if (rainy && !hasOuter) score -= 28
  if (rainy && hasOuter) score += 6
  if (request.weather.temperature_c < 10 && !hasOuter) score -= 18
  if (request.weather.temperature_c > 26 && avgWarmth >= 4) score -= 20
  return clamp(score)
}

function freshnessScore(items: ScoreItem[], wears: WearRecord[], today: string): number {
  const scores = items.map((item) => {
    const last = lastWornDate(item.id, wears)
    if (!last) return 100
    const days = daysBetween(today, last)
    return clamp(40 + days * 8)
  })
  return scores.reduce((sum, value) => sum + value, 0) / scores.length
}

function preferenceScore(items: ScoreItem[], weights: Record<string, number> | undefined): number {
  if (!weights || Object.keys(weights).length === 0) return 70
  const avg = items.reduce((sum, item) => sum + (weights[item.id] ?? 0), 0) / items.length
  return clamp(70 + avg * 12)
}

export function scoreOutfit(
  items: ScoreItem[],
  request: MatchRequest,
  wears: WearRecord[],
): ScoredOutfit {
  const today = request.today ?? new Date().toISOString().slice(0, 10)
  const breakdown = {
    color: colorScore(items),
    pattern: patternScore(items),
    formality: formalityScore(items, request.occasion),
    weather: weatherScore(items, request),
    freshness: freshnessScore(items, wears, today),
    preference: preferenceScore(items, request.preferenceWeights),
  }
  const score = Math.round(
    breakdown.color * 0.22 +
      breakdown.pattern * 0.14 +
      breakdown.formality * 0.2 +
      breakdown.weather * 0.2 +
      breakdown.freshness * 0.14 +
      breakdown.preference * 0.1,
  )
  const names = items.map((item) => item.name).join(', ')
  const reason = `${request.occasion} look with ${names}. Color ${Math.round(breakdown.color)}, weather fit ${Math.round(breakdown.weather)}, formality ${Math.round(breakdown.formality)}.`
  return {
    item_ids: items.map((item) => item.id),
    score: clamp(score),
    reason,
    breakdown,
  }
}
