import type { Category, ItemStatus, Occasion, PatternType, Season } from '../types'

export interface ScoreItem {
  id: string
  category: Category
  colors: string[]
  color_hex: string[]
  pattern_type: PatternType
  season: Season[]
  status: ItemStatus
  formality: number
  warmth: number
  fabric: string
  occasion: Occasion[]
  name: string
}

export interface WearRecord {
  item_id: string
  date: string
}

export interface WeatherInput {
  temperature_c: number
  precipitation_mm: number
}

export interface MatchRequest {
  occasion: Occasion
  season: Season
  weather: WeatherInput
  stylePreference?: string
  anchorItemId?: string
  includeNeedsIroning?: boolean
  freshnessDays?: number
  today?: string
  preferenceWeights?: Record<string, number>
}

export interface ScoredOutfit {
  item_ids: string[]
  score: number
  reason: string
  breakdown: {
    color: number
    pattern: number
    formality: number
    weather: number
    freshness: number
    preference: number
  }
}

export interface MatchResult {
  outfits: ScoredOutfit[]
  gaps: string[]
  eligibleCount: number
  excludedCount: number
}
