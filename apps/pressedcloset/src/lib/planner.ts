import { matchOutfits } from '../scoring'
import type { ScoreItem, WearRecord } from '../scoring/types'
import type { Item, Occasion, Outfit, Season, WeatherSnapshot } from '../types'
import { uid } from './ids'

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

export function planWeek(options: {
  items: Item[]
  wears: WearRecord[]
  startDate: string
  occasion: Occasion
  season: Season
  weather: WeatherSnapshot
  includeNeedsIroning: boolean
  freshnessDays: number
  userId: string
}): Outfit[] {
  const used = new Set<string>()
  const planned: Outfit[] = []
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(`${options.startDate}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() + offset)
    const iso = date.toISOString().slice(0, 10)
    const available = options.items.filter((item) => !used.has(item.id))
    const result = matchOutfits(available.map(toScoreItem), options.wears, {
      occasion: options.occasion,
      season: options.season,
      weather: {
        temperature_c: options.weather.temperature_c,
        precipitation_mm: options.weather.precipitation_mm,
      },
      includeNeedsIroning: options.includeNeedsIroning,
      freshnessDays: options.freshnessDays,
      today: iso,
    })
    const pick = result.outfits[0]
    if (!pick) continue
    pick.item_ids.forEach((id) => used.add(id))
    planned.push({
      id: uid('plan'),
      user_id: options.userId,
      name: `Day ${offset + 1}`,
      occasion: options.occasion,
      item_ids: pick.item_ids,
      planned_date: iso,
      created_at: new Date().toISOString(),
    })
  }
  return planned
}
