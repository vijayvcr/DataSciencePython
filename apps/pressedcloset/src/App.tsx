import { useEffect, useMemo, useState } from 'react'
import { AddPage } from './pages/AddPage'
import { AuthPage } from './pages/AuthPage'
import { ClosetPage } from './pages/ClosetPage'
import { InsightsPage } from './pages/InsightsPage'
import { ItemPage } from './pages/ItemPage'
import { Onboarding } from './pages/Onboarding'
import { OutfitsPage } from './pages/OutfitsPage'
import { ProcessPage } from './pages/ProcessPage'
import { ProfilePage } from './pages/ProfilePage'
import { TryOnPage } from './pages/TryOnPage'
import { StoreProvider, useStore } from './state/Store'

const TABS = [
  { id: 'closet', label: 'Closet' },
  { id: 'add', label: 'Add' },
  { id: 'outfits', label: 'Outfits' },
  { id: 'tryon', label: 'Try-On' },
  { id: 'insights', label: 'Insights' },
  { id: 'profile', label: 'Profile' },
] as const

function parseHash(): { tab: string; id?: string; items?: string[]; outfit?: string } {
  const raw = window.location.hash.replace(/^#\/?/, '')
  const [path, query] = raw.split('?')
  const [tab, id] = path.split('/')
  const params = new URLSearchParams(query)
  return {
    tab: tab || 'closet',
    id,
    items: params.get('items')?.split(',').filter(Boolean),
    outfit: params.get('outfit') ?? undefined,
  }
}

function Shell() {
  const { ready, state, syncError } = useStore()
  const [route, setRoute] = useState(parseHash)

  useEffect(() => {
    const onHash = () => {
      setRoute(parseHash())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    if (!window.location.hash) window.location.hash = '#/closet'
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (path: string) => {
    window.location.hash = path
  }

  const content = useMemo(() => {
    if (route.tab === 'item' && route.id) {
      return <ItemPage id={route.id} onBack={() => go('#/closet')} onTryOn={(ids) => go(`#/tryon?items=${ids.join(',')}`)} onProcess={(id) => go(`#/process/${id}`)} />
    }
    if (route.tab === 'process' && route.id) return <ProcessPage id={route.id} onDone={() => go(`#/item/${route.id}`)} />
    if (route.tab === 'add') return <AddPage onQueued={(id) => go(`#/process/${id}`)} />
    if (route.tab === 'outfits') return <OutfitsPage onTryOn={(ids, outfit) => go(`#/tryon?items=${ids.join(',')}${outfit ? `&outfit=${outfit}` : ''}`)} />
    if (route.tab === 'tryon') return <TryOnPage key={(route.items ?? []).join('|')} itemIds={route.items ?? []} outfitId={route.outfit} />
    if (route.tab === 'insights') return <InsightsPage />
    if (route.tab === 'profile') return <ProfilePage />
    return <ClosetPage onOpen={(id) => go(`#/item/${id}`)} onAdd={() => go('#/add')} />
  }, [route])

  if (!ready) return <p className="p-6">Loading wardrobe…</p>
  if (!state.settings.onboarding_done) return <Onboarding onDone={() => go('#/closet')} />
  if (!state.user) return <AuthPage />

  return (
    <div className="app-shell">
      <div className="mx-auto max-w-md px-4 pt-5">
        {syncError ? <p className="mb-3 text-sm text-[var(--warn)]" role="alert">{syncError}</p> : null}
        {content}
      </div>
      <nav className="fixed inset-x-0 bottom-0 border-t border-[var(--line)] bg-[var(--card)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="mx-auto grid max-w-md grid-cols-6">
          {TABS.map((tab) => (
            <li key={tab.id}>
              <a
                href={`#/${tab.id}`}
                className={`flex min-h-14 flex-col items-center justify-center text-[11px] ${route.tab === tab.id ? 'text-[var(--accent)]' : 'muted'}`}
              >
                {tab.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}
