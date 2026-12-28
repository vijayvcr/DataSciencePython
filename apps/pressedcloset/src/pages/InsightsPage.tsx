import { countBy, costPerWear, unwornInDays, wearCount } from '../lib/insights'
import { useStore } from '../state/Store'

export function InsightsPage() {
  const { state, aiProvider } = useStore()
  const unworn = unwornInDays(state.items, state.wearLogs, 90)
  const categories = countBy(state.items.map((item) => item.category))
  const colors = countBy(state.items.flatMap((item) => item.colors))
  const growth = countBy(state.items.map((item) => item.created_at.slice(0, 7)))
  const spend = state.usage.reduce((sum, event) => sum + event.estimated_cost_usd, 0)

  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Insights</h1>
      <div className="grid grid-cols-2 gap-3">
        <div className="card p-4"><p className="muted text-sm">Items</p><p className="text-3xl">{state.items.length}</p></div>
        <div className="card p-4"><p className="muted text-sm">Unworn 90 days</p><p className="text-3xl">{unworn.length}</p></div>
      </div>
      <section className="card p-4">
        <h2 className="font-medium">Cost per wear</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {state.items.filter((item) => item.price != null).slice(0, 8).map((item) => (
            <li key={item.id}>{item.name}: ${costPerWear(item, state.wearLogs)?.toFixed(2)} · {wearCount(item.id, state.wearLogs)} {wearCount(item.id, state.wearLogs) === 1 ? 'wear' : 'wears'}</li>
          ))}
        </ul>
      </section>
      <section className="card p-4">
        <h2 className="font-medium">Categories</h2>
        {Object.entries(categories).map(([key, value]) => <p key={key}>{key}: {value}</p>)}
      </section>
      <section className="card p-4">
        <h2 className="font-medium">Colors</h2>
        {Object.entries(colors).map(([key, value]) => <p key={key}>{key}: {value}</p>)}
      </section>
      <section className="card p-4">
        <h2 className="font-medium">Wardrobe growth</h2>
        {Object.entries(growth).map(([key, value]) => <p key={key}>{key}: {value}</p>)}
      </section>
      <section className="card p-4">
        <h2 className="font-medium">Provider cost</h2>
        <p className="muted text-sm">{aiProvider === 'openai' ? 'OpenAI.' : 'Demo providers are $0.'} Recent estimated spend: ${Number(spend).toFixed(2)}</p>
      </section>
    </div>
  )
}
