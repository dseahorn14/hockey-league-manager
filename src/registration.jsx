import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import { playerName, seasonName } from './dashboard'
import { loadRegistration, submitRegistration } from './player-data'
import { StatusBadge, usePlayerActions } from './player-actions'
import { ReportState, useReport } from './report-ui'

const calendarDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const mountainDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'America/Denver' })
export function formatRegistrationDate(value) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(value)
  return Number.isFinite(date.valueOf()) ? (dateOnly ? calendarDate : mountainDate).format(date) : value
}

export function useRegistration(account) {
  const season = account.season.active
  const id = season?.season_id
  const { revision } = usePlayerActions()
  const load = useCallback(() => loadRegistration(id, account.playerId), [id, account.playerId])
  return useReport(load, id != null && account.playerId != null, revision)
}

export function Registration({ account, result, compact = false, condensed = false }) {
  const active = account.season.active
  const { pending, run } = usePlayerActions()
  if (account.playerId == null) return null
  const data = result.data
  if (condensed && data?.approval_status === 'Approved') return <section className="card panel registration-approved"
    aria-label="Free agent registration">
    <div className="actions"><strong>Free agent registration</strong><StatusBadge value="Approved" /></div>
    <p>{[seasonName(active), data.registration_date && 'Applied ' + formatRegistrationDate(data.registration_date),
      data.approval_date && 'Approved ' + formatRegistrationDate(data.approval_date)].filter(Boolean).join(' · ')}</p>
  </section>
  return <section className={compact ? 'section' : 'card panel'} aria-label="Free agent registration">
    {!compact && <h2>Free agent registration</h2>}
    {active ? <ReportState result={result} subject="free agent registration">
      {result.data !== undefined && <>
        <div className="actions">
          {!compact && <strong>{seasonName(active)} · {playerName(account.player) || 'Player name unavailable'} · {account.player?.position ?? 'Position unavailable'}</strong>}
          <StatusBadge value={data?.approval_status ?? 'No application'} />
        </div>
        {data?.registration_date && <p>Applied {formatRegistrationDate(data.registration_date)}</p>}
        {data?.approval_date && <p>Approval date {formatRegistrationDate(data.approval_date)}</p>}
        {data?.approval_status === 'Rejected' && <p>This application is closed. Contact the league if you have questions.</p>}
        {!data && account.team && !compact && <p>You have an active roster spot this season.</p>}
        {!account.team && compact && <Link to="/substitutes">Free agent registration</Link>}
        {!account.team && !data && !compact && <div><button type="button" className="primary" disabled={pending || !run}
          onClick={() => run(() => submitRegistration(active.season_id), 'Free agent application submitted.')}>Submit application</button></div>}
      </>}
    </ReportState> : <p>Applications are available during an active season.</p>}
  </section>
}

export function RegistrationSummary({ account }) {
  const result = useRegistration(account)
  return <Registration account={account} result={result} compact />
}
