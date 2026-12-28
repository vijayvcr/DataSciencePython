import type { MatchRequest, ScoreItem, WearRecord } from './types'

const UNAVAILABLE: ScoreItem['status'][] = ['worn', 'needs_washing', 'at_dry_cleaner']

export function daysBetween(later: string, earlier: string): number {
  const a = Date.parse(`${later}T00:00:00Z`)
  const b = Date.parse(`${earlier}T00:00:00Z`)
  return Math.round((a - b) / 86_400_000)
}

export function lastWornDate(itemId: string, wears: WearRecord[]): string | null {
  const dates = wears.filter((wear) => wear.item_id === itemId).map((wear) => wear.date).sort()
  return dates.at(-1) ?? null
}

export function isRainy(weather: MatchRequest['weather']): boolean {
  return weather.precipitation_mm >= 0.5
}

export function targetWarmth(tempC: number): number {
  if (tempC < 5) return 5
  if (tempC < 12) return 4
  if (tempC < 18) return 3
  if (tempC < 24) return 2
  return 1
}

export function needsOuterwear(tempC: number, rainy: boolean): boolean {
  return rainy || tempC < 16
}

export function isEligible(
  item: ScoreItem,
  request: MatchRequest,
  wears: WearRecord[],
): boolean {
  if (UNAVAILABLE.includes(item.status)) return false
  if (item.status === 'needs_ironing' && !request.includeNeedsIroning) return false
  const today = request.today ?? new Date().toISOString().slice(0, 10)
  const freshness = request.freshnessDays ?? 3
  const last = lastWornDate(item.id, wears)
  if (last && daysBetween(today, last) < freshness) return false
  return true
}

export function seasonFits(item: ScoreItem, season: MatchRequest['season']): boolean {
  return item.season.length === 0 || item.season.includes(season)
}

export function warmthFits(item: ScoreItem, tempC: number): boolean {
  const target = targetWarmth(tempC)
  return Math.abs(item.warmth - target) <= 2
}
