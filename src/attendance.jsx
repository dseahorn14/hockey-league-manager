import { useCallback, useRef, useState } from 'react'
import { playerName } from './dashboard'
import { gameTime } from './league'
import { loadAttendance, setAttendance } from './player-data'
import { attendanceGroups, attendanceResponses, canEditAttendance, hour } from './player-rules'
import { ConfirmAction, StatusBadge, usePlayerActions } from './player-actions'
import { ReportState, useReport } from './report-ui'

function AttendanceSummary({ data }) {
  const groups = attendanceGroups(data.roster, data.attendance)
  return <div className="section">
    <div className="columns attendance-columns">
      {attendanceResponses.map(response => <div key={response} className="attendance-group">
        <div className="actions"><StatusBadge value={response} /><strong>{groups[response].length}</strong></div>
        {groups[response].length ? <ul className="plain-list">{groups[response].map(row =>
          <li key={row.player_id}>{playerName(row.player) || 'Player name unavailable'}</li>)}</ul> : <p>None visible</p>}
      </div>)}
    </div>
    <p className="report-footnote">Active roster only, based on visible responses. No Response counts as expected attendance and is separate from confirmed In.</p>
    <div><strong>Confirmed substitutes</strong>
      {data.substitutes.length ? <ul className="plain-list">{data.substitutes.map(row => <li key={row.request_id}>
        {playerName(row.player) || 'Name unavailable'} · {row.position_needed ?? 'Position unavailable'}</li>)}</ul>
        : <p>No confirmed substitutes are visible.</p>}
    </div>
  </div>
}

function AttendanceForm({ account, game, data }) {
  const { pending, run } = usePlayerActions()
  const [confirmOut, setConfirmOut] = useState(false)
  const outButton = useRef(null)
  const current = data.attendance.find(row => row.player_id === account.playerId)?.response ?? 'No Response'
  const filled = data.ownRequest?.status === 'Filled'
  function close() {
    setConfirmOut(false)
    outButton.current?.focus()
  }
  async function update(response) {
    const changed = await run(async () => {
      if (!canEditAttendance(account, game)) throw new Error('Attendance can only be changed before an upcoming game on your current team.')
      await setAttendance(game.game_id, response)
    }, 'Attendance saved as ' + response + '.')
    if (changed) close()
  }
  return <div className="section">
    <div className="actions"><strong>Your attendance</strong><StatusBadge value={current} /></div>
    {data.ownRequest && <div className="actions"><span>Your substitute request</span><StatusBadge value={data.ownRequest.status} /></div>}
    <div className="actions">
      {attendanceResponses.map(response => <button key={response} type="button" className="secondary"
        ref={response === 'Out' ? outButton : undefined}
        aria-pressed={response === current} disabled={pending || !run || response === current || (filled && response !== 'Out')}
        onClick={() => response === 'Out' ? setConfirmOut(true) : update(response)}>{response}</button>)}
    </div>
    {filled && <p>A confirmed substitute must be released before you can change your Out response.</p>}
    {confirmOut && <ConfirmAction title="Mark yourself Out?" label="Confirm Out" pending={pending} onClose={close}
      onConfirm={() => update('Out')}>
      <p>{gameTime(game.start_time)}. {Date.parse(game.start_time) - Date.now() > 24 * hour
        ? 'Marking Out more than 24 hours before start creates a pending substitute request for captain approval.'
        : 'Marking Out within 24 hours of start does not create a new substitute request.'}</p>
    </ConfirmAction>}
    <details className="report-legend"><summary>Attendance and substitute rules</summary>
      <p>Marking Out more than 24 hours before start creates a Pending request. A captain must approve it before it opens. Approved free agents then have 12 hours of priority before eligible rostered players can claim.</p>
      <p>Changing to In or No Response can cancel an unfilled request. A confirmed replacement must be released before an Out response can change.</p>
    </details>
  </div>
}

export function Attendance({ account, game, roster }) {
  const { revision, now } = usePlayerActions()
  const enabled = canEditAttendance(account, game, now ?? Date.now())
  const load = useCallback(() => loadAttendance(game.game_id, account.team.team_season_id, account.playerId, roster),
    [game.game_id, account.team?.team_season_id, account.playerId, roster])
  const result = useReport(load, enabled, revision)
  if (!enabled) return null
  return <ReportState result={result} subject="team attendance">
    {result.data && <div className="section attendance-panel">
      <AttendanceForm account={account} game={game} data={result.data} />
      <AttendanceSummary data={result.data} />
    </div>}
  </ReportState>
}
