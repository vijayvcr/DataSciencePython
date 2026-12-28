const NEUTRAL_NAMES = new Set([
  'black',
  'white',
  'gray',
  'grey',
  'navy',
  'beige',
  'cream',
  'ivory',
  'brown',
  'tan',
  'khaki',
  'charcoal',
  'stone',
  'taupe',
  'camel',
])

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = hex.replace('#', '').trim()
  if (cleaned.length !== 6) return null
  const value = Number.parseInt(cleaned, 16)
  if (Number.isNaN(value)) return null
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 }
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
  else if (max === gn) h = ((bn - rn) / d + 2) / 6
  else h = ((rn - gn) / d + 4) / 6
  return { h: h * 360, s, l }
}

export function isNeutral(colorName: string, hex?: string): boolean {
  if (NEUTRAL_NAMES.has(colorName.trim().toLowerCase())) return true
  if (!hex) return false
  const rgb = hexToRgb(hex)
  if (!rgb) return false
  const { s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b)
  return s < 0.18 || l < 0.12 || l > 0.9
}

export function hueBucket(hex: string): number | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b)
  if (s < 0.18 || l < 0.12 || l > 0.9) return null
  return Math.round(h / 30)
}

export function uniqueNonNeutralHues(items: { colors: string[]; color_hex: string[] }[]): number[] {
  const hues = new Set<number>()
  for (const item of items) {
    item.colors.forEach((name, index) => {
      const hex = item.color_hex[index] ?? item.color_hex[0]
      if (isNeutral(name, hex)) return
      const bucket = hex ? hueBucket(hex) : null
      if (bucket !== null) hues.add(bucket)
    })
  }
  return [...hues]
}
