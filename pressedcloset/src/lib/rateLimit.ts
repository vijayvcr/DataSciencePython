import type { UsageEvent } from '../types'

const LIMITS = {
  iron: 40,
  tag: 40,
  outfit: 30,
  tryon: 20,
} as const

export function withinRateLimit(usage: UsageEvent[], kind: UsageEvent['kind'], now = Date.now()): boolean {
  const windowStart = now - 60 * 60 * 1000
  const count = usage.filter((event) => event.kind === kind && Date.parse(event.created_at) >= windowStart).length
  return count < LIMITS[kind]
}

export function estimatedCost(kind: UsageEvent['kind'], provider: string): number {
  if (provider === 'mock') return 0
  if (kind === 'tryon') return 0.04
  if (kind === 'iron') return 0.02
  if (kind === 'outfit') return 0.01
  return 0.005
}
