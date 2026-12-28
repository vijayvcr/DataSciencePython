import { BeforeAfter } from '../components/BeforeAfter'
import { displayImage } from '../lib/catalog'
import { costPerWear, wearCount } from '../lib/insights'
import { useStore } from '../state/Store'
import { CATEGORY_LABEL, PATTERNS, SEASONS, STATUSES, STATUS_LABEL, type Item, type ItemStatus } from '../types'

const IRON_ICON: Record<Item['iron_temp'], string> = {
  none: 'Do not iron',
  low: 'Cool iron',
  medium: 'Warm iron',
  high: 'Hot iron',
}

export function ItemPage({ id, onBack, onTryOn, onProcess }: { id: string; onBack: () => void; onTryOn: (itemIds: string[]) => void; onProcess: (id: string) => void }) {
  const { state, upsertLocalItem, logWear, logIron, removeItem } = useStore()
  const item = state.items.find((entry) => entry.id === id)
  if (!item) return <p>Item not found.</p>

  function update(patch: Partial<Item>) {
    upsertLocalItem({ ...item!, ...patch })
  }

  return (
    <div className="space-y-4">
      <button className="btn" onClick={onBack}>Back to closet</button>
      <h1 className="font-[family-name:var(--font-display)] text-3xl">{item.name}</h1>
      {item.processed_image_url ? (
        <BeforeAfter before={item.original_image_url} after={item.processed_image_url} />
      ) : (
        <img src={displayImage(item)} alt={item.name} className="aspect-square w-full rounded-3xl object-cover" />
      )}
      <p className="text-sm muted">AI-ironed image is a visual preview; the actual garment is unchanged.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => onTryOn([item.id])}>Try on</button>
        <button className="btn" onClick={() => logWear([item.id])}>Wear today</button>
        <button className="btn" onClick={() => logIron(item.id)}>Log iron</button>
        <button className="btn" onClick={() => update({ favorite: !item.favorite })}>{item.favorite ? 'Unfavorite' : 'Favorite'}</button>
        {item.processing_status !== 'done' ? <button className="btn" onClick={() => onProcess(item.id)}>Open processing</button> : null}
      </div>
      <div className="card grid gap-3 p-4">
        <label className="text-sm">Name<input className="field mt-1" value={item.name} onChange={(event) => update({ name: event.target.value })} /></label>
        <label className="text-sm">Status
          <select className="field mt-1" value={item.status} onChange={(event) => update({ status: event.target.value as ItemStatus })}>
            {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}
          </select>
        </label>
        <label className="text-sm">Category
          <select className="field mt-1" value={item.category} onChange={(event) => update({ category: event.target.value as Item['category'] })}>
            {Object.entries(CATEGORY_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm">Colors<input className="field mt-1" value={item.colors.join(', ')} onChange={(event) => update({ colors: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} /></label>
        <label className="text-sm">Hex colors<input className="field mt-1" value={item.color_hex.join(', ')} onChange={(event) => update({ color_hex: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} /></label>
        <label className="text-sm">Pattern
          <select className="field mt-1" value={item.pattern_type} onChange={(event) => update({ pattern_type: event.target.value as Item['pattern_type'] })}>
            {PATTERNS.map((pattern) => <option key={pattern}>{pattern}</option>)}
          </select>
        </label>
        <label className="text-sm">Season
          <select className="field mt-1" multiple value={item.season} onChange={(event) => update({ season: [...event.target.selectedOptions].map((option) => option.value as Item['season'][number]) })}>
            {SEASONS.map((season) => <option key={season}>{season}</option>)}
          </select>
        </label>
        <label className="text-sm">Formality {item.formality}<input className="w-full" type="range" min={1} max={5} value={item.formality} onChange={(event) => update({ formality: Number(event.target.value) })} /></label>
        <label className="text-sm">Warmth {item.warmth}<input className="w-full" type="range" min={1} max={5} value={item.warmth} onChange={(event) => update({ warmth: Number(event.target.value) })} /></label>
        <label className="text-sm">Fabric guess<input className="field mt-1" value={item.fabric} onChange={(event) => update({ fabric: event.target.value, material: event.target.value })} /></label>
        <label className="text-sm">Brand<input className="field mt-1" value={item.brand} onChange={(event) => update({ brand: event.target.value })} /></label>
        <label className="text-sm">Size<input className="field mt-1" value={item.size} onChange={(event) => update({ size: event.target.value })} /></label>
        <label className="text-sm">Price<input className="field mt-1" type="number" value={item.price ?? ''} onChange={(event) => update({ price: event.target.value ? Number(event.target.value) : null })} /></label>
        <label className="text-sm">Purchase date<input className="field mt-1" type="date" value={item.purchase_date ?? ''} onChange={(event) => update({ purchase_date: event.target.value || null })} /></label>
        <label className="text-sm">Fit type<input className="field mt-1" value={item.fit_type} onChange={(event) => update({ fit_type: event.target.value })} /></label>
        <label className="text-sm">Stretch<input className="field mt-1" value={item.stretch} onChange={(event) => update({ stretch: event.target.value })} /></label>
        <label className="text-sm">Care notes<input className="field mt-1" value={item.care_instructions} onChange={(event) => update({ care_instructions: event.target.value })} /></label>
        <p className="text-sm">Iron: {IRON_ICON[item.iron_temp]}</p>
        <label className="text-sm">Notes<textarea className="field mt-1" value={item.notes} onChange={(event) => update({ notes: event.target.value })} /></label>
        <p className="text-sm muted">Worn {wearCount(item.id, state.wearLogs)} times · cost per wear {costPerWear(item, state.wearLogs)?.toFixed(2) ?? '—'}</p>
        <p className="text-sm muted">Iron logs: {state.ironLogs.filter((log) => log.item_id === item.id).length}</p>
      </div>
      <button className="btn btn-danger" onClick={() => { removeItem(item.id); onBack() }}>Delete item</button>
    </div>
  )
}
