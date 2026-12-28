import type { Item, WearLog } from '../types'
import { wearCount } from './insights'

export type SortKey = 'recent' | 'most_worn' | 'least_worn'

export interface CatalogFilters {
  query: string
  category: string
  color: string
  season: string
  brand: string
  size: string
  occasion: string
  favorite: boolean
  status: string
  sort: SortKey
}

export const emptyFilters: CatalogFilters = {
  query: '',
  category: '',
  color: '',
  season: '',
  brand: '',
  size: '',
  occasion: '',
  favorite: false,
  status: '',
  sort: 'recent',
}

export function displayImage(item: Item): string {
  if (item.keep_original) return item.original_image_url
  return item.processed_image_url || item.original_image_url
}

export function filterItems(items: Item[], wears: WearLog[], filters: CatalogFilters): Item[] {
  const query = filters.query.trim().toLowerCase()
  const filtered = items.filter((item) => {
    if (filters.category && item.category !== filters.category) return false
    if (filters.color && !item.colors.includes(filters.color) && !item.color_hex.includes(filters.color)) return false
    if (filters.season && !item.season.includes(filters.season as Item['season'][number])) return false
    if (filters.brand && item.brand !== filters.brand) return false
    if (filters.size && item.size !== filters.size) return false
    if (filters.occasion && !item.occasion.includes(filters.occasion as Item['occasion'][number])) return false
    if (filters.favorite && !item.favorite) return false
    if (filters.status && item.status !== filters.status) return false
    if (!query) return true
    const hay = [item.name, item.brand, item.category, item.notes, item.fabric, ...item.colors].join(' ').toLowerCase()
    return hay.includes(query)
  })
  return filtered.sort((a, b) => {
    if (filters.sort === 'most_worn') return wearCount(b.id, wears) - wearCount(a.id, wears)
    if (filters.sort === 'least_worn') return wearCount(a.id, wears) - wearCount(b.id, wears)
    return b.created_at.localeCompare(a.created_at)
  })
}
