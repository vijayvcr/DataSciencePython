import { garmentSvg, mannequinSvg } from '../lib/garments'
import type { BodyProfile, Item, Outfit, WearLog } from '../types'

const USER = 'demo-user'

function item(partial: Omit<Item, 'user_id' | 'original_image_url' | 'processed_image_url' | 'processing_status' | 'processing_error' | 'keep_original' | 'created_at'> & { color: string }): Item {
  const processed = garmentSvg({
    category: partial.category,
    color: partial.color,
    accent: partial.color_hex[1] ?? '#ffffff',
    pattern: partial.pattern_type,
  })
  const original = garmentSvg({
    category: partial.category,
    color: partial.color,
    accent: partial.color_hex[1] ?? '#ffffff',
    pattern: partial.pattern_type,
    crumpled: true,
  })
  const { color, ...rest } = partial
  void color
  return {
    ...rest,
    user_id: USER,
    original_image_url: original,
    processed_image_url: processed,
    processing_status: 'done',
    processing_error: null,
    keep_original: false,
    created_at: '2026-11-02T12:00:00.000Z',
  }
}

export const SEED_ITEMS: Item[] = [
  item({ id: 'item-01', name: 'Oxford white shirt', category: 'top', colors: ['white'], color_hex: ['#f4f1ea'], pattern_type: 'solid', season: ['spring', 'fall', 'winter'], brand: 'Uniqlo', size: 'M', material: 'Cotton', fabric: 'cotton', price: 39, purchase_date: '2025-03-12', status: 'clean', favorite: true, notes: 'Work staple', formality: 4, warmth: 2, fit_type: 'regular', stretch: 'none', length_cm: 74, occasion: ['work', 'formal'], care_instructions: 'Warm iron', iron_temp: 'medium', color: '#f4f1ea' }),
  item({ id: 'item-02', name: 'Navy merino crew', category: 'top', colors: ['navy'], color_hex: ['#1f2a44'], pattern_type: 'solid', season: ['fall', 'winter'], brand: 'Everlane', size: 'M', material: 'Merino', fabric: 'wool', price: 78, purchase_date: '2025-10-01', status: 'clean', favorite: true, notes: '', formality: 3, warmth: 4, fit_type: 'slim', stretch: 'low', length_cm: 68, occasion: ['work', 'casual', 'date'], care_instructions: 'Cool iron', iron_temp: 'low', color: '#1f2a44' }),
  item({ id: 'item-03', name: 'Breton stripe tee', category: 'top', colors: ['navy', 'white'], color_hex: ['#1f2a44', '#f7f7f7'], pattern_type: 'stripe', season: ['spring', 'summer'], brand: 'Saint James', size: 'M', material: 'Cotton', fabric: 'cotton', price: 85, purchase_date: '2024-06-18', status: 'needs_ironing', favorite: false, notes: 'Needs a press', formality: 2, warmth: 1, fit_type: 'regular', stretch: 'low', length_cm: 66, occasion: ['casual', 'travel'], care_instructions: 'Medium iron', iron_temp: 'medium', color: '#1f2a44' }),
  item({ id: 'item-04', name: 'Black silk blouse', category: 'top', colors: ['black'], color_hex: ['#1a1a1a'], pattern_type: 'solid', season: ['spring', 'fall', 'winter'], brand: 'COS', size: 'S', material: 'Silk', fabric: 'silk', price: 120, purchase_date: '2025-01-20', status: 'at_dry_cleaner', favorite: true, notes: 'Dry clean only', formality: 5, warmth: 2, fit_type: 'regular', stretch: 'none', length_cm: 62, occasion: ['formal', 'date', 'work'], care_instructions: 'Dry clean', iron_temp: 'low', color: '#1a1a1a' }),
  item({ id: 'item-05', name: 'Olive linen shirt', category: 'top', colors: ['olive'], color_hex: ['#6b7c4a'], pattern_type: 'texture', season: ['spring', 'summer'], brand: 'Muji', size: 'M', material: 'Linen', fabric: 'linen', price: 49, purchase_date: '2025-05-04', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 1, fit_type: 'relaxed', stretch: 'none', length_cm: 72, occasion: ['casual', 'travel', 'date'], care_instructions: 'High iron while damp', iron_temp: 'high', color: '#6b7c4a' }),
  item({ id: 'item-06', name: 'Heather grey hoodie', category: 'top', colors: ['gray'], color_hex: ['#9aa0a6'], pattern_type: 'solid', season: ['fall', 'winter', 'spring'], brand: 'Nike', size: 'M', material: 'Fleece', fabric: 'cotton blend', price: 65, purchase_date: '2024-11-11', status: 'worn', favorite: false, notes: '', formality: 1, warmth: 4, fit_type: 'relaxed', stretch: 'medium', length_cm: 70, occasion: ['sport', 'casual'], care_instructions: 'Do not iron print', iron_temp: 'low', color: '#9aa0a6' }),
  item({ id: 'item-07', name: 'Rust knit polo', category: 'top', colors: ['rust'], color_hex: ['#b85c38'], pattern_type: 'texture', season: ['spring', 'fall'], brand: 'Arket', size: 'M', material: 'Cotton', fabric: 'cotton', price: 55, purchase_date: '2025-09-09', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 2, fit_type: 'regular', stretch: 'low', length_cm: 68, occasion: ['casual', 'work'], care_instructions: 'Medium iron', iron_temp: 'medium', color: '#b85c38' }),
  item({ id: 'item-08', name: 'Ivory cashmere turtleneck', category: 'top', colors: ['ivory'], color_hex: ['#efe6d6'], pattern_type: 'solid', season: ['winter'], brand: 'Naadam', size: 'M', material: 'Cashmere', fabric: 'cashmere', price: 145, purchase_date: '2024-12-02', status: 'clean', favorite: true, notes: '', formality: 4, warmth: 5, fit_type: 'slim', stretch: 'low', length_cm: 64, occasion: ['work', 'date', 'formal'], care_instructions: 'Cool iron with cloth', iron_temp: 'low', color: '#efe6d6' }),
  item({ id: 'item-09', name: 'Charcoal wool trousers', category: 'bottom', colors: ['charcoal'], color_hex: ['#3a3a3a'], pattern_type: 'solid', season: ['fall', 'winter', 'spring'], brand: 'Suitsupply', size: '32', material: 'Wool', fabric: 'wool', price: 189, purchase_date: '2024-09-15', status: 'clean', favorite: true, notes: '', formality: 5, warmth: 3, fit_type: 'tailored', stretch: 'none', length_cm: 102, occasion: ['work', 'formal'], care_instructions: 'Steam or medium iron', iron_temp: 'medium', color: '#3a3a3a' }),
  item({ id: 'item-10', name: 'Indigo straight jeans', category: 'bottom', colors: ['blue'], color_hex: ['#2c4c7c'], pattern_type: 'solid', season: ['spring', 'fall', 'winter', 'summer'], brand: 'A.P.C.', size: '31', material: 'Denim', fabric: 'denim', price: 160, purchase_date: '2023-08-08', status: 'clean', favorite: true, notes: '', formality: 2, warmth: 2, fit_type: 'straight', stretch: 'low', length_cm: 100, occasion: ['casual', 'travel', 'date'], care_instructions: 'Wash inside out', iron_temp: 'medium', color: '#2c4c7c' }),
  item({ id: 'item-11', name: 'Khaki chinos', category: 'bottom', colors: ['khaki'], color_hex: ['#c2b280'], pattern_type: 'solid', season: ['spring', 'summer', 'fall'], brand: 'Bonobos', size: '32', material: 'Cotton', fabric: 'cotton', price: 88, purchase_date: '2025-04-22', status: 'needs_washing', favorite: false, notes: '', formality: 3, warmth: 2, fit_type: 'slim', stretch: 'low', length_cm: 101, occasion: ['work', 'casual'], care_instructions: 'Medium iron', iron_temp: 'medium', color: '#c2b280' }),
  item({ id: 'item-12', name: 'Black tailored shorts', category: 'bottom', colors: ['black'], color_hex: ['#161616'], pattern_type: 'solid', season: ['summer'], brand: 'COS', size: 'M', material: 'Cotton', fabric: 'cotton', price: 59, purchase_date: '2025-06-01', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 1, fit_type: 'regular', stretch: 'none', length_cm: 48, occasion: ['casual', 'travel'], care_instructions: 'Medium iron', iron_temp: 'medium', color: '#161616' }),
  item({ id: 'item-13', name: 'Olive cargo pants', category: 'bottom', colors: ['olive'], color_hex: ['#5c6b45'], pattern_type: 'solid', season: ['spring', 'fall'], brand: 'Carhartt', size: '32', material: 'Canvas', fabric: 'cotton', price: 70, purchase_date: '2024-03-19', status: 'clean', favorite: false, notes: '', formality: 1, warmth: 3, fit_type: 'relaxed', stretch: 'none', length_cm: 104, occasion: ['casual', 'travel'], care_instructions: 'High iron', iron_temp: 'high', color: '#5c6b45' }),
  item({ id: 'item-14', name: 'Cream wide trousers', category: 'bottom', colors: ['cream'], color_hex: ['#efe4cf'], pattern_type: 'solid', season: ['spring', 'summer'], brand: 'Arket', size: 'M', material: 'Linen blend', fabric: 'linen', price: 95, purchase_date: '2025-05-30', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 1, fit_type: 'relaxed', stretch: 'none', length_cm: 103, occasion: ['casual', 'date', 'work'], care_instructions: 'High iron', iron_temp: 'high', color: '#efe4cf' }),
  item({ id: 'item-15', name: 'Black midi dress', category: 'dress', colors: ['black'], color_hex: ['#141414'], pattern_type: 'solid', season: ['spring', 'fall', 'winter'], brand: 'Reformation', size: 'S', material: 'Crepe', fabric: 'poly blend', price: 178, purchase_date: '2024-10-10', status: 'clean', favorite: true, notes: '', formality: 5, warmth: 2, fit_type: 'fitted', stretch: 'low', length_cm: 110, occasion: ['formal', 'date', 'work'], care_instructions: 'Cool iron', iron_temp: 'low', color: '#141414' }),
  item({ id: 'item-16', name: 'Floral summer dress', category: 'dress', colors: ['coral', 'cream'], color_hex: ['#e07a5f', '#f6efe4'], pattern_type: 'floral', season: ['summer'], brand: 'Sézane', size: 'S', material: 'Viscose', fabric: 'viscose', price: 135, purchase_date: '2025-06-14', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 1, fit_type: 'regular', stretch: 'none', length_cm: 98, occasion: ['casual', 'date'], care_instructions: 'Cool iron', iron_temp: 'low', color: '#e07a5f' }),
  item({ id: 'item-17', name: 'Camel wool coat', category: 'outerwear', colors: ['camel'], color_hex: ['#c4a574'], pattern_type: 'solid', season: ['fall', 'winter'], brand: 'Massimo Dutti', size: 'M', material: 'Wool', fabric: 'wool', price: 249, purchase_date: '2023-11-03', status: 'clean', favorite: true, notes: '', formality: 4, warmth: 5, fit_type: 'regular', stretch: 'none', length_cm: 96, occasion: ['work', 'formal', 'date'], care_instructions: 'Steam only', iron_temp: 'low', color: '#c4a574' }),
  item({ id: 'item-18', name: 'Navy trench coat', category: 'outerwear', colors: ['navy'], color_hex: ['#1c2c4a'], pattern_type: 'solid', season: ['spring', 'fall'], brand: 'Burberry-inspired', size: 'M', material: 'Cotton gabardine', fabric: 'cotton', price: 210, purchase_date: '2024-04-04', status: 'clean', favorite: true, notes: 'Rain layer', formality: 4, warmth: 3, fit_type: 'regular', stretch: 'none', length_cm: 108, occasion: ['work', 'travel', 'casual'], care_instructions: 'Medium iron', iron_temp: 'medium', color: '#1c2c4a' }),
  item({ id: 'item-19', name: 'Black rain shell', category: 'outerwear', colors: ['black'], color_hex: ['#1b1b1b'], pattern_type: 'solid', season: ['spring', 'fall', 'winter'], brand: 'Patagonia', size: 'M', material: 'Nylon', fabric: 'nylon', price: 199, purchase_date: '2024-02-12', status: 'clean', favorite: false, notes: 'Waterproof rain layer', formality: 2, warmth: 3, fit_type: 'regular', stretch: 'none', length_cm: 74, occasion: ['casual', 'travel', 'sport'], care_instructions: 'Do not iron', iron_temp: 'none', color: '#1b1b1b' }),
  item({ id: 'item-20', name: 'Denim jacket', category: 'outerwear', colors: ['blue'], color_hex: ['#3d5a80'], pattern_type: 'solid', season: ['spring', 'fall'], brand: 'Levi\'s', size: 'M', material: 'Denim', fabric: 'denim', price: 98, purchase_date: '2022-07-07', status: 'clean', favorite: false, notes: '', formality: 2, warmth: 3, fit_type: 'regular', stretch: 'none', length_cm: 64, occasion: ['casual', 'travel'], care_instructions: 'Medium iron', iron_temp: 'medium', color: '#3d5a80' }),
  item({ id: 'item-21', name: 'Black leather loafers', category: 'shoes', colors: ['black'], color_hex: ['#1a1a1a'], pattern_type: 'solid', season: ['spring', 'fall', 'winter'], brand: 'Allen Edmonds', size: '9', material: 'Leather', fabric: 'leather', price: 295, purchase_date: '2023-09-09', status: 'clean', favorite: true, notes: '', formality: 5, warmth: 2, fit_type: 'regular', stretch: 'none', length_cm: null, occasion: ['work', 'formal', 'date'], care_instructions: 'Condition leather', iron_temp: 'none', color: '#1a1a1a' }),
  item({ id: 'item-22', name: 'White leather sneakers', category: 'shoes', colors: ['white'], color_hex: ['#f3f3f3'], pattern_type: 'solid', season: ['spring', 'summer', 'fall'], brand: 'Common Projects', size: '42', material: 'Leather', fabric: 'leather', price: 220, purchase_date: '2024-05-05', status: 'clean', favorite: true, notes: '', formality: 2, warmth: 1, fit_type: 'regular', stretch: 'none', length_cm: null, occasion: ['casual', 'travel', 'date'], care_instructions: 'Wipe clean', iron_temp: 'none', color: '#f3f3f3' }),
  item({ id: 'item-23', name: 'Brown suede boots', category: 'shoes', colors: ['brown'], color_hex: ['#7a5230'], pattern_type: 'texture', season: ['fall', 'winter'], brand: 'Clarks', size: '9', material: 'Suede', fabric: 'suede', price: 150, purchase_date: '2023-10-21', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 4, fit_type: 'regular', stretch: 'none', length_cm: null, occasion: ['casual', 'work', 'travel'], care_instructions: 'Brush suede', iron_temp: 'none', color: '#7a5230' }),
  item({ id: 'item-24', name: 'Running shoes', category: 'shoes', colors: ['gray', 'lime'], color_hex: ['#8d99ae', '#b5e48c'], pattern_type: 'graphic', season: ['spring', 'summer', 'fall', 'winter'], brand: 'Nike', size: '9.5', material: 'Mesh', fabric: 'mesh', price: 130, purchase_date: '2025-01-08', status: 'worn', favorite: false, notes: '', formality: 1, warmth: 1, fit_type: 'regular', stretch: 'medium', length_cm: null, occasion: ['sport'], care_instructions: 'Air dry', iron_temp: 'none', color: '#8d99ae' }),
  item({ id: 'item-25', name: 'Tan leather belt', category: 'accessory', colors: ['tan'], color_hex: ['#c4a484'], pattern_type: 'solid', season: ['spring', 'summer', 'fall', 'winter'], brand: 'Andersons', size: '90', material: 'Leather', fabric: 'leather', price: 75, purchase_date: '2024-01-15', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 1, fit_type: 'regular', stretch: 'none', length_cm: 90, occasion: ['work', 'casual', 'formal'], care_instructions: 'Condition leather', iron_temp: 'none', color: '#c4a484' }),
  item({ id: 'item-26', name: 'Navy wool scarf', category: 'accessory', colors: ['navy'], color_hex: ['#1f2a44'], pattern_type: 'solid', season: ['fall', 'winter'], brand: 'Acne', size: 'OS', material: 'Wool', fabric: 'wool', price: 90, purchase_date: '2023-12-12', status: 'clean', favorite: false, notes: '', formality: 3, warmth: 5, fit_type: 'regular', stretch: 'none', length_cm: 180, occasion: ['casual', 'work', 'travel'], care_instructions: 'Cool iron', iron_temp: 'low', color: '#1f2a44' }),
  item({ id: 'item-27', name: 'Gold hoop earrings', category: 'accessory', colors: ['gold'], color_hex: ['#d4af37'], pattern_type: 'solid', season: ['spring', 'summer', 'fall', 'winter'], brand: 'Mejuri', size: 'OS', material: 'Gold vermeil', fabric: 'metal', price: 88, purchase_date: '2025-02-14', status: 'clean', favorite: true, notes: '', formality: 4, warmth: 1, fit_type: 'regular', stretch: 'none', length_cm: null, occasion: ['date', 'formal', 'work'], care_instructions: 'Keep dry', iron_temp: 'none', color: '#d4af37' }),
  item({ id: 'item-28', name: 'Canvas tote', category: 'accessory', colors: ['beige'], color_hex: ['#e6d3b3'], pattern_type: 'solid', season: ['spring', 'summer', 'fall'], brand: 'Baggu', size: 'OS', material: 'Canvas', fabric: 'cotton', price: 38, purchase_date: '2024-08-08', status: 'clean', favorite: false, notes: '', formality: 1, warmth: 1, fit_type: 'regular', stretch: 'none', length_cm: null, occasion: ['casual', 'travel'], care_instructions: 'Spot clean', iron_temp: 'low', color: '#e6d3b3' }),
  item({ id: 'item-29', name: 'Checked overshirt', category: 'top', colors: ['brown', 'cream'], color_hex: ['#8c5a3c', '#efe6d6'], pattern_type: 'check', season: ['fall', 'spring'], brand: 'Filson', size: 'M', material: 'Flannel', fabric: 'cotton', price: 110, purchase_date: '2024-09-28', status: 'clean', favorite: false, notes: '', formality: 2, warmth: 3, fit_type: 'relaxed', stretch: 'none', length_cm: 76, occasion: ['casual', 'travel'], care_instructions: 'Medium iron', iron_temp: 'medium', color: '#8c5a3c' }),
  item({ id: 'item-30', name: 'Black ankle boots', category: 'shoes', colors: ['black'], color_hex: ['#111111'], pattern_type: 'solid', season: ['fall', 'winter', 'spring'], brand: 'Vagabond', size: '38', material: 'Leather', fabric: 'leather', price: 180, purchase_date: '2024-10-30', status: 'clean', favorite: false, notes: '', formality: 4, warmth: 3, fit_type: 'regular', stretch: 'none', length_cm: null, occasion: ['work', 'date', 'casual'], care_instructions: 'Condition leather', iron_temp: 'none', color: '#111111' }),
]

