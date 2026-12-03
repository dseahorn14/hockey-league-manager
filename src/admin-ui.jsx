import { useCallback, useId, useRef, useState } from 'react'
import { StateCard } from './auth'
import { seasonName } from './dashboard'
import { loadAdminSeasons } from './admin-data'
import { ConfirmAction, usePlayerActions } from './player-actions'
import { ReportState, useReport } from './report-ui'

export function SelectField({ label, children, ...props }) {
  return <label className="report-field">{label}<select {...props}>{children}</select></label>
}

export function InputField({ label, error, id, onBlur, ...props }) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const [visited, setVisited] = useState(false)
  const message = visited && error
  return <div className="report-field">
    <label htmlFor={fieldId}>{label}</label>
    <input {...props} id={fieldId} aria-invalid={message ? true : undefined}
      aria-describedby={message ? fieldId + '-error' : props['aria-describedby']}
      onBlur={event => { setVisited(true); onBlur?.(event) }} />
    {message && <small className="error" id={fieldId + '-error'}>{message}</small>}
  </div>
}

export function AdminAction({ label, title, description, action, success, disabled, className = 'secondary' }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const { pending, run } = usePlayerActions()
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  return <div className="section">
    <button type="button" className={className} ref={trigger} disabled={disabled || pending || open}
      onClick={() => setOpen(true)}>{label}</button>
    {open && <ConfirmAction title={title} label="Confirm" pending={pending} onClose={close}
      onConfirm={async () => { if (await run(action, success)) close() }}>{description}</ConfirmAction>}
  </div>
}

export function AdminSeasonPanel({ account, children, initialSeasonId }) {
  const [selected, setSelected] = useState(String(initialSeasonId ?? ''))
  const { revision } = usePlayerActions()
  const load = useCallback(() => loadAdminSeasons(), [account.season])
  const result = useReport(load, true, revision)
  const seasons = result.data ?? result.previousData ?? account.season.seasons
  const id = selected || String(account.season.browsing?.season_id ?? '')
  const season = seasons.find(row => String(row.season_id) === id) ?? seasons[0]
  return <>
    <div className="commissioner-season"><SelectField label="Administrative Season" value={season?.season_id ?? ''}
      onChange={event => setSelected(event.target.value)}>
      {!seasons.length && <option value="">No seasons available</option>}
      {seasons.map(row => <option key={row.season_id} value={row.season_id}>{seasonName(row)}</option>)}
    </SelectField></div>
    {result.error ? <ReportState result={result} subject="season list" />
      : season ? children(season) : <StateCard title={result.pending ? 'Loading seasons' : 'No seasons available'} loading={result.pending} />}
  </>
}

export function useAdminReport(loader, seasonId) {
  const { revision } = usePlayerActions()
  const load = useCallback(() => loader(seasonId), [loader, seasonId])
  return useReport(load, true, revision)
}
