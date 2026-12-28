import { useState } from 'react'
import { cloudGoogle, cloudSignIn, cloudSignUp } from '../lib/cloud'
import { isCloudEnabled } from '../lib/supabase'
import { useStore } from '../state/Store'

export function AuthPage() {
  const { loadDemo, setUser } = useStore()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [error, setError] = useState('')

  async function submit() {
    setError('')
    try {
      if (!isCloudEnabled) {
        setUser({ id: `local-${email || 'guest'}`, email: email || 'local@pressedcloset', name: email || 'Local wardrobe', mode: 'local' })
        return
      }
      const user = mode === 'in' ? await cloudSignIn(email, password) : await cloudSignUp(email, password)
      setUser({ id: user.id, email: user.email, name: user.email, mode: 'cloud' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in')
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <p className="text-sm uppercase tracking-[0.2em] muted">PressedCloset</p>
      <h1 className="mt-3 font-[family-name:var(--font-display)] text-4xl">Your closet, pressed and ready.</h1>
      <p className="mt-3 muted">
        {isCloudEnabled
          ? 'Sign in with email or Google. Photos stay in private storage.'
          : 'Demo mode is on. No paid AI keys are required. Add Supabase later for cloud sync.'}
      </p>
      <div className="card mt-6 space-y-3 p-4">
        <label className="block text-sm">
          Email
          <input className="field mt-1" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="block text-sm">
          Password
          <input className="field mt-1" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {error ? <p className="text-sm text-[var(--warn)]">{error}</p> : null}
        <button className="btn btn-primary w-full" onClick={() => void submit()}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
        {isCloudEnabled ? (
          <button className="btn w-full" onClick={() => void cloudGoogle()}>Continue with Google</button>
        ) : null}
        <button className="btn w-full" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'Need an account?' : 'Have an account?'}
        </button>
      </div>
      <button className="btn mt-4 w-full" onClick={loadDemo}>Open the sample wardrobe</button>
    </main>
  )
}
