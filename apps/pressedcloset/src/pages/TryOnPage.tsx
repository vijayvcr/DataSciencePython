import { useEffect, useRef, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { displayImage } from '../lib/catalog'
import { signRef, toRef, uploadBodyPhoto } from '../lib/cloud'
import { fitHint } from '../lib/fit'
import { garmentSvg, mannequinSvg } from '../lib/garments'
import { uid } from '../lib/ids'
import { compressImage, photoQuality } from '../lib/image'
import { mockTryOn, tryOnCacheKey, TRYON_PROMPT } from '../lib/providers'
import { callAi } from '../lib/supabase'
import { useStore } from '../state/Store'
import type { BodyProfile, Item, TryOnMode, TryOnResult } from '../types'

const MANNEQUIN = mannequinSvg()
const sameIds = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join()

function tryOnImage(item: Item): string {
  const current = displayImage(item)
  if (!current.startsWith('data:image/svg')) return current
  return garmentSvg({
    category: item.category,
    color: item.color_hex[0] ?? '#888888',
    accent: item.color_hex[1] ?? '#ffffff',
    pattern: item.pattern_type,
    transparent: true,
  })
}

export function TryOnPage({ itemIds, outfitId }: { itemIds: string[]; outfitId?: string }) {
  const store = useStore()
  const { state } = store
  const profile = state.bodyProfile
  const cloudUser = state.user?.mode === 'cloud'
  const live = store.aiProvider !== 'mock'
  const [adult, setAdult] = useState(Boolean(profile?.adult_confirmed))
  const [photoOk, setPhotoOk] = useState(Boolean(profile?.photos_consented))
  const [ids, setIds] = useState(itemIds)
  const [zoom, setZoom] = useState(1)
  const [showBefore, setShowBefore] = useState(false)
  const [job, setJob] = useState<{ mode: TryOnMode; total: number; done: string[] } | null>(null)
  const [failedMode, setFailedMode] = useState<TryOnMode | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [uploading, setUploading] = useState(false)
  const [photoIndex, setPhotoIndex] = useState(0)
  const controller = useRef<{ abort: () => void } | null>(null)

  useEffect(() => () => controller.current?.abort(), [])

  const items = ids.map((id) => state.items.find((item) => item.id === id)).filter((item): item is Item => Boolean(item))
  const photos = (profile?.photo_urls ?? []).filter((url) => !url.startsWith('data:image/svg'))
  const photo = profile?.avatar_type === 'photo' ? photos[photoIndex] ?? photos[0] : undefined
  const active = state.tryOnResults.find((entry) => entry.id === activeId)
  const result = active && sameIds(active.item_ids, ids)
    ? active
    : state.tryOnResults.find((entry) => entry.status === 'done' && sameIds(entry.item_ids, ids))
  const before = result?.mode === 'photo' && photo ? photo : MANNEQUIN

  function saveSetup(next: Partial<BodyProfile>) {
    if (!state.user) return
    const base: BodyProfile = store.latest().bodyProfile ?? {
      id: uid('body'),
      user_id: state.user.id,
      photo_urls: [],
      height_cm: 170,
      build: 'average',
      fit_pref: 'regular',
      avatar_type: 'mannequin',
      consent_at: null,
      adult_confirmed: false,
      photos_consented: false,
    }
    store.setBodyProfile({ ...base, ...next })
  }

  async function addPhoto(file: File | undefined) {
    if (!file || !profile || !state.user) return
    if (!profile.adult_confirmed || !profile.photos_consented) {
      setNote('Confirm you are an adult and that everyone in the photo consented.')
      return
    }
    if (cloudUser && !live) {
      setNote('Photo mode needs OpenAI for the required safety check. Use the mannequin for now.')
      return
    }
    setUploading(true)
    setNote('')
    try {
      const compressed = await compressImage(file, 1536)
      const quality = await photoQuality(compressed)
      if (!quality.ok) {
        setNote(quality.notes.join(' '))
        return
      }
      if (live) {
        await store.flush()
        const approved = await uploadBodyPhoto(state.user.id, compressed)
        saveSetup({ photo_urls: approved, avatar_type: 'photo' })
        setPhotoIndex(approved.length - 1)
        void store.refreshUsage()
        setNote('Reference photo approved and stored privately.')
      } else {
        saveSetup({ photo_urls: [...photos, compressed].slice(-3), avatar_type: 'photo' })
        setNote('Demo mode keeps this photo only in this browser.')
      }
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not add that photo.')
    } finally {
      setUploading(false)
    }
  }

  async function renderLocal(mode: TryOnMode, base: string, signal?: AbortSignal) {
    if (!state.user) return
    const cacheKey = tryOnCacheKey(mode === 'photo' ? profile?.id ?? 'mannequin' : 'mannequin', ids)
    const cached = store.latest().tryOnResults.find((entry) => entry.cache_key === cacheKey && entry.status === 'done' && entry.mode === mode && !entry.reported)
    if (cached && mode === 'quick') {
      setActiveId(cached.id)
      return
    }
    const done: string[] = []
    const image = await mockTryOn.render({
      mode,
      baseImage: base,
      garments: items.map((item) => ({ id: item.id, category: item.category, image: tryOnImage(item) })),
      prompt: TRYON_PROMPT,
      signal,
      onLayer: (label) => { done.push(label); setJob({ mode, total: items.length, done: [...done] }) },
    })
    if (signal?.aborted) throw new Error('cancelled')
    const id = uid('try')
    store.saveTryOn({
      id, user_id: state.user.id, outfit_id: outfitId ?? null, item_ids: ids, body_profile_id: profile?.id ?? null,
      mode, result_url: null, status: 'processing', provider: 'mock', cache_key: cacheKey, layer_progress: [], error: null,
      created_at: new Date().toISOString(),
    })
    store.updateTryOn(id, { status: 'done', result_url: image, layer_progress: done })
    setActiveId(id)
  }

  async function renderLive(reference: string, signal: AbortSignal) {
    await store.flush()
    const started = await callAi<TryOnResult & { cached: boolean }>('tryon_start', { item_ids: ids, photo_ref: toRef(reference), outfit_id: outfitId })
    const cancel = () => { void callAi('tryon_cancel', { id: started.id }).catch(() => undefined) }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      let progress = started
      let step = 0
      while (progress.status === 'processing' && step < items.length + 1) {
        if (signal.aborted) { cancel(); throw new Error('cancelled') }
        setJob({ mode: 'photo', total: items.length, done: progress.layer_progress })
        progress = { ...progress, ...(await callAi<Partial<TryOnResult>>('tryon_step', { id: started.id }, signal)) }
        step += 1
      }
      if (progress.status !== 'done' || !progress.result_url) throw new Error('Try-on did not finish.')
      const row: TryOnResult = { ...progress }
      delete (row as Partial<typeof progress>).cached
      store.saveTryOn({ ...row, result_url: await signRef(progress.result_url), created_at: row.created_at ?? new Date().toISOString() })
      setActiveId(row.id)
    } catch (error) {
      if (!signal.aborted) cancel()
      throw error
    } finally {
      signal.removeEventListener('abort', cancel)
      void store.refreshUsage()
    }
  }

  async function run(mode: TryOnMode) {
    if (!state.user || !ids.length || job) return
    setNote('')
    setFailedMode(null)
    setShowBefore(false)
    if (mode === 'photo' && !photo) {
      setNote('Add a full-body reference photo to use Photo mode.')
      return
    }
    const useLive = mode === 'photo' && live
    if (mode === 'photo' && cloudUser && !live) {
      setNote('Photo mode needs OpenAI to be connected.')
      return
    }
    if (!useLive && !store.recordUsage('tryon', 'mock')) {
      setNote('Hourly demo try-on limit reached.')
      return
    }
    const abort = new AbortController()
    controller.current = abort
    setJob({ mode, total: items.length, done: [] })
    try {
      if (useLive) await renderLive(photo!, abort.signal)
      else await renderLocal(mode, mode === 'photo' ? photo! : MANNEQUIN, abort.signal)
    } catch (error) {
      if (abort.signal.aborted) {
        setNote('Try-on cancelled.')
      } else {
        setFailedMode(mode)
        setNote(`${error instanceof Error ? error.message : 'Try-on failed.'}${mode === 'photo' ? ' Showing a Quick mode preview instead.' : ''}`)
        if (mode === 'photo') await renderLocal('quick', MANNEQUIN).catch(() => undefined)
      }
    } finally {
      controller.current = null
      setJob(null)
    }
  }

  async function deleteBody() {
    if (!confirm('Delete all body photos and try-on results?')) return
    try {
      await store.deleteBodyData()
      setActiveId(null)
      setAdult(false)
      setPhotoOk(false)
      setNote('Body photos and try-on results deleted.')
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not delete body data.')
    }
  }

  if (!profile?.consent_at) {
    return (
      <div className="space-y-4">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">Try-on consent</h1>
        <p>Virtual try-on uses a mannequin by default. Reference photos are optional and stored privately. You can delete them at any time, and PressedCloset never uses them to train models.</p>
        {live ? <p className="text-sm muted">When you use Photo mode, your photos and garment images are sent to OpenAI to check safety and render the preview.</p> : null}
        <label className="flex gap-2"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} /> I am 18 or older. Photos of minors are not allowed.</label>
        <label className="flex gap-2"><input type="checkbox" checked={photoOk} onChange={(event) => setPhotoOk(event.target.checked)} /> Any photo I add is of me, or of someone who consented.</label>
        <button className="btn btn-primary" disabled={!adult} onClick={() => {
          setNote('')
          saveSetup({ consent_at: new Date().toISOString(), adult_confirmed: adult, photos_consented: photoOk, avatar_type: 'mannequin', photo_urls: [] })
        }}>Continue with mannequin</button>
        {note ? <p className="text-sm" role="status">{note}</p> : null}
      </div>
    )
  }

  const looks = state.outfits.filter((outfit) => outfit.item_ids.length)

  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Try-on</h1>
      <p className="text-sm muted">AI preview. Fit, drape and color may differ from the real garment.</p>
      {note ? <p className="card sticky top-2 z-10 p-3 text-sm" role="status">{note}</p> : null}
      <details className="card p-4" open>
        <summary className="cursor-pointer font-medium">Reference {photo ? '· your photo' : '· mannequin'}</summary>
        <div className="mt-3 space-y-3">
          <div className="rounded-3xl border border-dashed border-[var(--accent)] p-3 text-center text-sm">Stand facing the camera, full body in frame, arms slightly away from the torso, plain background.</div>
          {profile.photos_consented ? (
            <label className="btn w-full">{uploading ? 'Checking photo…' : 'Add full-body photo (up to 3)'}
              <input className="sr-only" type="file" accept="image/*" disabled={uploading} onChange={(event) => { void addPhoto(event.target.files?.[0]); event.target.value = '' }} />
            </label>
          ) : (
            <button className="btn w-full" onClick={() => saveSetup({ photos_consented: true })}>I confirm my photos are of me or someone who consented</button>
          )}
          {photos.length ? (
            <div className="flex gap-2">
              {photos.map((url, index) => (
                <button key={toRef(url)} aria-label={`Use reference photo ${index + 1}`} aria-pressed={photo === url} className={`overflow-hidden rounded-xl border-2 ${photo === url ? 'border-[var(--accent)]' : 'border-transparent'}`} onClick={() => { setPhotoIndex(index); saveSetup({ avatar_type: 'photo' }) }}>
                  <img src={url} alt="" className="h-20 w-14 object-cover" />
                </button>
              ))}
            </div>
          ) : null}
          <label className="block text-sm">Height cm<input className="field mt-1" type="number" value={profile.height_cm ?? ''} onChange={(event) => saveSetup({ height_cm: Number(event.target.value) || null })} /></label>
          <label className="block text-sm">Build<input className="field mt-1" value={profile.build} onChange={(event) => saveSetup({ build: event.target.value })} /></label>
          <label className="block text-sm">Fit preference
            <select className="field mt-1" value={profile.fit_pref} onChange={(event) => saveSetup({ fit_pref: event.target.value })}>
              {['slim', 'regular', 'relaxed'].map((fit) => <option key={fit}>{fit}</option>)}
            </select>
          </label>
        </div>
      </details>

      {!items.length ? <EmptyState title="Pick a look" body="Choose a saved outfit below, or open Try on from an item page or planner day." /> : (
        <>
          <div className="grid gap-2">
            {items.map((item) => (
              <select key={item.id} aria-label={`Swap ${item.category}`} className="field" disabled={Boolean(job)} value={item.id} onChange={(event) => setIds(ids.map((id) => (id === item.id ? event.target.value : id)))}>
                {state.items.filter((entry) => entry.category === item.category && (entry.id === item.id || !ids.includes(entry.id))).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={Boolean(job)} onClick={() => void run('quick')}>Quick mode</button>
            <button className="btn" disabled={Boolean(job)} onClick={() => void run('photo')}>Photo mode</button>
            {failedMode && !job ? <button className="btn" onClick={() => void run(failedMode)}>Retry</button> : null}
          </div>
          {job ? (
            <div className="card space-y-2 p-4" role="status">
              <p className="text-sm">Layer {Math.min(job.done.length + 1, job.total)} of {job.total}{job.done.length ? ` · done: ${job.done.join(', ')}` : ''}</p>
              <progress className="w-full" max={job.total} value={job.done.length} />
              <button className="btn" onClick={() => controller.current?.abort()}>Cancel</button>
            </div>
          ) : null}
          {result?.result_url ? (
            <>
              <div className="overflow-hidden rounded-3xl border border-[var(--line)]">
                <img src={showBefore ? before : result.result_url} alt={showBefore ? 'Reference' : 'Try-on preview'} className="w-full origin-center" style={{ transform: `scale(${zoom})` }} />
              </div>
              <label className="block text-sm">Zoom<input className="w-full" type="range" min={1} max={2.5} step={0.05} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
              <div className="grid grid-cols-2 gap-2">
                <button className="btn" onClick={() => setShowBefore((value) => !value)}>{showBefore ? 'Show preview' : 'Before / after'}</button>
                <button className="btn" onClick={() => {
                  if (!state.user) return
                  store.saveOutfit({ id: uid('look'), user_id: state.user.id, name: `Saved look ${looks.length + 1}`, occasion: looks.find((look) => look.id === outfitId)?.occasion ?? 'casual', item_ids: ids, planned_date: null, created_at: new Date().toISOString() })
                  setNote('Look saved.')
                }}>Save look</button>
                <button className="btn" onClick={() => { store.logWear(ids); setNote('Logged for today.') }}>Wear today</button>
                <button className="btn" onClick={() => {
                  const text = `My PressedCloset look: ${items.map((item) => item.name).join(', ')}`
                  if (navigator.share) void navigator.share({ title: 'PressedCloset look', text }).catch(() => undefined)
                  else void navigator.clipboard?.writeText(text).then(() => setNote('Look details copied.'))
                }}>Share</button>
              </div>
              <p className="text-sm muted">Mode: {result.mode}{result.provider === 'mock' ? ' · demo preview' : ''}</p>
              <button className="btn btn-danger" onClick={() => { store.reportTryOn(result.id); setNote('Thanks. This preview was flagged and will not be reused from the cache.') }}>Report bad result</button>
            </>
          ) : null}
          <p className="text-sm"><strong>Fit hint:</strong> {fitHint(profile, items)}</p>
        </>
      )}

      {looks.length ? (
        <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Saved outfits">
          {looks.map((outfit) => (
            <button key={outfit.id} className="btn shrink-0" disabled={Boolean(job)} onClick={() => setIds(outfit.item_ids)}>{outfit.name}</button>
          ))}
        </div>
      ) : null}
      <button className="btn btn-danger" onClick={() => void deleteBody()}>Delete all body data</button>
    </div>
  )
}
