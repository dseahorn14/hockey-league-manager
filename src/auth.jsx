import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { loadAccount, supabase } from './data'
import { canAccess } from './league'

export function useAuth() {
  const [state, setState] = useState({ pending: true, session: null })
  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ pending: false, session })
    })
    return () => subscription.unsubscribe()
  }, [])
  return supabase ? state : { pending: false, session: null, configMissing: true }
}

export function useAccount(userId, revision = 0) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!userId) return
    const refresh = () => setAttempt(value => value + 1)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [userId])
  useEffect(() => {
    if (!userId) {
      setResult(null)
      return
    }
    let current = true
    loadAccount(userId).then(
      account => {
        if (current) setResult(previous => ({
          userId,
          account: previous?.userId === userId && JSON.stringify(previous.account) === JSON.stringify(account)
            ? previous.account : account,
        }))
      },
      error => {
        if (current) setResult(previous => previous?.userId === userId && previous.account?.linked
          ? { ...previous, refreshError: error.message }
          : { userId, error: error.message })
      },
    )
    return () => { current = false }
  }, [userId, attempt, revision])
  const retry = () => setAttempt(value => value + 1)
  return result?.userId === userId
    ? { ...result, retry }
    : { pending: true }
}

export function StateCard({ title, children, error = false, loading = false }) {
  return <section className="state card" role={error ? 'alert' : loading ? 'status' : undefined}>
    {loading && <span className="spinner" aria-hidden="true" />}
    <h2>{title}</h2>{children}
  </section>
}

export function SignOut({ compact = false }) {
  const [state, setState] = useState({})
  async function signOut() {
    setState({ pending: true })
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
    } catch (error) {
      setState({ error: error.message })
    }
  }
  return <div className="signout">
    <button type="button" className={compact ? 'secondary' : 'primary'} onClick={signOut} disabled={state.pending}>
      {state.pending ? 'Signing out…' : 'Log out'}
    </button>
    {state.error && <p className="error" role="alert">{state.error}</p>}
  </div>
}

export function AccessDenied() {
  return <StateCard title="League access required">
    <p>Ask the commissioner to authorize your account before you can access league data.</p>
    <SignOut />
  </StateCard>
}

export function RequireAccess({ session, account, route, children }) {
  if (!session) return <Navigate to="/login" replace />
  if (!account?.linked) return <AccessDenied />
  if (route && !canAccess(route, account.roles)) {
    return <StateCard title="Page access restricted"><p>This page requires the {route.permission.toLowerCase()} role.</p></StateCard>
  }
  return children
}

export function Login({ configMissing }) {
  const [show, setShow] = useState(false)
  const [state, setState] = useState({})
  async function login(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setState({ pending: true })
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: form.get('email').trim(), password: form.get('password'),
      })
      if (error) throw error
      setState({})
    } catch (error) {
      setState({ error: error.message })
    }
  }
  return <section className="login card">
    <span className="feature-icon"><LockKeyhole size={22} /></span>
    <h1>Sign in</h1>
    <p>Use the email and password for your league account.</p>
    {configMissing && <p role="alert" className="error">Set the Supabase URL and publishable key in your local environment to sign in.</p>}
    <form onSubmit={login}>
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" autoComplete="username" required />
      <label htmlFor="password">Password</label>
      <div className="password">
        <input id="password" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required />
        <button type="button" className="icon-button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
          {show ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="primary" disabled={configMissing || state.pending}>{state.pending ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </section>
}
