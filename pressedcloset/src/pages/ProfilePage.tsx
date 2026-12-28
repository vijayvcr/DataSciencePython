import { downloadText, printWardrobePdf, wardrobeCsv } from '../lib/export'
import { isCloudEnabled } from '../lib/supabase'
import { useStore } from '../state/Store'
import type { ThemeMode } from '../types'

export function ProfilePage() {
  const store = useStore()
  const { state } = store
  return (
    <div className="space-y-4">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Profile</h1>
      <div className="card space-y-2 p-4">
        <p>{state.user?.name}</p>
        <p className="muted text-sm">{state.user?.email}</p>
        <p className="muted text-sm">{isCloudEnabled ? 'Cloud auth available' : 'Demo / local mode'} · {state.user?.mode}</p>
      </div>
      <label className="block text-sm">Theme
        <select className="field mt-1" value={state.settings.theme} onChange={(event) => store.updateSettings({ theme: event.target.value as ThemeMode })}>
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <label className="block text-sm">Freshness window (days)
        <input className="field mt-1" type="number" min={0} max={30} value={state.settings.freshness_days} onChange={(event) => store.updateSettings({ freshness_days: Number(event.target.value) })} />
      </label>
      <button className="btn w-full" onClick={() => downloadText('pressedcloset.csv', wardrobeCsv(state.items, state.wearLogs), 'text/csv')}>Export CSV</button>
      <button className="btn w-full" onClick={() => printWardrobePdf(state.items, state.outfits)}>Export PDF</button>
      <button className="btn w-full" onClick={() => store.deleteBodyData()}>Delete all body data</button>
      <button className="btn w-full" onClick={() => store.setUser(null)}>Sign out</button>
      <button className="btn btn-danger w-full" onClick={() => { if (confirm('Delete this account and local wardrobe data?')) void store.deleteAccount() }}>Delete account</button>
      <p className="text-sm muted">User photos are never used for model training. Provider keys, when added later, stay in edge functions only.</p>
    </div>
  )
}
