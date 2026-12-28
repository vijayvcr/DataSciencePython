import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import publicConfig from '../../supabase.public.json'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || publicConfig.url
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || publicConfig.publishableKey

export const isCloudEnabled = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = isCloudEnabled
  ? createClient(url, anonKey, { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true } })
  : null

export function requireClient(): SupabaseClient {
  if (!supabase) throw new Error('Cloud mode is not configured')
  return supabase
}

export class FunctionError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function callAi<T>(action: string, body: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  const client = requireClient()
  const { data, error } = await client.functions.invoke('ai', { body: { ...body, action }, ...(signal ? { signal } : {}) })
  if (error) {
    const response = (error as { context?: Response }).context
    if (response && typeof response.json === 'function') {
      const payload = await response.json().catch(() => null)
      if (response.status === 404 && !payload?.error) throw new FunctionError('The ai edge function is not deployed yet.', 404)
      throw new FunctionError(payload?.error ?? 'The AI service failed.', response.status)
    }
    throw new FunctionError('Could not reach the ai edge function.', 0)
  }
  return data as T
}
