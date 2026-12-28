import type { Category, PatternType } from '../types'

function patternMarkup(pattern: PatternType, accent: string): string {
  if (pattern === 'stripe') {
    return `<g opacity="0.28">${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${70 + i * 18}" y="40" width="8" height="180" fill="${accent}"/>`).join('')}</g>`
  }
  if (pattern === 'check') {
    return `<g opacity="0.22">${[0, 1, 2, 3].map((i) => `<rect x="78" y="${58 + i * 28}" width="104" height="10" fill="${accent}"/>`).join('')}${[0, 1, 2].map((i) => `<rect x="${90 + i * 28}" y="50" width="10" height="140" fill="${accent}"/>`).join('')}</g>`
  }
  if (pattern === 'floral' || pattern === 'print') {
    return `<g opacity="0.35">${[0, 1, 2, 3, 4].map((i) => `<circle cx="${92 + (i % 3) * 28}" cy="${78 + Math.floor(i / 3) * 36}" r="7" fill="${accent}"/>`).join('')}</g>`
  }
  if (pattern === 'graphic') {
    return `<rect x="104" y="92" width="52" height="28" rx="6" fill="${accent}" opacity="0.55"/>`
  }
  return ''
}

function silhouette(category: Category, color: string): string {
  const stroke = '#00000033'
  if (category === 'top') {
    return `<path d="M78 58 L108 46 H152 L182 58 L196 92 L176 100 L170 86 V196 H90 V86 L84 100 L64 92 Z" fill="${color}" stroke="${stroke}" stroke-width="2"/>`
  }
  if (category === 'bottom') {
    return `<path d="M96 52 H164 L172 196 H142 L130 118 L118 196 H88 Z" fill="${color}" stroke="${stroke}" stroke-width="2"/>`
  }
  if (category === 'dress') {
    return `<path d="M100 50 H160 L176 96 L168 96 L186 200 H74 L92 96 H84 Z" fill="${color}" stroke="${stroke}" stroke-width="2"/>`
  }
  if (category === 'outerwear') {
    return `<path d="M70 56 L108 42 H152 L190 56 L204 104 L180 112 L174 92 V204 H86 V92 L80 112 L56 104 Z" fill="${color}" stroke="${stroke}" stroke-width="2"/><path d="M128 48 V204" stroke="#00000044" stroke-width="3"/>`
  }
  if (category === 'shoes') {
    return `<path d="M58 138 H150 C176 138 196 150 202 168 H58 C50 168 46 156 58 138 Z" fill="${color}" stroke="${stroke}" stroke-width="2"/><path d="M150 118 H188 C198 118 206 128 202 142 H150 Z" fill="${color}" stroke="${stroke}" stroke-width="2"/>`
  }
  return `<rect x="86" y="86" width="88" height="88" rx="20" fill="${color}" stroke="${stroke}" stroke-width="2"/><circle cx="130" cy="130" r="18" fill="#ffffff55"/>`
}

export function garmentSvg(options: {
  category: Category
  color: string
  accent?: string
  pattern?: PatternType
  label?: string
  crumpled?: boolean
  transparent?: boolean
}): string {
  const accent = options.accent ?? '#ffffff'
  const pattern = options.pattern ?? 'solid'
  const bg = options.transparent ? 'none' : options.crumpled ? '#d9d3c7' : '#e7e1d8'
  const wrinkle = options.crumpled
    ? `<path d="M70 80 C110 70, 120 110, 90 130 S150 160, 180 140" stroke="#00000022" fill="none" stroke-width="6"/>
       <path d="M80 160 C120 150, 140 190, 100 200" stroke="#00000018" fill="none" stroke-width="5"/>`
    : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 260">
    ${options.transparent ? '' : `<rect width="260" height="260" fill="${bg}"/>`}
    ${silhouette(options.category, options.color)}
    ${patternMarkup(pattern, accent)}
    ${wrinkle}
  </svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function mannequinSvg(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 520">
    <rect width="280" height="520" fill="#f4f4f2"/>
    <circle cx="140" cy="58" r="32" fill="#d7c4b0"/>
    <rect x="124" y="88" width="32" height="22" rx="8" fill="#d7c4b0"/>
    <path d="M86 118 H194 L210 250 H70 Z" fill="#cbb8a4"/>
    <path d="M78 250 H132 L124 470 H86 Z" fill="#cbb8a4"/>
    <path d="M148 250 H202 L194 470 H156 Z" fill="#cbb8a4"/>
    <path d="M70 130 L42 250 L62 256 L90 150 Z" fill="#cbb8a4"/>
    <path d="M210 130 L238 250 L218 256 L190 150 Z" fill="#cbb8a4"/>
  </svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
