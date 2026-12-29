import type { AppSettings, WardrobeState } from '../types'

export const defaultSettings: AppSettings = {
  theme: 'system',
  include_needs_ironing: false,
  freshness_days: 3,
  style: {
    preferred_colors: [],
    avoided_colors: [],
    preferred_formality: null,
  },
  onboarding_done: false,
  last_weather: null,
}

export function emptyState(): WardrobeState {
  return {
    user: null,
    items: [],
    wearLogs: [],
    ironLogs: [],
    outfits: [],
    suggestions: [],
    feedback: [],
    bodyProfile: null,
    tryOnResults: [],
    usage: [],
    settings: defaultSettings,
    suggestionCache: {},
  }
}
