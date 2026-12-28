import type { BodyProfile, Item, Outfit, WearLog } from '../types'
import { isCloudEnabled, supabase } from './supabase'

export async function cloudSignIn(email: string, password: string): Promise<{ id: string; email: string }> {
  if (!supabase) throw new Error('Supabase is not configured')
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error || !data.user) throw error ?? new Error('Sign-in failed')
  return { id: data.user.id, email: data.user.email ?? email }
}

export async function cloudSignUp(email: string, password: string): Promise<{ id: string; email: string }> {
  if (!supabase) throw new Error('Supabase is not configured')
  const { data, error } = await supabase.auth.signUp({ email, password })
  if (error || !data.user) throw error ?? new Error('Sign-up failed')
  return { id: data.user.id, email: data.user.email ?? email }
}

export async function cloudGoogle(): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured')
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
  if (error) throw error
}

export async function cloudSignOut(): Promise<void> {
  if (!supabase) return
  await supabase.auth.signOut()
}

export async function cloudSession(): Promise<{ id: string; email: string } | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return null
  return { id: user.id, email: user.email ?? '' }
}

export async function pullWardrobe(userId: string): Promise<{ items: Item[]; wears: WearLog[]; outfits: Outfit[]; body: BodyProfile | null }> {
  if (!supabase) return { items: [], wears: [], outfits: [], body: null }
  const [items, wears, outfits, body] = await Promise.all([
    supabase.from('items').select('*').eq('user_id', userId),
    supabase.from('wear_logs').select('*'),
    supabase.from('outfits').select('*').eq('user_id', userId),
    supabase.from('body_profiles').select('*').eq('user_id', userId).maybeSingle(),
  ])
  return {
    items: (items.data as Item[] | null) ?? [],
    wears: (wears.data as WearLog[] | null) ?? [],
    outfits: (outfits.data as Outfit[] | null) ?? [],
    body: (body.data as BodyProfile | null) ?? null,
  }
}

export async function upsertItem(item: Item): Promise<void> {
  if (!isCloudEnabled || !supabase) return
  await supabase.from('items').upsert(item)
}

export async function deleteRemoteItem(id: string): Promise<void> {
  if (!supabase) return
  await supabase.from('items').delete().eq('id', id)
}

export async function insertWear(log: WearLog): Promise<void> {
  if (!supabase) return
  await supabase.from('wear_logs').insert(log)
}

export async function upsertOutfit(outfit: Outfit): Promise<void> {
  if (!supabase) return
  await supabase.from('outfits').upsert(outfit)
}

export async function upsertBody(profile: BodyProfile): Promise<void> {
  if (!supabase) return
  await supabase.from('body_profiles').upsert(profile)
}

export async function deleteAccountRemote(): Promise<void> {
  if (!supabase) return
  await supabase.functions.invoke('delete-account', { body: {} })
  await supabase.auth.signOut()
}
