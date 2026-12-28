import { BeforeAfter } from '../components/BeforeAfter'
import { mockImageEdit, mockTagging } from '../lib/providers'
import { useStore } from '../state/Store'

export function ProcessPage({ id, onDone }: { id: string; onDone: () => void }) {
  const { state, upsertLocalItem } = useStore()
  const item = state.items.find((entry) => entry.id === id)
  if (!item) return <p>Nothing to process.</p>

  async function rerun() {
    if (!item) return
    upsertLocalItem({ ...item, processing_status: 'processing', processing_error: null })
    try {
      const processed = await mockImageEdit.iron(item.original_image_url, 'iron')
      const tags = await mockTagging.tag(processed, item.name)
      upsertLocalItem({ ...item, ...tags, processed_image_url: processed, processing_status: 'done', keep_original: false })
    } catch (err) {
      upsertLocalItem({ ...item, processing_status: 'failed', processing_error: err instanceof Error ? err.message : 'Failed' })
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Iron preview</h1>
      <p className="chip">{item.processing_status}</p>
      {item.processed_image_url ? <BeforeAfter before={item.original_image_url} after={item.processed_image_url} /> : <img src={item.original_image_url} alt="" className="w-full rounded-3xl" />}
      <p className="text-sm muted">AI-ironed image is a visual preview; the actual garment is unchanged.</p>
      {item.processing_error ? <p className="text-[var(--warn)]">{item.processing_error}</p> : null}
      <div className="grid gap-2">
        <button className="btn btn-primary" disabled={!item.processed_image_url} onClick={() => { upsertLocalItem({ ...item, keep_original: false, processing_status: 'done' }); onDone() }}>Accept</button>
        <button className="btn" onClick={() => void rerun()}>{item.processing_status === 'failed' ? 'Retry' : 'Re-run'}</button>
        <button className="btn" onClick={() => { upsertLocalItem({ ...item, keep_original: true, processing_status: 'done' }); onDone() }}>Keep original</button>
      </div>
    </div>
  )
}