export const SEED_WEAR_LOGS: WearLog[] = [
  { id: 'wear-01', item_id: 'item-01', date: '2026-12-20' },
  { id: 'wear-02', item_id: 'item-09', date: '2026-12-20' },
  { id: 'wear-03', item_id: 'item-21', date: '2026-12-20' },
  { id: 'wear-04', item_id: 'item-10', date: '2026-12-18' },
  { id: 'wear-05', item_id: 'item-22', date: '2026-12-18' },
  { id: 'wear-06', item_id: 'item-02', date: '2026-12-10' },
  { id: 'wear-07', item_id: 'item-06', date: '2026-09-01' },
  { id: 'wear-08', item_id: 'item-24', date: '2026-09-02' },
  { id: 'wear-09', item_id: 'item-15', date: '2026-11-22' },
  { id: 'wear-10', item_id: 'item-17', date: '2026-12-01' },
]

export const SEED_OUTFITS: Outfit[] = [
  { id: 'outfit-01', user_id: USER, name: 'Monday office', occasion: 'work', item_ids: ['item-01', 'item-09', 'item-21', 'item-17'], planned_date: null, created_at: '2026-12-01T10:00:00.000Z' },
  { id: 'outfit-02', user_id: USER, name: 'Weekend denim', occasion: 'casual', item_ids: ['item-02', 'item-10', 'item-22', 'item-20'], planned_date: null, created_at: '2026-12-02T10:00:00.000Z' },
  { id: 'outfit-03', user_id: USER, name: 'Rain commute', occasion: 'work', item_ids: ['item-08', 'item-09', 'item-23', 'item-18'], planned_date: null, created_at: '2026-12-03T10:00:00.000Z' },
  { id: 'outfit-04', user_id: USER, name: 'Dinner downtown', occasion: 'date', item_ids: ['item-15', 'item-30', 'item-27'], planned_date: null, created_at: '2026-12-04T10:00:00.000Z' },
  { id: 'outfit-05', user_id: USER, name: 'Travel day', occasion: 'travel', item_ids: ['item-05', 'item-14', 'item-22', 'item-28'], planned_date: null, created_at: '2026-12-05T10:00:00.000Z' },
]

export const SEED_BODY: BodyProfile = {
  id: 'body-demo',
  user_id: USER,
  photo_urls: [mannequinSvg()],
  height_cm: 170,
  build: 'average',
  fit_pref: 'regular',
  avatar_type: 'mannequin',
  consent_at: null,
  adult_confirmed: false,
  photos_consented: false,
}

export const DEMO_USER = {
  id: USER,
  email: 'demo@pressedcloset.local',
  name: 'Demo wardrobe',
  mode: 'demo' as const,
}
