export type Category = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'accessory'
export type ItemStatus = 'clean' | 'worn' | 'needs_washing' | 'needs_ironing' | 'at_dry_cleaner'
export type ProcessingStatus = 'queued' | 'processing' | 'done' | 'failed'
export type PatternType = 'solid' | 'stripe' | 'check' | 'floral' | 'graphic' | 'print' | 'texture'
export type Season = 'spring' | 'summer' | 'fall' | 'winter'
export type Occasion = 'casual' | 'work' | 'formal' | 'date' | 'sport' | 'travel'
export type IronTemp = 'none' | 'low' | 'medium' | 'high'
export type FeedbackAction = 'saved' | 'worn' | 'disliked'
export type TryOnMode = 'quick' | 'photo'
export type TryOnStatus = 'queued' | 'processing' | 'done' | 'failed' | 'cancelled'
export type AvatarType = 'mannequin' | 'photo'
export type ThemeMode = 'light' | 'dark' | 'system'

export interface Item {
  id: string
  user_id: string
  name: string
  category: Category
  colors: string[]
  color_hex: string[]
  pattern_type: PatternType
  season: Season[]
  brand: string
  size: string
  material: string
  fabric: string
  price: number | null
  purchase_date: string | null
  status: ItemStatus
  favorite: boolean
  notes: string
  formality: number
  warmth: number
  fit_type: string
  stretch: string
  length_cm: number | null
  occasion: Occasion[]
  care_instructions: string
  iron_temp: IronTemp
  original_image_url: string
  processed_image_url: string | null
  processing_status: ProcessingStatus
  processing_error: string | null
  keep_original: boolean
  created_at: string
}

export interface WearLog {
  id: string
  user_id?: string
  item_id: string
  date: string
}

export interface IronLog {
  id: string
  user_id?: string
  item_id: string
  date: string
}

export interface Outfit {
  id: string
  user_id: string
  name: string
  occasion: Occasion
  item_ids: string[]
  planned_date: string | null
  created_at: string
}

export interface OutfitSuggestion {
  id: string
  user_id: string
  name: string
  item_ids: string[]
  score: number
  reason: string
  occasion: Occasion
  weather_json: WeatherSnapshot | null
  confidence: number
  source: 'rules' | 'llm' | 'mock'
  created_at: string
}

export interface OutfitFeedback {
  id: string
  user_id?: string
  suggestion_id: string
  action: FeedbackAction
  reason: string
  created_at: string
}

export interface BodyProfile {
  id: string
  user_id: string
  photo_urls: string[]
  height_cm: number | null
  build: string
  fit_pref: string
  avatar_type: AvatarType
  consent_at: string | null
  adult_confirmed: boolean
  photos_consented: boolean
}

export interface TryOnResult {
  id: string
  user_id: string
  outfit_id: string | null
  item_ids: string[]
  body_profile_id: string | null
  mode: TryOnMode
  result_url: string | null
  status: TryOnStatus
  provider: string
  cache_key: string
  layer_progress: string[]
  error: string | null
  reported?: boolean
  created_at: string
}

export interface WeatherSnapshot {
  temperature_c: number
  precipitation_mm: number
  weather_code: number
  summary: string
  source: 'open-meteo' | 'manual'
  location_label: string
}

export interface UsageEvent {
  id: string
  user_id?: string
  kind: 'iron' | 'tag' | 'outfit' | 'tryon' | 'body'
  provider: string
  estimated_cost_usd: number
  created_at: string
}

export interface StylePrefs {
  preferred_colors: string[]
  avoided_colors: string[]
  preferred_formality: number | null
}

export interface AppSettings {
  theme: ThemeMode
  include_needs_ironing: boolean
  freshness_days: number
  style: StylePrefs
  onboarding_done: boolean
  last_weather: WeatherSnapshot | null
}

export interface SessionUser {
  id: string
  email: string
  name: string
  mode: 'demo' | 'local' | 'cloud'
}

export interface WardrobeState {
  user: SessionUser | null
  items: Item[]
  wearLogs: WearLog[]
  ironLogs: IronLog[]
  outfits: Outfit[]
  suggestions: OutfitSuggestion[]
  feedback: OutfitFeedback[]
  bodyProfile: BodyProfile | null
  tryOnResults: TryOnResult[]
  usage: UsageEvent[]
  settings: AppSettings
  suggestionCache: Record<string, OutfitSuggestion[]>
  history?: OutfitSuggestion[]
}

export interface TagResult {
  category: Category
  colors: string[]
  color_hex: string[]
  pattern_type: PatternType
  season: Season[]
  formality: number
  warmth: number
  fabric: string
}

export const CATEGORIES: Category[] = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory']
export const STATUSES: ItemStatus[] = ['clean', 'worn', 'needs_washing', 'needs_ironing', 'at_dry_cleaner']
export const SEASONS: Season[] = ['spring', 'summer', 'fall', 'winter']
export const OCCASIONS: Occasion[] = ['casual', 'work', 'formal', 'date', 'sport', 'travel']
export const PATTERNS: PatternType[] = ['solid', 'stripe', 'check', 'floral', 'graphic', 'print', 'texture']

export const STATUS_LABEL: Record<ItemStatus, string> = {
  clean: 'Clean',
  worn: 'Worn',
  needs_washing: 'Needs washing',
  needs_ironing: 'Needs ironing',
  at_dry_cleaner: 'At dry cleaner',
}

export const CATEGORY_LABEL: Record<Category, string> = {
  top: 'Top',
  bottom: 'Bottom',
  dress: 'Dress',
  outerwear: 'Outerwear',
  shoes: 'Shoes',
  accessory: 'Accessory',
}
