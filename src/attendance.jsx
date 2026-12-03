import { useCallback, useRef, useState } from 'react'
import { playerName } from './dashboard'
import { gameTime } from './league'
import { loadAttendance, setAttendance } from './player-data'
import { attendanceGroups, attendanceResponses, canEditAttendance, hour } from './player-rules'
import { ConfirmAction, StatusBadge, usePlayerActions } from './player-actions'
import { ReportState, useReport } from './report-ui'

const responseTones = { In: 'positive', Out: 'negative', 'No Response': 'neutral' }
const nameOf = row => playerName(row.player) || 'Player name unavailable'

export function AttendanceSummary({ data, account, compact = false }) {
  const groups = attendanceGroups(data.roster, data.attendance)
  const confirmed = groups.In.length
  const expected = confirmed + groups['No Response'].length
  return <section className="section">
    <h3>{compact ? 'Team Attendance' : 'Team attendance'}</h3>
    {!compact && <div className="attendance-counts">
      <div><strong>{confirmed}</strong> Confirmed in</div>
      <div><strong>{expected}</strong> Expected roster attendance</div>
      <div><strong>{data.substitutes.length}</strong> Confirmed substitutes</div>
    </div>}
    <div className="attendance-columns">
      {attendanceResponses.map(response => <div key={response} className="attendance-group">
        <h4 className="actions"><StatusBadge value={response} />{' '}<strong>{groups[response].length}</strong></h4>
        {groups[response].length ? <ul className="attendance-list" role="list">
          {groups[response].sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map(row =>
            <li key={row.player_id}><span>{nameOf(row)}</span>
              <small>{[
                (compact || row.player?.position === 'Goalie') && (row.player?.position ?? 'Position unavailable'),
                row.player_id === account.team?.captain_id && 'Captain',
                row.player_id === account.playerId && 'You',
              ].filter(Boolean).join(' · ')}</small></li>)}
        </ul> : <p>None visible</p>}
      </div>)}
    </div>
    <p className="report-footnote">Expected roster attendance includes In and No Response. Confirmed substitutes are counted separately.</p>
    <div className="attendance-substitutes"><strong>Substitute details</strong>
      {data.substitutes.length ? <ul className="attendance-list" role="list">{data.substitutes.map(row => <li key={row.request_id}>
        <span>{playerName(row.player) || 'Name unavailable'} · {row.position_needed ?? 'Position unavailable'}</span>
        {row.absentPlayer && <small>Replacing {playerName(row.absentPlayer)}</small>}</li>)}</ul>
        : <p>No confirmed substitutes are visible.</p>}
      {data.namesError && <p className="error" role="status">Some substitute names are unavailable. {data.namesError}</p>}
    </div>
  </section>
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
    <div className="actions"><strong>Your saved response</strong><StatusBadge value={current} /></div>
    {data.ownRequest && <div className="actions"><span>Your substitute request</span><StatusBadge value={data.ownRequest.status} /></div>}
    <div className="actions">
      {attendanceResponses.map(response => <button key={response} type="button" className={'secondary attendance-choice ' + responseTones[response]}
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
      <AttendanceSummary data={result.data} account={account} />
    </div>}
  </ReportState>
}
