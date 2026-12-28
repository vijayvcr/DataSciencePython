import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEMO_USER, SEED_BODY, SEED_ITEMS, SEED_OUTFITS, SEED_WEAR_LOGS } from '../data/seed'
import * as cloud from '../lib/cloud'
import { clearState, loadState, saveState } from '../lib/db'
import { todayISO, uid } from '../lib/ids'
import { withinRateLimit } from '../lib/rateLimit'
import { callAi, supabase } from '../lib/supabase'
import type {
  AppSettings,
  BodyProfile,
  FeedbackAction,
  IronLog,
  Item,
  Outfit,
  OutfitSuggestion,
  SessionUser,
  TryOnResult,
  UsageEvent,
  WardrobeState,
  WearLog,
} from '../types'
import { emptyState } from './defaults'

interface StoreValue {
  ready: boolean
  state: WardrobeState
  aiProvider: string
  syncError: string
  latest: () => WardrobeState
  flush: () => Promise<void>
  setUser: (user: SessionUser | null) => void
  signOut: () => Promise<void>
  loadDemo: () => void
  updateSettings: (patch: Partial<AppSettings>) => void
  upsertLocalItem: (item: Item) => void
  patchItem: (id: string, patch: Partial<Item>) => void
  removeItem: (id: string) => void
  logWear: (itemIds: string[], date?: string) => void
  logIron: (itemId: string, date?: string) => void
  saveOutfit: (outfit: Outfit) => void
  setSuggestions: (suggestions: OutfitSuggestion[], cacheKey?: string) => void
  updateSuggestion: (suggestion: OutfitSuggestion) => void
  addFeedback: (suggestionId: string, action: FeedbackAction, reason?: string) => void
  setBodyProfile: (profile: BodyProfile | null) => void
  deleteBodyData: () => Promise<void>
  saveTryOn: (result: TryOnResult) => void
  updateTryOn: (id: string, patch: Partial<TryOnResult>) => void
  reportTryOn: (id: string) => void
  recordUsage: (kind: UsageEvent['kind'], provider: string, cost?: number) => boolean
  refreshUsage: () => Promise<void>
  deleteAccount: () => Promise<void>
}

const StoreContext = createContext<StoreValue | null>(null)

