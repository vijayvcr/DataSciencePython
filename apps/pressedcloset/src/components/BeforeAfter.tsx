import { useState } from 'react'

export function BeforeAfter({ before, after }: { before: string; after: string }) {
  const [value, setValue] = useState(55)
  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--chip)]">
        <img src={before} alt="Original garment" className="block aspect-square w-full object-cover" />
        <img
          src={after}
          alt="AI-ironed preview"
          className="absolute inset-0 aspect-square h-full w-full object-cover"
          style={{ clipPath: `inset(0 ${100 - value}% 0 0)` }}
        />
        <div className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${value}%` }} />
      </div>
      <label className="block text-sm muted">
        Before / after
        <input className="mt-1 w-full" type="range" min={0} max={100} value={value} onChange={(event) => setValue(Number(event.target.value))} />
      </label>
    </div>
  )
}
