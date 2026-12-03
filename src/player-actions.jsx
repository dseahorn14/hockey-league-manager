import { createContext, useContext, useEffect, useRef, useState } from 'react'

const defaultActions = { revision: 0, pending: false, now: null }
const Actions = createContext(defaultActions)

export function PlayerActions({ children }) {
  const lock = useRef(false)
  const [pending, setPending] = useState(false)
  const [revision, setRevision] = useState(0)
  const [feedback, setFeedback] = useState(null)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])

  async function run(action, success, refresh = true) {
    if (lock.current) return false
    lock.current = true
    setPending(true)
    setFeedback(null)
    try {
      const result = await action()
      setFeedback({ success: typeof success === 'function' ? success(result) : success })
      if (refresh) setRevision(value => value + 1)
      return true
    } catch (error) {
      setFeedback({ error: error.message })
      return false
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  return <Actions.Provider value={{ revision, pending, feedback, now, run, dismiss: () => setFeedback(null) }}>
    {children}
  </Actions.Provider>
}

export const usePlayerActions = () => useContext(Actions)

export function ActionNotice() {
  const { feedback, pending, dismiss } = usePlayerActions()
  if (!feedback && !pending) return null
  return <div className="card action-notice">
    <p role={feedback?.error ? 'alert' : 'status'} className={feedback?.error ? 'error' : undefined}>
      {pending ? 'Saving your change…' : feedback.error ?? feedback.success}
    </p>
    {!pending && <button type="button" className="secondary" onClick={dismiss}>Dismiss</button>}
  </div>
}

export function ConfirmAction({ title, children, onConfirm, onClose, pending, label }) {
  const heading = useRef(null)
  useEffect(() => { heading.current?.focus() }, [])
  return <div className="action-confirm" onKeyDown={event => {
    if (event.key === 'Escape' && !pending) onClose()
  }}>
    <strong ref={heading} tabIndex={-1}>{title}</strong>
    {children}
    <div className="actions">
      <button type="button" className="primary" onClick={onConfirm} disabled={pending}>
        {pending ? 'Saving…' : label}
      </button>
      <button type="button" className="secondary" onClick={onClose} disabled={pending}>Go back</button>
    </div>
  </div>
}

export function StatusBadge({ value }) {
  const tone = ['In', 'Approved', 'Filled', 'Confirmed'].includes(value) ? 'positive'
    : ['Out', 'Rejected', 'Canceled'].includes(value) ? 'negative'
      : ['Open', 'Pending'].includes(value) ? 'active' : 'neutral'
  return <span className={'status-label player-status ' + tone}>{value}</span>
}
