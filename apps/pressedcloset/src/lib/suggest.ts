import { matchOutfits } from '../scoring'
import type { ScoreItem } from '../scoring/types'
import type { Item, Occasion, OutfitSuggestion, Season, WeatherSnapshot } from '../types'
import { uid } from './ids'
import { callAi } from './supabase'
import { mockOutfitRank, suggestionCacheKey, validateRankedIds } from './providers'

function toScoreItem(item: Item): ScoreItem {
  return {
    id: item.id,
    category: item.category,
    colors: item.colors,
    color_hex: item.color_hex,
    pattern_type: item.pattern_type,
    season: item.season,
    status: item.status,
    formality: item.formality,
    warmth: item.warmth,
    fabric: item.fabric,
    occasion: item.occasion,
    name: item.name,
  }
}

export function preferenceWeights(feedback: { suggestion_id: string; action: string }[], suggestions: OutfitSuggestion[]): Record<string, number> {
  const weights: Record<string, number> = {}
  for (const entry of feedback) {
    const suggestion = suggestions.find((item) => item.id === entry.suggestion_id)
    if (!suggestion) continue
    const delta = entry.action === 'disliked' ? -1.5 : 1.2
    suggestion.item_ids.forEach((id) => {
      weights[id] = (weights[id] ?? 0) + delta
    })
  }
  return weights
}

export async function suggestOutfits(options: {
  userId: string
  items: Item[]
  wears: { item_id: string; date: string }[]
  occasion: Occasion
  season: Season
  weather: WeatherSnapshot
  includeNeedsIroning: boolean
  freshnessDays: number
  anchorItemId?: string
  date?: string
  style?: string
  useCloud?: boolean
  cache?: Record<string, OutfitSuggestion[]>
  flush?: () => Promise<void>
  feedback: { suggestion_id: string; action: string }[]
  previous: OutfitSuggestion[]
}): Promise<{ suggestions: OutfitSuggestion[]; gaps: string[]; cacheKey: string; source: OutfitSuggestion['source']; cost: number }> {
  const cacheKey = suggestionCacheKey({
    occasion: options.occasion,
    season: options.season,
    weather: options.weather,
    include: options.includeNeedsIroning,
    freshness: options.freshnessDays,
    anchor: options.anchorItemId ?? '',
    date: options.date ?? '',
    style: options.style ?? '',
    feedback: options.feedback.length,
    provider: options.useCloud ? 'cloud' : 'mock',
    items: options.items.map((item) => `${item.id}:${item.status}`).join(','),
  })
  const rules = matchOutfits(options.items.map(toScoreItem), options.wears, {
    occasion: options.occasion,
    season: options.season,
    weather: { temperature_c: options.weather.temperature_c, precipitation_mm: options.weather.precipitation_mm },
    includeNeedsIroning: options.includeNeedsIroning,
    freshnessDays: options.freshnessDays,
    today: options.date,
    anchorItemId: options.anchorItemId,
    preferenceWeights: preferenceWeights(options.feedback, options.previous),
  })
  const cached = options.cache?.[cacheKey]
  if (cached?.length) return { suggestions: cached, gaps: rules.gaps, cacheKey, source: cached[0].source, cost: 0 }
  const allowed = new Set(rules.outfits.flatMap((outfit) => outfit.item_ids))
  let source: OutfitSuggestion['source'] = 'rules'
  let cost = 0
  let ranked = rules.outfits.slice(0, 5).map((outfit, index) => ({
    outfit_name: `${options.occasion.charAt(0).toUpperCase()}${options.occasion.slice(1)} look ${index + 1}`,
    item_ids: outfit.item_ids,
    reason: outfit.reason,
    confidence: outfit.score / 100,
    score: outfit.score,
  }))
  if (rules.outfits.length) {
    try {
      let llm: { outfit_name: string; item_ids: string[]; reason: string; confidence: number }[] = []
      let next: OutfitSuggestion['source'] = 'mock'
      if (options.useCloud) {
        await options.flush?.()
        const result = await callAi<{ provider: string; outfits?: typeof llm; cost_usd?: number }>('rank', {
          outfits: rules.outfits.map(({ item_ids, score }) => ({ item_ids, score })),
          occasion: options.occasion,
          weather: `${options.weather.summary}, ${Math.round(options.weather.temperature_c)}°C${options.weather.precipitation_mm >= 0.5 ? ', rain' : ''}, ${options.season}`,
          style: options.style ?? '',
        }, AbortSignal.timeout(8000))
        if (result.outfits) {
          llm = result.outfits
          next = 'llm'
          cost = result.cost_usd ?? 0
        }
      }
      if (next === 'mock') llm = await mockOutfitRank.rank({ outfits: rules.outfits, items: options.items, occasion: options.occasion })
      const valid = validateRankedIds(llm, allowed)
      if (valid.length) {
        source = next
        ranked = valid.slice(0, 5).map((entry, index) => ({
          ...entry,
          score: rules.outfits.find((outfit) => outfit.item_ids.join() === entry.item_ids.join())?.score ?? 70 - index,
        }))
      }
    } catch {
      source = 'rules'
    }
  }
  const suggestions: OutfitSuggestion[] = ranked.map((entry) => ({
    id: uid('sug'),
    user_id: options.userId,
    name: entry.outfit_name,
    item_ids: entry.item_ids,
    score: entry.score,
    reason: entry.reason,
    occasion: options.occasion,
    weather_json: options.weather,
    confidence: entry.confidence,
    source,
    created_at: new Date().toISOString(),
  }))
  return { suggestions, gaps: rules.gaps, cacheKey, source, cost }
}
