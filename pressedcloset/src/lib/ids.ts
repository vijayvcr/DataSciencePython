export function uid(prefix = 'id'): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export function todayISO(date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

export function hashIds(ids: string[]): string {
  return [...ids].sort().join('|')
}
