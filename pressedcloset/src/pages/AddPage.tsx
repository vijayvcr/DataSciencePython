import { useState } from 'react'
import { compressImage, readFileList } from '../lib/image'
import { uid } from '../lib/ids'
import { mockImageEdit, mockTagging } from '../lib/providers'
import { useStore } from '../state/Store'
import type { Item } from '../types'

export function AddPage({ onQueued }: { onQueued: (id: string) => void }) {
  const { state, upsertLocalItem, recordUsage } = useStore()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleFiles(files: FileList | null) {
    if (!files?.length || !state.user) return
    setBusy(true)
    setError('')
    try {
      const chosen = readFileList(files, 20)
      for (const file of chosen) {
        if (!recordUsage('iron', 'mock') || !recordUsage('tag', 'mock')) {
          setError('Hourly AI limit reached. Try again later.')
          break
        }
        const original = await compressImage(file)
        const id = uid('item')
        const draft: Item = {
          id,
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
        onQueued(id)
        void processItem(draft)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  async function processItem(draft: Item) {
    upsertLocalItem({ ...draft, processing_status: 'processing' })
    try {
      const processed = await mockImageEdit.iron(draft.original_image_url, 'iron')
      const tags = await mockTagging.tag(processed, draft.name)
      upsertLocalItem({
        ...draft,
        ...tags,
        material: tags.fabric,
        processed_image_url: processed,
        processing_status: 'done',
        processing_error: null,
      })
    } catch (err) {
      upsertLocalItem({
        ...draft,
        processing_status: 'failed',
        processing_error: err instanceof Error ? err.message : 'Processing failed',
      })
    }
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
        <input className="sr-only" type="file" accept="image/*" capture="environment" onChange={(event) => void handleFiles(event.target.files)} />
      </label>
      <label className="btn w-full">
        Choose from gallery
        <input className="sr-only" type="file" accept="image/*" multiple onChange={(event) => void handleFiles(event.target.files)} />
      </label>
      {busy ? <p>Preparing photos…</p> : null}
      {error ? <p className="text-[var(--warn)]">{error}</p> : null}
      <p className="text-sm muted">AI-ironed image is a visual preview; the actual garment is unchanged.</p>
    </div>
  )
}
