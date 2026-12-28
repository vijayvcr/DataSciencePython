import { useMemo, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { OutfitCollage } from '../components/OutfitCollage'
import { uid } from '../lib/ids'
import { planWeek } from '../lib/planner'
import { suggestOutfits } from '../lib/suggest'
import { fallbackWeather, fetchWeather, manualWeather, seasonFromDate } from '../lib/weather'
import { canSuggest } from '../scoring'
import { useStore } from '../state/Store'
import { OCCASIONS, SEASONS, type Occasion, type OutfitSuggestion, type Season } from '../types'

export function OutfitsPage({ onTryOn }: { onTryOn: (itemIds: string[], outfitId?: string) => void }) {
  const store = useStore()
  const { state } = store
  const [occasion, setOccasion] = useState<Occasion>('casual')
  const [anchor, setAnchor] = useState('')
  const [temp, setTemp] = useState(state.settings.last_weather?.temperature_c ?? 8)
  const [flash, setFlash] = useState('')
  const [rain, setRain] = useState((state.settings.last_weather?.precipitation_mm ?? 0) >= 0.5)
  const [busy, setBusy] = useState(false)
  const [index, setIndex] = useState(0)
  const [gaps, setGaps] = useState<string[]>([])
  const [planned, setPlanned] = useState(state.outfits.filter((outfit) => outfit.planned_date))
  const [dislike, setDislike] = useState('')
  const [season, setSeason] = useState<Season>(seasonFromDate())
  const [style, setStyle] = useState('')
  const [date, setDate] = useState('')
  const weather = state.settings.last_weather ?? fallbackWeather()
  const scoreItems = state.items.map((item) => ({
    id: item.id,
    category: item.category,
    colors: item.colors,
    color_hex: item.color_hex,
    pattern_type: item.pattern_type,
    season: item.season,
    status: item.status,
    formality: item.formality,
    warmth: item.warmth,
    fabric: item.fabric,
    occasion: item.occasion,
    name: item.name,
  }))
  const ready = canSuggest(scoreItems)
  const current = state.suggestions[index]
  const currentItems = useMemo(
    () => (current ? current.item_ids.map((id) => state.items.find((item) => item.id === id)).filter(Boolean) : []),
    [current, state.items],
  )

  async function refreshWeather() {
    try {
      const next = await fetchWeather()
      store.updateSettings({ last_weather: next })
      setTemp(next.temperature_c)
      setRain(next.precipitation_mm >= 0.5)
    } catch {
      store.updateSettings({ last_weather: fallbackWeather() })
    }
  }

  async function runSuggest() {
    if (!state.user) return
    const snapshot = weather.temperature_c === temp && (weather.precipitation_mm >= 0.5) === rain
      ? weather
      : manualWeather(temp, rain ? 2 : 0, rain ? 'Rain' : 'Manual')
    store.updateSettings({ last_weather: snapshot })
    const useCloud = store.aiProvider !== 'mock'
    if (!useCloud && !store.recordUsage('outfit', 'mock')) {
      setFlash('Hourly demo limit reached.')
      return
    }
    setBusy(true)
    setFlash('')
    try {
      const history = [...state.suggestions, ...(state.history ?? []), ...Object.values(state.suggestionCache).flat()]
      const result = await suggestOutfits({
        userId: state.user.id,
        items: state.items,
        wears: state.wearLogs,
        occasion,
        season,
        weather: snapshot,
        includeNeedsIroning: state.settings.include_needs_ironing,
        freshnessDays: state.settings.freshness_days,
        anchorItemId: anchor || undefined,
        date: date || undefined,
        style: style || undefined,
        feedback: state.feedback,
        previous: history,
        useCloud,
        cache: state.suggestionCache,
        flush: store.flush,
      })
      store.setSuggestions(result.suggestions, result.source === 'rules' ? undefined : result.cacheKey)
      if (result.cost) store.recordUsage('outfit', store.aiProvider, result.cost)
      if (useCloud && result.source === 'rules') setFlash('AI ranking was unavailable, so these looks use the built-in rules.')
      if (!result.suggestions.length) setFlash('No outfits fit these settings. Try another season, temperature, or anchor item.')
      setGaps(result.gaps)
      setIndex(0)
    } finally {
      setBusy(false)
    }
  }

  function swapItem(suggestion: OutfitSuggestion) {
    const currentIds = new Set(suggestion.item_ids)
    const first = state.items.find((item) => item.id === suggestion.item_ids[0])
    if (!first) return
    const sameKind = state.items.filter((item) => item.category === first.category && (item.id === first.id || (!currentIds.has(item.id) && item.status === 'clean')))
    const replacement = sameKind[(sameKind.findIndex((item) => item.id === first.id) + 1) % sameKind.length]
    if (replacement?.id === first.id) { setFlash('No other clean item of that kind to swap in.'); return }
    if (!replacement) return
    const nextIds = suggestion.item_ids.map((id) => (id === first.id ? replacement.id : id))
    store.updateSuggestion({ ...suggestion, item_ids: nextIds, reason: `Customized look with ${replacement.name}.` })
  }

  if (!ready) {
    return <EmptyState title="Need a starter wardrobe" body="Ask for at least 1 top, 1 bottom and 1 pair of shoes. A dress can stand in for the top and bottom." />
  }

  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Outfits</h1>
      <div className="card space-y-3 p-4">
        <p className="text-sm muted">{weather.summary} · {Math.round(weather.temperature_c)}°C · {weather.source}</p>
        <button className="btn" onClick={() => void refreshWeather()}>Use local weather</button>
        <label className="block text-sm">Occasion
          <select className="field mt-1" value={occasion} onChange={(event) => setOccasion(event.target.value as Occasion)}>
            {OCCASIONS.map((entry) => <option key={entry}>{entry}</option>)}
          </select>
        </label>
        <label className="block text-sm">Temperature °C
          <input className="field mt-1" type="number" value={temp} onChange={(event) => setTemp(Number(event.target.value))} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rain} onChange={(event) => setRain(event.target.checked)} /> Rain layer needed</label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={state.settings.include_needs_ironing} onChange={(event) => store.updateSettings({ include_needs_ironing: event.target.checked })} />
          Include items that need ironing
        </label>
        <label className="block text-sm">Season
          <select className="field mt-1" value={season} onChange={(event) => setSeason(event.target.value as Season)}>
            {SEASONS.map((entry) => <option key={entry}>{entry}</option>)}
          </select>
        </label>
        <label className="block text-sm">Style preference
          <input className="field mt-1" maxLength={120} placeholder="e.g. minimal, bold colors" value={style} onChange={(event) => setStyle(event.target.value)} />
        </label>
        <label className="block text-sm">Date (optional)
          <input className="field mt-1" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="block text-sm">Anchor item
          <select className="field mt-1" value={anchor} onChange={(event) => setAnchor(event.target.value)}>
            <option value="">None</option>
            {state.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button className="btn btn-primary w-full" onClick={() => void runSuggest()} disabled={busy}>{busy ? 'Matching…' : 'Suggest outfits'}</button>
      </div>

      {flash ? <p className="text-sm" role="status">{flash}</p> : null}
      {current ? (
        <article className="card space-y-3 p-4">
          <p className="text-sm muted">Look {index + 1} of {state.suggestions.length} · score {Math.round(current.score)} · {current.source === 'llm' ? 'AI ranking' : current.source === 'mock' ? 'demo ranking' : 'rules'}</p>
          <h2 className="text-2xl">{current.name}</h2>
          <OutfitCollage items={currentItems as typeof state.items} />
          <p>{current.reason}</p>
          <div className="flex gap-2">
            <button className="btn" onClick={() => setIndex((value) => Math.max(0, value - 1))}>Prev</button>
            <button className="btn" onClick={() => setIndex((value) => Math.min(state.suggestions.length - 1, value + 1))}>Next</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn" onClick={() => {
              if (!state.user) return
              store.saveOutfit({ id: uid('outfit'), user_id: state.user.id, name: current.name, occasion: current.occasion, item_ids: current.item_ids, planned_date: null, created_at: new Date().toISOString() })
              store.addFeedback(current.id, 'saved')
              setFlash('Outfit saved.')
            }}>Save</button>
            <button className="btn" onClick={() => { store.logWear(current.item_ids); store.addFeedback(current.id, 'worn'); setFlash('Logged for today.') }}>Wear today</button>
            <button className="btn" onClick={() => swapItem(current)}>Swap item</button>
            <button className="btn btn-primary" onClick={() => onTryOn(current.item_ids)}>Try on</button>
            <button className="btn" onClick={() => void navigator.share?.({ title: current.name, text: current.reason }).catch(() => undefined)}>Share</button>
          </div>
          <label className="block text-sm">Dislike reason
            <input className="field mt-1" value={dislike} onChange={(event) => setDislike(event.target.value)} />
          </label>
          <button className="btn btn-danger" onClick={() => { store.addFeedback(current.id, 'disliked', dislike); setDislike(''); setFlash('Feedback saved.') }}>Dislike</button>
        </article>
      ) : null}

      {gaps.length ? (
        <div className="card p-4">
          <h2 className="font-medium">Wardrobe gaps</h2>
          <ul className="mt-2 list-disc pl-5 muted">{gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
        </div>
      ) : null}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl">Saved</h2>
        </div>
        {state.outfits.filter((outfit) => !outfit.planned_date).map((outfit) => (
          <div key={outfit.id} className="card p-4">
            <p className="font-medium">{outfit.name}</p>
            <OutfitCollage items={outfit.item_ids.map((id) => state.items.find((item) => item.id === id)).filter(Boolean) as typeof state.items} />
            <button className="btn mt-3" onClick={() => onTryOn(outfit.item_ids, outfit.id)}>Try on</button>
          </div>
        ))}
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="text-xl">Plan my week</h2>
        <p className="text-sm muted">No repeated items, and pieces in the wash stay out of the plan.</p>
        <button className="btn btn-primary" onClick={() => {
          if (!state.user) return
          const week = planWeek({
            items: state.items,
            wears: state.wearLogs,
            startDate: new Date().toISOString().slice(0, 10),
            occasion,
            season,
            weather: manualWeather(temp, rain ? 2 : 0),
            includeNeedsIroning: state.settings.include_needs_ironing,
            freshnessDays: state.settings.freshness_days,
            userId: state.user.id,
          })
          week.forEach((outfit) => store.saveOutfit(outfit))
          setPlanned(week)
        }}>Build 7 days</button>
        {planned.map((day) => (
          <div key={day.id} className="rounded-2xl border border-[var(--line)] p-3">
            <p className="font-medium">{day.planned_date} · {day.name}</p>
            <OutfitCollage items={day.item_ids.map((id) => state.items.find((item) => item.id === id)).filter(Boolean) as typeof state.items} />
            <button className="btn mt-2" onClick={() => onTryOn(day.item_ids, day.id)}>Try on</button>
          </div>
        ))}
      </section>
    </div>
  )
}
