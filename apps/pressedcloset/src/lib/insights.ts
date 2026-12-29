import type { Item, WearLog } from '../types'
import { daysBetween } from '../scoring/filters'
import { todayISO } from './ids'

export function wearCount(itemId: string, logs: WearLog[]): number {
  return logs.filter((log) => log.item_id === itemId).length
}

export function costPerWear(item: Item, logs: WearLog[]): number | null {
  if (item.price == null) return null
  const wears = wearCount(item.id, logs)
  if (!wears) return item.price
  return item.price / wears
}

export function unwornInDays(items: Item[], logs: WearLog[], days = 90, today = todayISO()): Item[] {
  return items.filter((item) => {
    const last = logs.filter((log) => log.item_id === item.id).map((log) => log.date).sort().at(-1)
    if (!last) return true
    return daysBetween(today, last) >= days
  })
}

export function countBy<T extends string>(values: T[]): Record<string, number> {
  return values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] ?? 0) + 1
    return acc
  }, {})
}
