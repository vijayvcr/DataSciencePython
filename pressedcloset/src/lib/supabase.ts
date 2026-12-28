import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isCloudEnabled = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = isCloudEnabled ? createClient(url!, anonKey!) : null

export async function invokeFunction<T>(name: string, body: unknown): Promise<T> {
  if (!supabase) throw new Error('Cloud mode is not configured')
  const { data, error } = await supabase.functions.invoke(name, { body: body as Record<string, unknown> })
  if (error) throw error
  return data as T
}
