import { useMemo, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { displayImage } from '../lib/catalog'
import { garmentSvg } from '../lib/garments'
import { fitHint } from '../lib/fit'
import { compressImage, photoQuality } from '../lib/image'
import { mannequinSvg } from '../lib/garments'
import { uid } from '../lib/ids'
import { mockTryOn, tryOnCacheKey, TRYON_PROMPT } from '../lib/providers'
import { useStore } from '../state/Store'
import type { BodyProfile, TryOnMode } from '../types'

export function TryOnPage({ itemIds, outfitId }: { itemIds: string[]; outfitId?: string }) {
  const store = useStore()
  const { state } = store
  const [consent, setConsent] = useState(Boolean(state.bodyProfile?.consent_at))
  const [flash, setFlash] = useState('')
  const [adult, setAdult] = useState(Boolean(state.bodyProfile?.adult_confirmed))
  const [photoOk, setPhotoOk] = useState(Boolean(state.bodyProfile?.photos_consented))
  const [mode, setMode] = useState<TryOnMode>('quick')
  const [ids, setIds] = useState(itemIds)
  const [zoom, setZoom] = useState(1)
  const [showBefore, setShowBefore] = useState(false)
  const [progress, setProgress] = useState<string[]>([])
  const [activeId, setActiveId] = useState<string | null>(state.tryOnResults[0]?.id ?? null)
  const [note, setNote] = useState('')
  const items = ids.map((id) => state.items.find((item) => item.id === id)).filter(Boolean) as typeof state.items
  const profile = state.bodyProfile
  const result = state.tryOnResults.find((entry) => entry.id === activeId) ?? state.tryOnResults.find((entry) => entry.item_ids.join() === ids.join())
  const base = profile?.photo_urls[0] ?? mannequinSvg()
  const hint = useMemo(() => fitHint(profile, items), [profile, items])

  function tryOnImage(item: (typeof items)[number]): string {
    const current = displayImage(item)
    if (current.startsWith('data:image/svg')) {
      return garmentSvg({
        category: item.category,
        color: item.color_hex[0] ?? '#888888',
        accent: item.color_hex[1] ?? '#ffffff',
        pattern: item.pattern_type,
        transparent: true,
      })
    }
    return current
  }

  async function saveSetup(next: Partial<BodyProfile>) {
    if (!state.user) return
    const current: BodyProfile = profile ?? {
      id: uid('body'),
      user_id: state.user.id,
      photo_urls: [mannequinSvg()],
      height_cm: 170,
      build: 'average',
      fit_pref: 'regular',
      avatar_type: 'mannequin',
      consent_at: null,
      adult_confirmed: false,
      photos_consented: false,
    }
    store.setBodyProfile({ ...current, ...next })
  }

  async function addPhoto(file: File | undefined) {
    if (!file || !profile) return
    if (!adult || !photoOk) {
      setNote('Confirm you are an adult and that everyone in the photo consented.')
      return
    }
    const compressed = await compressImage(file, 1600)
    const quality = await photoQuality(compressed)
    if (!quality.ok) setNote(quality.notes.join(' '))
    const photos = [...profile.photo_urls.filter((url) => url !== mannequinSvg()), compressed].slice(0, 3)
    await saveSetup({ photo_urls: photos, avatar_type: 'photo' })
  }

  async function run(nextMode: TryOnMode) {
    if (!state.user || !ids.length) return
    if (!store.recordUsage('tryon', 'mock')) {
      setNote('Hourly try-on limit reached.')
      return
    }
    const photoId = profile?.id ?? 'mannequin'
    const cacheKey = tryOnCacheKey(photoId, ids)
    const cached = state.tryOnResults.find((entry) => entry.cache_key === cacheKey && entry.status === 'done' && entry.mode === nextMode)
    if (cached) {
      setActiveId(cached.id)
      return
    }
    const id = uid('try')
    store.saveTryOn({
      id,
      user_id: state.user.id,
      outfit_id: outfitId ?? null,
      item_ids: ids,
      body_profile_id: profile?.id ?? null,
      mode: nextMode,
      result_url: null,
      status: 'processing',
      provider: 'mock',
      cache_key: cacheKey,
      layer_progress: [],
      error: null,
      created_at: new Date().toISOString(),
    })
    setActiveId(id)
    setProgress([])
    const controller = new AbortController()
    try {
      const usePhoto = nextMode === 'photo' && profile?.avatar_type === 'photo'
      const image = await mockTryOn.render({
        mode: usePhoto ? 'photo' : 'quick',
        baseImage: usePhoto ? base : mannequinSvg(),
        garments: items.map((item) => ({ id: item.id, category: item.category, image: tryOnImage(item) })),
        prompt: TRYON_PROMPT,
        signal: controller.signal,
        onLayer: (label) => setProgress((current) => [...current, label]),
      })
      store.updateTryOn(id, { status: 'done', result_url: image, layer_progress: items.map((item) => item.category) })
    } catch (err) {
      const fallback = await mockTryOn.render({
        mode: 'quick',
        baseImage: mannequinSvg(),
        garments: items.map((item) => ({ id: item.id, category: item.category, image: tryOnImage(item) })),
        prompt: TRYON_PROMPT,
      })
      store.updateTryOn(id, { status: 'done', result_url: fallback, mode: 'quick', error: err instanceof Error ? err.message : 'Fell back to quick mode' })
    }
  }

  if (!consent) {
    return (
      <div className="space-y-4">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">Try-on consent</h1>
        <p>Virtual try-on uses a mannequin by default. Body photos stay private, are never used for model training, and can be deleted at any time.</p>
        <label className="flex gap-2"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} /> I am 18 or older. Photos of minors are not allowed.</label>
        <label className="flex gap-2"><input type="checkbox" checked={photoOk} onChange={(event) => setPhotoOk(event.target.checked)} /> Any photo I add is of me, or of someone who consented.</label>
        <button className="btn btn-primary" disabled={!adult} onClick={() => { setConsent(true); void saveSetup({ consent_at: new Date().toISOString(), adult_confirmed: adult, photos_consented: photoOk, avatar_type: 'mannequin', photo_urls: [mannequinSvg()] }) }}>Continue with mannequin</button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Try-on</h1>
      <p className="text-sm muted">AI preview. Fit, drape and color may differ from the real garment.</p>
      <div className="card space-y-3 p-4">
        <p className="font-medium">Reference</p>
        <div className="rounded-3xl border border-dashed border-[var(--accent)] p-3 text-center text-sm">Stand facing the camera, full body in frame, arms slightly away from the torso, plain background.</div>
        <label className="btn w-full">Add full-body photo
          <input className="sr-only" type="file" accept="image/*" capture="user" onChange={(event) => void addPhoto(event.target.files?.[0])} />
        </label>
        <label className="text-sm">Height cm<input className="field mt-1" type="number" value={profile?.height_cm ?? ''} onChange={(event) => void saveSetup({ height_cm: Number(event.target.value) || null })} /></label>
        <label className="text-sm">Build<input className="field mt-1" value={profile?.build ?? ''} onChange={(event) => void saveSetup({ build: event.target.value })} /></label>
        <label className="text-sm">Fit preference<input className="field mt-1" value={profile?.fit_pref ?? ''} onChange={(event) => void saveSetup({ fit_pref: event.target.value })} /></label>
      </div>

      {!ids.length ? (
        <div className="space-y-3">
          <EmptyState title="Pick a look" body="Choose a saved outfit, or open Try on from an item page or planner day." />
          {state.outfits.map((outfit) => (
            <button key={outfit.id} className="btn w-full" onClick={() => setIds(outfit.item_ids)}>{outfit.name}</button>
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {items.map((item) => (
              <button key={item.id} className="chip" onClick={() => {
                const replacement = state.items.find((entry) => entry.category === item.category && entry.id !== item.id)
                if (replacement) setIds(ids.map((id) => (id === item.id ? replacement.id : id)))
              }}>{item.name} · swap</button>
            ))}
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={() => { setMode('quick'); void run('quick') }}>Quick mode</button>
            <button className="btn" onClick={() => { setMode('photo'); void run('photo') }}>Photo mode</button>
          </div>
          {progress.length ? <p className="text-sm muted">Layers: {progress.join(' → ')}</p> : null}
          {result?.result_url ? (
            <div className="overflow-hidden rounded-3xl border border-[var(--line)]">
              <img
                src={showBefore ? base : result.result_url}
                alt={showBefore ? 'Reference' : 'Try-on preview'}
                className="w-full origin-top object-cover"
                style={{ transform: `scale(${zoom})` }}
              />
            </div>
          ) : null}
          <label className="block text-sm">Zoom<input className="w-full" type="range" min={1} max={2} step={0.05} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn" onClick={() => setShowBefore((value) => !value)}>{showBefore ? 'Show preview' : 'Before / after'}</button>
            <button className="btn" onClick={() => {
              if (!state.user || !result) return
              store.saveOutfit({ id: uid('look'), user_id: state.user.id, name: 'Saved look', occasion: 'casual', item_ids: ids, planned_date: null, created_at: new Date().toISOString() })
              setFlash('Look saved.')
            }}>Save look</button>
            <button className="btn" onClick={() => store.logWear(ids)}>Wear today</button>
            <button className="btn" onClick={() => void navigator.share?.({ title: 'PressedCloset look', text: 'AI try-on preview' }).catch(() => undefined)}>Share</button>
          </div>
          <p className="text-sm">{hint}</p>
          <button className="btn btn-danger" onClick={() => setNote('Thanks. This preview was flagged for review and will not be used for training.')}>Report bad result</button>
          <p className="text-sm muted">Mode: {result?.mode ?? mode}. Cache key uses photo and item ids.</p>
        </>
      )}
      {note ? <p className="text-sm">{note}</p> : null}
      {flash ? <p className="text-sm">{flash}</p> : null}
      <button className="btn btn-danger" onClick={() => { store.deleteBodyData(); setFlash('Body photos and try-on results deleted.') }}>Delete all body data</button>
    </div>
  )
}
