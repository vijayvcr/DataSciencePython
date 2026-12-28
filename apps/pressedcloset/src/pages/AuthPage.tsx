import { useState, type FormEvent } from 'react'
import { cloudGoogle, cloudSignIn, cloudSignUp } from '../lib/cloud'
import { isCloudEnabled } from '../lib/supabase'
import { useStore } from '../state/Store'

export function AuthPage() {
  const store = useStore()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setInfo('')
    setBusy(true)
    try {
      if (mode === 'in') await cloudSignIn(email, password)
      else if (await cloudSignUp(email, password)) {
        setInfo('Check your email to confirm your account, then sign in.')
        setMode('in')
        setBusy(false)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in')
      setBusy(false)
    }
  }

  const previous = store.state.items.length > 0

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <p className="text-sm uppercase tracking-[0.2em] muted">PressedCloset</p>
      <h1 className="mt-3 font-[family-name:var(--font-display)] text-4xl">Your closet, pressed and ready.</h1>
      <p className="mt-3 muted">
        {isCloudEnabled
          ? 'Sign in with email or Google. Photos stay in private storage.'
          : 'Demo mode is on. Your wardrobe stays in this browser, and AI features use sample previews.'}
      </p>
      {isCloudEnabled ? (
        <form className="card mt-6 space-y-3 p-4" onSubmit={(event) => void submit(event)}>
          <label className="block text-sm">
            Email
            <input required className="field mt-1" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className="block text-sm">
            Password
            <input required minLength={6} className="field mt-1" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {error ? <p className="text-sm text-[var(--warn)]" role="alert">{error}</p> : null}
          {info ? <p className="text-sm" role="status">{info}</p> : null}
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
          <button type="button" className="btn w-full" onClick={() => void cloudGoogle().catch((err: Error) => setError(err.message))}>Continue with Google</button>
          <button type="button" className="btn w-full" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
            {mode === 'in' ? 'Need an account?' : 'Have an account?'}
          </button>
        </form>
      ) : (
        <div className="mt-6">
          <button className="btn btn-primary w-full" onClick={() => store.setUser(store.state.items[0]?.user_id === 'demo-user' ? { id: 'demo-user', email: 'demo@pressedcloset.local', name: 'Demo wardrobe', mode: 'demo' } : { id: store.state.items[0]?.user_id ?? 'local-user', email: 'Saved on this device', name: 'My wardrobe', mode: 'local' })}>
            {previous ? 'Continue on this device' : 'Start my own wardrobe'}
          </button>
        </div>
      )}
      <button className="btn mt-4 w-full" onClick={store.loadDemo}>Open the sample wardrobe</button>
    </main>
  )
}
