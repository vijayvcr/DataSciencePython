import { useState } from 'react'
import { useStore } from '../state/Store'

const SLIDES = [
  {
    title: 'Photograph the crumple',
    body: 'Lay each garment flat on a plain surface in good light. PressedCloset turns that photo into a clean catalog image.',
  },
  {
    title: 'Dress from what you own',
    body: 'Outfit ideas use only clothes in your closet, skip pieces in the wash, and follow the weather.',
  },
  {
    title: 'Preview the look',
    body: 'Try outfits on a mannequin right away, or add consented full-body photos later. AI previews can differ from real fit.',
  },
]

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { updateSettings } = useStore()
  const [step, setStep] = useState(0)
  const slide = SLIDES[step]
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-between px-5 py-10">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] muted">PressedCloset</p>
        <h1 className="mt-6 font-[family-name:var(--font-display)] text-4xl leading-tight">{slide.title}</h1>
        <p className="mt-4 text-lg muted">{slide.body}</p>
      </div>
      <div className="space-y-3">
        <div className="flex gap-2">
          {SLIDES.map((entry, index) => (
            <span key={entry.title} className={`h-1.5 flex-1 rounded-full ${index <= step ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'}`} />
          ))}
        </div>
        <button
          className="btn btn-primary w-full"
          onClick={() => {
            if (step < SLIDES.length - 1) setStep(step + 1)
            else {
              updateSettings({ onboarding_done: true })
              onDone()
            }
          }}
        >
          {step < SLIDES.length - 1 ? 'Next' : 'Get started'}
        </button>
      </div>
    </main>
  )
}
