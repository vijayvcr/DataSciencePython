import { displayImage } from '../lib/catalog'
import type { Item } from '../types'

export function OutfitCollage({ items }: { items: Item[] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((item) => (
        <figure key={item.id} className="overflow-hidden rounded-2xl bg-[var(--chip)]">
          <img src={displayImage(item)} alt={item.name} className="aspect-square w-full object-cover" />
          <figcaption className="truncate px-2 py-1 text-xs">{item.name}</figcaption>
        </figure>
      ))}
    </div>
  )
}
