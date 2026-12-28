const COLOR_NAMES: { name: string; hex: string }[] = [
  { name: 'black', hex: '#1a1a1a' },
  { name: 'white', hex: '#f4f1ea' },
  { name: 'gray', hex: '#8d8d8d' },
  { name: 'navy', hex: '#1f2a44' },
  { name: 'blue', hex: '#2f5d9f' },
  { name: 'brown', hex: '#7a5230' },
  { name: 'beige', hex: '#d8c7a1' },
  { name: 'green', hex: '#3f6b4a' },
  { name: 'olive', hex: '#6b7c4a' },
  { name: 'red', hex: '#b42318' },
  { name: 'rust', hex: '#b85c38' },
  { name: 'pink', hex: '#d48aa0' },
  { name: 'purple', hex: '#6d4c9f' },
  { name: 'gold', hex: '#d4af37' },
  { name: 'yellow', hex: '#e0b100' },
]

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    if (src.startsWith('http')) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not read image'))
    image.src = src
  })
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export async function compressImage(file: File, maxEdge = 2048): Promise<string> {
  const source = await fileToDataUrl(file)
  const image = await loadImage(source)
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.drawImage(image, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', 0.86)
}

function nearestColor(r: number, g: number, b: number): { name: string; hex: string } {
  let best = COLOR_NAMES[0]
  let bestDist = Number.POSITIVE_INFINITY
  for (const color of COLOR_NAMES) {
    const n = Number.parseInt(color.hex.slice(1), 16)
    const cr = (n >> 16) & 255
    const cg = (n >> 8) & 255
    const cb = n & 255
    const dist = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2
    if (dist < bestDist) {
      best = color
      bestDist = dist
    }
  }
  return best
}

export async function dominantColors(dataUrl: string, count = 3): Promise<{ colors: string[]; color_hex: string[] }> {
  const image = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = 48
  canvas.height = 48
  const ctx = canvas.getContext('2d')
  if (!ctx) return { colors: ['gray'], color_hex: ['#8d8d8d'] }
  ctx.drawImage(image, 0, 0, 48, 48)
  const { data } = ctx.getImageData(0, 0, 48, 48)
  const buckets = new Map<string, { name: string; hex: string; n: number }>()
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const a = data[i + 3]
    if (a < 200) continue
    if (r > 235 && g > 235 && b > 235) continue
    const nearest = nearestColor(r, g, b)
    const current = buckets.get(nearest.name) ?? { ...nearest, n: 0 }
    current.n += 1
    buckets.set(nearest.name, current)
  }
  const ranked = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, count)
  if (!ranked.length) return { colors: ['gray'], color_hex: ['#8d8d8d'] }
  return { colors: ranked.map((entry) => entry.name), color_hex: ranked.map((entry) => entry.hex) }
}

export async function mockIronImage(dataUrl: string): Promise<string> {
  const image = await loadImage(dataUrl)
  const size = 768
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.fillStyle = '#f4f4f2'
  ctx.fillRect(0, 0, size, size)
  const scale = Math.min((size * 0.82) / image.width, (size * 0.82) / image.height)
  const width = image.width * scale
  const height = image.height * scale
  const x = (size - width) / 2
  const y = (size - height) / 2
  ctx.filter = 'contrast(1.06) saturate(1.04) blur(0.35px)'
  ctx.drawImage(image, x, y, width, height)
  ctx.filter = 'none'
  const frame = ctx.getImageData(0, 0, size, size)
  const pixels = frame.data
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i]
    const g = pixels[i + 1]
    const b = pixels[i + 2]
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    if (max > 210 && max - min < 28) {
      pixels[i] = 244
      pixels[i + 1] = 244
      pixels[i + 2] = 242
    }
  }
  ctx.putImageData(frame, 0, 0)
  return canvas.toDataURL('image/jpeg', 0.9)
}

export async function photoQuality(dataUrl: string): Promise<{ ok: boolean; notes: string[] }> {
  const image = await loadImage(dataUrl)
  const notes: string[] = []
  if (image.height < image.width) notes.push('Use a portrait, full-body photo.')
  if (Math.min(image.width, image.height) < 480) notes.push('Photo is a bit small; stand closer or use a higher-resolution shot.')
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 32
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.drawImage(image, 0, 0, 32, 32)
    const { data } = ctx.getImageData(0, 0, 32, 32)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3
    const avg = sum / (data.length / 4)
    if (avg < 50) notes.push('The photo looks dark. Try better light.')
    if (avg > 230) notes.push('The photo looks overexposed.')
  }
  return { ok: notes.length === 0, notes }
}

export function readFileList(files: FileList | File[], limit = 20): File[] {
  return [...files].slice(0, limit)
}
