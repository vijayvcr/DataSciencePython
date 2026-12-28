import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DEMO_USER, SEED_BODY, SEED_ITEMS, SEED_OUTFITS, SEED_WEAR_LOGS } from '../data/seed'
import { cloudSession, cloudSignOut, deleteAccountRemote, insertWear, pullWardrobe, upsertBody, upsertItem, upsertOutfit } from '../lib/cloud'
import { clearState, loadState, saveState } from '../lib/db'
import { todayISO, uid } from '../lib/ids'
import { estimatedCost, withinRateLimit } from '../lib/rateLimit'
import { isCloudEnabled } from '../lib/supabase'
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
  WardrobeState,
  WearLog,
} from '../types'
import { emptyState } from './defaults'

interface StoreValue {
  ready: boolean
  state: WardrobeState
  setUser: (user: SessionUser | null) => void
  loadDemo: () => void
  updateSettings: (patch: Partial<AppSettings>) => void
  upsertLocalItem: (item: Item) => void
  removeItem: (id: string) => void
  logWear: (itemIds: string[], date?: string) => void
  logIron: (itemId: string, date?: string) => void
  saveOutfit: (outfit: Outfit) => void
  setSuggestions: (suggestions: OutfitSuggestion[], cacheKey?: string) => void
  addFeedback: (suggestionId: string, action: FeedbackAction, reason?: string) => void
  setBodyProfile: (profile: BodyProfile | null) => void
  deleteBodyData: () => void
  saveTryOn: (result: TryOnResult) => void
  updateTryOn: (id: string, patch: Partial<TryOnResult>) => void
  recordUsage: (kind: 'iron' | 'tag' | 'outfit' | 'tryon', provider: string) => boolean
  resetAll: () => Promise<void>
  deleteAccount: () => Promise<void>
}

const StoreContext = createContext<StoreValue | null>(null)

function applyTheme(theme: AppSettings['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<WardrobeState>(emptyState)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const saved = await loadState().catch(() => null)
      const session = isCloudEnabled ? await cloudSession().catch(() => null) : null
      if (cancelled) return
      if (saved) {
        const next = session
          ? { ...saved, user: { id: session.id, email: session.email, name: session.email, mode: 'cloud' as const } }
          : saved
        setState(next)
        applyTheme(next.settings.theme)
      } else if (session) {
        const remote = await pullWardrobe(session.id).catch(() => null)
        const next = emptyState()
        next.user = { id: session.id, email: session.email, name: session.email, mode: 'cloud' }
        if (remote) {
          next.items = remote.items
          next.wearLogs = remote.wears
          next.outfits = remote.outfits
          next.bodyProfile = remote.body
        }
        setState(next)
      }
      setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    applyTheme(state.settings.theme)
    void saveState(state)
  }, [ready, state])

  const value = useMemo<StoreValue>(() => ({
    ready,
    state,
    setUser: (user) => setState((current) => ({ ...current, user })),
    loadDemo: () => {
      setState((current) => ({
        ...emptyState(),
        user: DEMO_USER,
        items: SEED_ITEMS,
        wearLogs: SEED_WEAR_LOGS,
        outfits: SEED_OUTFITS,
        bodyProfile: SEED_BODY,
        settings: { ...current.settings, onboarding_done: true },
      }))
    },
    updateSettings: (patch) => setState((current) => ({ ...current, settings: { ...current.settings, ...patch } })),
    upsertLocalItem: (item) => {
      setState((current) => {
        const exists = current.items.some((entry) => entry.id === item.id)
        return { ...current, items: exists ? current.items.map((entry) => (entry.id === item.id ? item : entry)) : [item, ...current.items] }
      })
      if (state.user?.mode === 'cloud') void upsertItem(item)
    },
    removeItem: (id) => setState((current) => ({ ...current, items: current.items.filter((item) => item.id !== id) })),
    logWear: (itemIds, date = todayISO()) => {
      const logs: WearLog[] = itemIds.map((itemId) => ({ id: uid('wear'), item_id: itemId, date }))
      setState((current) => ({
        ...current,
        wearLogs: [...current.wearLogs, ...logs],
        items: current.items.map((item) => (itemIds.includes(item.id) ? { ...item, status: 'worn' } : item)),
      }))
      if (state.user?.mode === 'cloud') logs.forEach((log) => void insertWear(log))
    },
    logIron: (itemId, date = todayISO()) => {
      const log: IronLog = { id: uid('iron'), item_id: itemId, date }
      setState((current) => ({
        ...current,
        ironLogs: [...current.ironLogs, log],
        items: current.items.map((item) => (item.id === itemId ? { ...item, status: 'clean' } : item)),
      }))
    },
    saveOutfit: (outfit) => {
      setState((current) => ({ ...current, outfits: [outfit, ...current.outfits.filter((entry) => entry.id !== outfit.id)] }))
      if (state.user?.mode === 'cloud') void upsertOutfit(outfit)
    },
    setSuggestions: (suggestions, cacheKey) => {
      setState((current) => ({
        ...current,
        suggestions,
        suggestionCache: cacheKey ? { ...current.suggestionCache, [cacheKey]: suggestions } : current.suggestionCache,
      }))
    },
    addFeedback: (suggestionId, action, reason = '') => {
      setState((current) => ({
        ...current,
        feedback: [...current.feedback, { id: uid('fb'), suggestion_id: suggestionId, action, reason, created_at: new Date().toISOString() }],
      }))
    },
    setBodyProfile: (profile) => {
      setState((current) => ({ ...current, bodyProfile: profile }))
      if (profile && state.user?.mode === 'cloud') void upsertBody(profile)
    },
    deleteBodyData: () => setState((current) => ({ ...current, bodyProfile: null, tryOnResults: [] })),
    saveTryOn: (result) => setState((current) => ({ ...current, tryOnResults: [result, ...current.tryOnResults] })),
    updateTryOn: (id, patch) => setState((current) => ({
      ...current,
      tryOnResults: current.tryOnResults.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    })),
    recordUsage: (kind, provider) => {
      if (!withinRateLimit(state.usage, kind)) return false
      setState((current) => ({
        ...current,
        usage: [...current.usage, { id: uid('use'), kind, provider, estimated_cost_usd: estimatedCost(kind, provider), created_at: new Date().toISOString() }],
      }))
      return true
    },
    resetAll: async () => {
      await clearState()
      setState(emptyState())
    },
    deleteAccount: async () => {
      if (state.user?.mode === 'cloud') await deleteAccountRemote().catch(() => undefined)
      await cloudSignOut().catch(() => undefined)
      await clearState()
      setState(emptyState())
    },
  }), [ready, state])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('Store missing')
  return value
}
