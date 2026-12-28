import { useMemo, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { displayImage, emptyFilters, filterItems, type CatalogFilters } from '../lib/catalog'
import { careReminders } from '../lib/reminders'
import { useStore } from '../state/Store'
import { CATEGORIES, CATEGORY_LABEL, SEASONS, STATUSES, STATUS_LABEL } from '../types'

export function ClosetPage({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: () => void }) {
  const { state } = useStore()
  const [filters, setFilters] = useState<CatalogFilters>(emptyFilters)
  const brands = [...new Set(state.items.map((item) => item.brand).filter(Boolean))]
  const sizes = [...new Set(state.items.map((item) => item.size).filter(Boolean))]
  const colors = [...new Set(state.items.flatMap((item) => item.colors))]
  const items = useMemo(() => filterItems(state.items, state.wearLogs, filters), [state.items, state.wearLogs, filters])
  const reminders = careReminders(state.items)

  function patch(next: Partial<CatalogFilters>) {
    setFilters((current) => ({ ...current, ...next }))
  }

  if (!state.items.length) {
    return (
      <EmptyState
        title="Your closet is empty"
        body="Add a top, a bottom, and shoes to start building outfits. Lay each garment flat on a plain surface in good light."
        action={<button className="btn btn-primary" onClick={onAdd}>Add clothes</button>}
      />
    )
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="font-[family-name:var(--font-display)] text-3xl">Closet</h1>
        <p className="muted">{state.items.length} pieces</p>
      </header>
      {reminders.length ? (
        <div className="card space-y-1 p-4">
          {reminders.map((reminder) => <p key={reminder}>{reminder}</p>)}
        </div>
      ) : null}
      <input className="field" placeholder="Search name, brand, color" value={filters.query} onChange={(event) => patch({ query: event.target.value })} />
      <div className="grid grid-cols-2 gap-2">
        <select className="field" aria-label="Filter by category" value={filters.category} onChange={(event) => patch({ category: event.target.value })}>
          <option value="">All categories</option>
          {CATEGORIES.map((category) => <option key={category} value={category}>{CATEGORY_LABEL[category]}</option>)}
        </select>
        <select className="field" aria-label="Filter by status" value={filters.status} onChange={(event) => patch({ status: event.target.value })}>
          <option value="">All statuses</option>
          {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}
        </select>
        <select className="field" aria-label="Filter by color" value={filters.color} onChange={(event) => patch({ color: event.target.value })}>
          <option value="">All colors</option>
          {colors.map((color) => <option key={color}>{color}</option>)}
        </select>
        <select className="field" aria-label="Filter by season" value={filters.season} onChange={(event) => patch({ season: event.target.value })}>
          <option value="">All seasons</option>
          {SEASONS.map((season) => <option key={season}>{season}</option>)}
        </select>
        <select className="field" aria-label="Filter by brand" value={filters.brand} onChange={(event) => patch({ brand: event.target.value })}>
          <option value="">All brands</option>
          {brands.map((brand) => <option key={brand}>{brand}</option>)}
        </select>
        <select className="field" aria-label="Filter by size" value={filters.size} onChange={(event) => patch({ size: event.target.value })}>
          <option value="">All sizes</option>
          {sizes.map((size) => <option key={size}>{size}</option>)}
        </select>
        <select className="field" aria-label="Filter by occasion" value={filters.occasion} onChange={(event) => patch({ occasion: event.target.value })}>
          <option value="">All occasions</option>
          <option value="casual">casual</option>
          <option value="work">work</option>
          <option value="formal">formal</option>
          <option value="date">date</option>
          <option value="sport">sport</option>
          <option value="travel">travel</option>
        </select>
        <select className="field" aria-label="Sort closet" value={filters.sort} onChange={(event) => patch({ sort: event.target.value as CatalogFilters['sort'] })}>
          <option value="recent">Recent</option>
          <option value="most_worn">Most worn</option>
          <option value="least_worn">Least worn</option>
        </select>
        <label className="flex items-center gap-2 px-2 text-sm">
          <input type="checkbox" checked={filters.favorite} onChange={(event) => patch({ favorite: event.target.checked })} />
          Favorites
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {items.map((item) => (
          <button key={item.id} className="card overflow-hidden text-left" onClick={() => onOpen(item.id)}>
            <img src={displayImage(item)} alt="" className="aspect-square w-full object-cover" />
            <div className="space-y-1 p-3">
              <p className="font-medium">{item.name}</p>
              <p className="text-sm muted">{CATEGORY_LABEL[item.category]} · {STATUS_LABEL[item.status]}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
