import { useEffect, useState } from 'react'
import { StateCard } from './auth'
import { seasonName } from './dashboard'

export function useReport(load, enabled = true, revision = 0) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let current = true
    Promise.resolve().then(load).then(
      data => { if (current) setResult({ load, attempt, revision, data }) },
      error => { if (current) setResult({ load, attempt, revision, error: error.message }) },
    )
    return () => { current = false }
  }, [load, enabled, attempt, revision])
  if (!enabled) return {}
  return result?.load === load && result.attempt === attempt && result.revision === revision
    ? { ...result, retry: () => setAttempt(value => value + 1) }
    : { pending: true, previousData: result?.load === load ? result.data : undefined }
}

export function ReportState({ result, subject, children }) {
  if (result.pending) return <StateCard title={'Loading ' + subject} loading />
  if (result.error) return <StateCard title={'Could not load ' + subject} error>
    <p>{result.error}</p><button className="secondary" onClick={result.retry}>Try again</button>
  </StateCard>
  return children
}

export function useSeasonChoice(season) {
  const [selected, setSelected] = useState('')
  const value = season.seasons.find(item => String(item.season_id) === selected) ?? season.browsing
  return { value, setSelected }
}

export function SeasonSelect({ season, choice }) {
  return <label className="report-field">Season
    <select value={choice.value?.season_id ?? ''} onChange={event => choice.setSelected(event.target.value)} disabled={!season.seasons.length}>
      {!season.seasons.length && <option value="">No seasons available</option>}
      {season.seasons.map(item => <option key={item.season_id} value={item.season_id}>{seasonName(item)}</option>)}
    </select>
  </label>
}

export function TeamLabel({ name, color }) {
  return <span className="team-label"><i className="team-color" style={{ backgroundColor: color }} aria-hidden="true" />{name ?? 'Team unavailable'}</span>
}

export function TableRegion({ label, children }) {
  return <div className="table-scroll card" role="region" aria-label={label} tabIndex={0}>{children}</div>
}
