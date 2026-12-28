import { useState } from 'react'
import { compressImage, readFileList } from '../lib/image'
import { uid } from '../lib/ids'
import { processItem, runPool } from '../lib/pipeline'
import { useStore } from '../state/Store'
import type { Item } from '../types'

export function AddPage({ onQueued }: { onQueued: (id: string) => void }) {
  const { state, upsertLocalItem, recordUsage, patchItem, flush, aiProvider } = useStore()
  const [batch, setBatch] = useState<string[]>([])
  const batchItems = state.items.filter((item) => batch.includes(item.id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleFiles(files: FileList | null) {
    if (!files?.length || !state.user) return
    setBusy(true)
    setError(files.length > 20 ? 'Only the first 20 photos were added.' : '')
    const drafts: Item[] = []
    try {
      for (const file of readFileList(files, 20)) {
        let original: string
        try {
          original = await compressImage(file)
        } catch {
          setError(`${file.name} could not be read. Try a JPEG or PNG.`)
          continue
        }
        const draft: Item = {
          id: uid('item'),
          user_id: state.user.id,
          name: file.name.replace(/\.[^.]+$/, ''),
          category: 'top',
          colors: [],
          color_hex: [],
          pattern_type: 'solid',
          season: ['spring', 'fall'],
          brand: '',
          size: '',
          material: '',
          fabric: '',
          price: null,
          purchase_date: null,
          status: 'clean',
          favorite: false,
          notes: '',
          formality: 2,
          warmth: 2,
          fit_type: 'regular',
          stretch: 'low',
          length_cm: null,
          occasion: ['casual'],
          care_instructions: '',
          iron_temp: 'medium',
          original_image_url: original,
          processed_image_url: null,
          processing_status: 'queued',
          processing_error: null,
          keep_original: false,
          created_at: new Date().toISOString(),
        }
        upsertLocalItem(draft)
        drafts.push(draft)
      }
    } finally {
      setBusy(false)
    }
    if (!drafts.length) return
    setBatch(drafts.map((draft) => draft.id))
    if (drafts.length === 1) onQueued(drafts[0].id)
    const host = { useCloud: aiProvider !== 'mock', flush, patchItem, recordUsage }
    void runPool(drafts, 2, (draft) => processItem(host, draft, { retag: true }))
  }

  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Add clothes</h1>
      <div className="card relative overflow-hidden p-6">
        <div className="pointer-events-none absolute inset-4 rounded-[1.5rem] border-2 border-dashed border-[var(--accent)]" />
        <p className="relative text-center text-lg">Lay the garment flat on a plain surface in good light.</p>
        <p className="relative mt-2 text-center text-sm muted">Camera or gallery, up to 20 photos. Images are compressed to 2048px before processing.</p>
      </div>
      <label className="btn btn-primary w-full">
        Take photo
        <input className="sr-only" type="file" accept="image/*" capture="environment" onChange={(event) => { void handleFiles(event.target.files); event.target.value = '' }} />
      </label>
      <label className="btn w-full">
        Choose from gallery
        <input className="sr-only" type="file" accept="image/*" multiple onChange={(event) => { void handleFiles(event.target.files); event.target.value = '' }} />
      </label>
      {busy ? <p>Preparing photos…</p> : null}
      {error ? <p className="text-[var(--warn)]">{error}</p> : null}
      {batchItems.map((item) => (
        <button key={item.id} className="card flex w-full items-center gap-3 p-3 text-left" onClick={() => onQueued(item.id)}>
          <img src={item.processed_image_url ?? item.original_image_url} alt="" className="h-14 w-14 rounded-xl object-cover" />
          <span className="flex-1 truncate">{item.name}</span>
          <span className="chip">{item.processing_status}</span>
        </button>
      ))}
      <p className="text-sm muted">AI-ironed image is a visual preview; the actual garment is unchanged.</p>
    </div>
  )
}
