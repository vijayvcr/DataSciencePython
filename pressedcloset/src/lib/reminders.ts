import type { Item } from '../types'

export function careReminders(items: Item[]): string[] {
  const reminders: string[] = []
  const needsIron = items.filter((item) => item.status === 'needs_ironing')
  const needsWash = items.filter((item) => item.status === 'needs_washing' || item.status === 'worn')
  const dryClean = items.filter((item) => item.status === 'at_dry_cleaner')
  if (needsIron.length) {
    reminders.push(
      `${needsIron.length} ${needsIron.length === 1 ? 'item needs' : 'items need'} ironing before Monday.`,
    )
  }
  if (needsWash.length) reminders.push(`${needsWash.length} ${needsWash.length === 1 ? 'item is' : 'items are'} ready for a wash cycle.`)
  if (dryClean.length) reminders.push(`${dryClean.length} ${dryClean.length === 1 ? 'piece is' : 'pieces are'} at the dry cleaner.`)
  return reminders
}
