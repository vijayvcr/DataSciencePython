import type { Item, Outfit, WearLog } from '../types'
import { costPerWear, wearCount } from './insights'

export function wardrobeCsv(items: Item[], wears: WearLog[]): string {
  const header = ['id', 'name', 'category', 'brand', 'size', 'status', 'price', 'wears', 'cost_per_wear', 'colors', 'season']
  const rows = items.map((item) => [
    item.id,
    item.name,
    item.category,
    item.brand,
    item.size,
    item.status,
    item.price ?? '',
    wearCount(item.id, wears),
    costPerWear(item, wears)?.toFixed(2) ?? '',
    item.colors.join('|'),
    item.season.join('|'),
  ])
  return [header, ...rows].map((row) => row.map((cell) => {
    const value = String(cell)
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return `"${safe.replaceAll('"', '""')}"`
  }).join(',')).join('\n')
}

export function downloadText(filename: string, text: string, type: string): void {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

export function printWardrobePdf(items: Item[], outfits: Outfit[]): void {
  const popup = window.open('', '_blank', 'width=800,height=900')
  if (!popup) return
  popup.document.write(`<!doctype html><html><head><title>PressedCloset export</title>
    <style>body{font-family:Georgia,serif;padding:24px;color:#1c1917} h1{margin-bottom:8px} li{margin:4px 0}</style>
    </head><body>
    <h1>PressedCloset wardrobe</h1>
    <p>${items.length} items · ${outfits.length} saved outfits</p>
    <h2>Items</h2>
    <ul>${items.map((item) => `<li>${escapeHtml(item.name)} — ${escapeHtml(item.category)}, ${escapeHtml(item.status)}</li>`).join('')}</ul>
    <h2>Outfits</h2>
    <ul>${outfits.map((outfit) => `<li>${escapeHtml(outfit.name)} (${escapeHtml(outfit.occasion)})</li>`).join('')}</ul>
    </body></html>`)
  popup.document.close()
  popup.focus()
  popup.print()
}