function applyTheme(theme: AppSettings['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

const message = (error: unknown) => (error instanceof Error ? error.message : (error as { message?: string })?.message ?? 'Sync failed')

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<WardrobeState>(emptyState)
  const [aiProvider, setAiProvider] = useState('mock')
  const [syncError, setSyncError] = useState('')
  const current = useRef(state)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const failed = useRef<unknown>(null)
  const pendingItems = useRef(new Set<string>())

  const commit = (change: (prev: WardrobeState) => WardrobeState) => {
    current.current = change(current.current)
    setState(current.current)
  }

  const actions = useMemo(() => {
    const isCloud = () => current.current.user?.mode === 'cloud'

    function persist(task: () => Promise<void>) {
      if (!isCloud()) return
      queue.current = queue.current.then(task).then(
        () => setSyncError(''),
        (error) => {
          failed.current = error
          setSyncError(`Could not save to the cloud: ${message(error)}`)
        },
      )
    }

    function persistItem(id: string) {
      if (!isCloud() || pendingItems.current.has(id)) return
      pendingItems.current.add(id)
      persist(async () => {
        pendingItems.current.delete(id)
        const item = current.current.items.find((entry) => entry.id === id)
        if (item) await cloud.upsertItem(item)
      })
    }

    function clearSession() {
      const settings = current.current.settings
      setAiProvider('mock')
      setSyncError('')
      commit(() => ({ ...emptyState(), settings }))
    }

    let loading: string | null = null
    async function loadCloud(id: string, email: string) {
      if (loading === id || (current.current.user?.mode === 'cloud' && current.current.user.id === id)) return
      loading = id
      const settings = current.current.settings
      const base: WardrobeState = { ...emptyState(), settings, user: { id, email, name: email, mode: 'cloud' } }
      try {
        const data = await cloud.pullWardrobe(id)
        commit(() => ({ ...base, ...data, history: data.suggestions, suggestions: [] }))
      } catch (error) {
        commit(() => base)
        setSyncError(`Could not load your cloud wardrobe: ${message(error)}`)
      }
      try {
        const status = await callAi<{ provider: string }>('status')
        setAiProvider(status.provider)
      } catch (error) {
        setAiProvider('mock')
        setSyncError(`AI is using demo mode: ${message(error)}`)
      }
      loading = null
    }

    return { persist, persistItem, clearSession, loadCloud }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const saved = await loadState().catch(() => null)
      if (cancelled) return
      if (saved) {
        const next = saved.user?.mode === 'cloud' ? { ...emptyState(), settings: saved.settings } : saved
        commit(() => ({ ...emptyState(), ...next }))
        applyTheme(next.settings.theme)
      }
      if (supabase) {
        const { data } = await supabase.auth.getSession()
        const user = data.session?.user
        if (user) await actions.loadCloud(user.id, user.email ?? '')
      }
      if (!cancelled) setReady(true)
    })()
    const subscription = supabase?.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session?.user) {
        // Run outside the auth callback to avoid blocking the client.
        setTimeout(() => void actions.loadCloud(session.user.id, session.user.email ?? ''), 0)
      }
      if (event === 'SIGNED_OUT' && current.current.user?.mode === 'cloud') actions.clearSession()
    })
    return () => {
      cancelled = true
      subscription?.data.subscription.unsubscribe()
    }
  }, [actions])

  useEffect(() => {
    if (!ready) return
    applyTheme(state.settings.theme)
    // Cloud data lives in Supabase. Only device settings are kept locally.
    const toSave = state.user?.mode === 'cloud' ? { ...emptyState(), settings: state.settings } : state
    void saveState(toSave).catch(() => undefined)
  }, [ready, state])

  const value: StoreValue = {
    ready,
    state,
    aiProvider,
    syncError,
    latest: () => current.current,
    flush: async () => {
      await queue.current
      const error = failed.current
      failed.current = null
      if (error) throw new Error(message(error))
    },
    setUser: (user) => commit((prev) => ({ ...prev, user })),
    signOut: async () => {
      if (current.current.user?.mode === 'cloud') {
        await queue.current
        await cloud.cloudSignOut().catch(() => undefined)
        actions.clearSession()
      } else {
        commit((prev) => ({ ...prev, user: null }))
      }
    },
    loadDemo: () => {
      setAiProvider('mock')
      commit((prev) => ({
        ...emptyState(),
        user: DEMO_USER,
        items: SEED_ITEMS,
        wearLogs: SEED_WEAR_LOGS,
        outfits: SEED_OUTFITS,
        bodyProfile: SEED_BODY,
        settings: { ...prev.settings, onboarding_done: true },
      }))
    },
    updateSettings: (patch) => commit((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } })),
    upsertLocalItem: (item) => {
      commit((prev) => {
        const exists = prev.items.some((entry) => entry.id === item.id)
        return { ...prev, items: exists ? prev.items.map((entry) => (entry.id === item.id ? item : entry)) : [item, ...prev.items] }
      })
      actions.persistItem(item.id)
    },
    patchItem: (id, patch) => {
      commit((prev) => ({ ...prev, items: prev.items.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)) }))
      actions.persistItem(id)
    },
    removeItem: (id) => {
      const item = current.current.items.find((entry) => entry.id === id)
      if (!item) return
      actions.persist(() => cloud.deleteRemoteItem(item))
      commit((prev) => ({ ...prev, items: prev.items.filter((entry) => entry.id !== id) }))
    },
    logWear: (itemIds, date = todayISO()) => {
      const userId = current.current.user?.id
      if (!userId) return
      const logs: WearLog[] = itemIds.map((itemId) => ({ id: uid('wear'), user_id: userId, item_id: itemId, date }))
      commit((prev) => ({
        ...prev,
        wearLogs: [...prev.wearLogs, ...logs],
        items: prev.items.map((item) => (itemIds.includes(item.id) ? { ...item, status: 'worn' } : item)),
      }))
      actions.persist(() => cloud.insertRows('wear_logs', logs))
      itemIds.forEach(actions.persistItem)
    },
    logIron: (itemId, date = todayISO()) => {
      const userId = current.current.user?.id
      if (!userId) return
      const log: IronLog = { id: uid('iron'), user_id: userId, item_id: itemId, date }
      commit((prev) => ({
        ...prev,
        ironLogs: [...prev.ironLogs, log],
        items: prev.items.map((item) => (item.id === itemId ? { ...item, status: 'clean' } : item)),
      }))
      actions.persist(() => cloud.insertRows('iron_logs', [log]))
      actions.persistItem(itemId)
    },
    saveOutfit: (outfit) => {
      commit((prev) => ({ ...prev, outfits: [outfit, ...prev.outfits.filter((entry) => entry.id !== outfit.id)] }))
      actions.persist(() => cloud.upsertOutfit(outfit))
    },
    setSuggestions: (suggestions, cacheKey) => {
      const known = new Set(allSuggestions(current.current).map((entry) => entry.id))
      commit((prev) => {
        const cache = { ...prev.suggestionCache }
        if (cacheKey) {
          cache[cacheKey] = suggestions
          const keys = Object.keys(cache)
          for (const key of keys.slice(0, Math.max(0, keys.length - 20))) delete cache[key]
        }
        return { ...prev, suggestions, suggestionCache: cache, history: [...suggestions.filter((entry) => !known.has(entry.id)), ...(prev.history ?? [])].slice(0, 200) }
      })
      const fresh = suggestions.filter((entry) => !known.has(entry.id))
      actions.persist(() => cloud.insertRows('outfit_suggestions', fresh))
    },
    updateSuggestion: (suggestion) => commit((prev) => ({ ...prev, suggestions: prev.suggestions.map((entry) => (entry.id === suggestion.id ? suggestion : entry)) })),
    addFeedback: (suggestionId, action, reason = '') => {
      const userId = current.current.user?.id
      if (!userId) return
      const entry = { id: uid('fb'), user_id: userId, suggestion_id: suggestionId, action, reason, created_at: new Date().toISOString() }
      commit((prev) => ({ ...prev, feedback: [...prev.feedback, entry] }))
      actions.persist(() => cloud.insertRows('outfit_feedback', [entry]))
    },
    setBodyProfile: (profile) => {
      commit((prev) => ({ ...prev, bodyProfile: profile }))
      if (profile) actions.persist(() => cloud.upsertBody(profile))
    },
    deleteBodyData: async () => {
      if (current.current.user?.mode === 'cloud') {
        await queue.current
        await callAi('delete_body_data')
      }
      commit((prev) => ({ ...prev, bodyProfile: null, tryOnResults: [] }))
    },
    saveTryOn: (result) => commit((prev) => ({ ...prev, tryOnResults: [result, ...prev.tryOnResults.filter((entry) => entry.id !== result.id)] })),
    updateTryOn: (id, patch) => {
      commit((prev) => ({ ...prev, tryOnResults: prev.tryOnResults.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)) }))
      const entry = current.current.tryOnResults.find((item) => item.id === id)
      if (entry?.mode === 'quick' && entry.provider === 'mock' && patch.status === 'done') actions.persist(() => cloud.insertQuickTryOn(entry))
    },
    reportTryOn: (id) => {
      commit((prev) => ({ ...prev, tryOnResults: prev.tryOnResults.map((entry) => (entry.id === id ? { ...entry, reported: true } : entry)) }))
      actions.persist(() => cloud.reportTryOn(id))
    },
    recordUsage: (kind, provider, cost = 0) => {
      if (provider === 'mock' && !withinRateLimit(current.current.usage, kind)) return false
      commit((prev) => ({
        ...prev,
        usage: [{ id: uid('use'), kind, provider, estimated_cost_usd: cost, created_at: new Date().toISOString() }, ...prev.usage],
      }))
      return true
    },
    refreshUsage: async () => {
      const user = current.current.user
      if (user?.mode !== 'cloud' || !supabase) return
      const { data } = await supabase.from('usage_events').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(500)
      if (data) commit((prev) => ({ ...prev, usage: data as UsageEvent[] }))
    },
    deleteAccount: async () => {
      if (current.current.user?.mode === 'cloud') {
        await queue.current
        await callAi('delete_account')
        await cloud.cloudSignOut().catch(() => undefined)
      }
      setAiProvider('mock')
      await clearState()
      commit(() => emptyState())
    },
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

function allSuggestions(state: WardrobeState): OutfitSuggestion[] {
  return [...state.suggestions, ...(state.history ?? [])]
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('Store missing')
  return value
}
