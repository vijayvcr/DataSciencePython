import { BeforeAfter } from '../components/BeforeAfter'
import { processItem } from '../lib/pipeline'
import { useStore } from '../state/Store'

export function ProcessPage({ id, onDone }: { id: string; onDone: () => void }) {
  const { state, patchItem, flush, recordUsage, aiProvider } = useStore()
  const item = state.items.find((entry) => entry.id === id)
  if (!item) return <p>Nothing to process.</p>
  const running = item.processing_status === 'queued' || item.processing_status === 'processing'

  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Iron preview</h1>
      <p className="chip" role="status">{item.processing_status}</p>
      {running ? <p className="text-sm muted">{aiProvider === 'mock' ? 'Preparing the demo preview…' : 'Cleaning up the background and ironing the fabric. This can take a little while.'}</p> : null}
      {item.processed_image_url ? <BeforeAfter before={item.original_image_url} after={item.processed_image_url} /> : <img src={item.original_image_url} alt="Original garment" className="w-full rounded-3xl" />}
      <p className="text-sm muted">AI-ironed image is a visual preview; the actual garment is unchanged.</p>
      {item.processing_error ? <p className="text-[var(--warn)]" role="alert">{item.processing_error}</p> : null}
      <div className="grid gap-2">
        <button className="btn btn-primary" disabled={running || !item.processed_image_url} onClick={() => { patchItem(item.id, { keep_original: false, processing_status: 'done' }); onDone() }}>Accept</button>
        <button
          className="btn"
          disabled={running}
          onClick={() => void processItem({ useCloud: aiProvider !== 'mock', flush, patchItem, recordUsage }, item, { retag: item.processing_status === 'failed' && !item.colors.length })}
        >{item.processing_status === 'failed' ? 'Retry' : 'Re-run'}</button>
        <button className="btn" disabled={running} onClick={() => { patchItem(item.id, { keep_original: true, processing_status: 'done', processing_error: null }); onDone() }}>Keep original</button>
      </div>
    </div>
  )
}
