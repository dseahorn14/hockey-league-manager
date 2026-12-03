import { useCallback, useRef, useState } from 'react'
import { AttendanceSummary } from './attendance'
import { StateCard } from './auth'
import { playerName, seasonName } from './dashboard'
import { GameWhenWhere } from './game-when-where'
import { gameTime } from './league'
import { ConfirmAction, StatusBadge, usePlayerActions } from './player-actions'
import { authorizeSubstituteRequest, loadCaptainDashboard } from './player-data'
import { attendanceGroups, hour, isCurrentCaptain, isUpcoming, priorityEnds } from './player-rules'
import { ReportState, TeamLabel, useReport } from './report-ui'
import { gameIncludesTeam } from './reports'

const opponentSide = (game, teamId) => game.home_team_season_id === teamId ? 'away' : 'home'

function Opponent({ game, teamId }) {
  const side = opponentSide(game, teamId)
  return <TeamLabel name={game[side + '_team_name']} color={game[side + '_team_color']} />
}

function countUnfilled(expected, substitutes) {
  const positions = [...expected.map(row => row.player?.position), ...substitutes.map(row => row.position_needed)]
  if (positions.some(position => !['Skater', 'Goalie'].includes(position))) return 'Unavailable'
  return Math.max(15 - positions.filter(position => position === 'Skater').length, 0) +
    Math.max(1 - positions.filter(position => position === 'Goalie').length, 0)
}

function AttendanceGame({ game, data, account, next }) {
  const { roster, attendance, substitutes } = data
  const groups = attendanceGroups(roster, attendance)
  const expected = [...groups.In, ...groups['No Response']]
  const metrics = [
    ['Confirmed In', groups.In.length], ['Out', groups.Out.length], ['No Response', groups['No Response'].length],
    ['Expected roster attendance', expected.length], ['Confirmed substitutes', substitutes.length],
    ['Unfilled spots', roster.length ? countUnfilled(expected, substitutes) : 'Unavailable'],
  ]
  return <details className={'card captain-game' + (next ? ' captain-next' : '')}>
    <summary>
      <div className="captain-game-header">
        <div className="captain-game-opponent">{next && <span className="pill">Next game</span>}
          <strong><Opponent game={game} teamId={account.team.team_season_id} /></strong></div>
        <GameWhenWhere startTime={game.start_time} rink={game.rink_name} />
      </div>
      <dl className="captain-metrics">{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <span className="captain-disclosure"><span className="captain-closed">Show individual responses</span>
        <span className="captain-open">Hide individual responses</span></span>
    </summary>
    <div className="captain-game-body"><AttendanceSummary data={data} account={account} compact /></div>
  </details>
}

function Approval({ request, game, account }) {
  const { pending, run } = usePlayerActions()
  const [confirm, setConfirm] = useState(false)
  const trigger = useRef(null)
  function close() {
    setConfirm(false)
    trigger.current?.focus()
  }
  async function approve() {
    const saved = await run(async () => {
      if (!isCurrentCaptain(account) || !isUpcoming(game) || request.status !== 'Pending' ||
        !gameIncludesTeam(game, account.team.team_season_id) || game.season_id !== account.season.active.season_id) {
        throw new Error('Only pending requests for upcoming games can be approved by a current captain.')
      }
      await authorizeSubstituteRequest(request.request_id)
    }, 'Substitute request approved. The 12-hour free-agent priority period has started.')
    if (saved) close()
  }
  return <>
    <div className="actions"><button className="primary" type="button" ref={trigger} disabled={pending || confirm}
      onClick={() => setConfirm(true)}>Approve request</button></div>
    {confirm && <ConfirmAction title="Approve substitute request?" label="Confirm approval" onConfirm={approve}
      onClose={close} pending={pending}>
      <p>Approval opens the request and begins the 12-hour free-agent priority period.</p>
    </ConfirmAction>}
  </>
}

function RequestCard({ request, game, account, historical, now }) {
  const priority = priorityEnds(request)
  return <article className="card panel captain-request">
    <div className="captain-request-title">
      <div><h4>{playerName(request.absentPlayer) || 'Absent player unavailable'}</h4>
        <p>{request.position_needed ?? 'Position unavailable'} needed</p></div>
      <StatusBadge value={request.status} />
    </div>
    <p className="report-footnote">{request.created_at
      ? <>Requested <time dateTime={request.created_at}>{gameTime(request.created_at)}</time></>
      : 'Request time unavailable'}</p>
    {request.status === 'Filled' && <p><strong>{playerName(request.substitutePlayer) || 'Substitute name unavailable'}</strong> is the confirmed replacement.</p>}
    {!historical && request.status === 'Open' && <p>{priority == null ? 'Free-agent priority timing is unavailable.'
      : priority > now ? 'Free-agent priority until ' + gameTime(priority) + '.'
        : 'Open to all eligible players.'}</p>}
    {!historical && request.status === 'Pending' && <Approval request={request} game={game} account={account} />}
  </article>
}

function RequestsByGame({ games, requests, account, now, historical = false }) {
  return games.map(game => {
    const rows = requests.filter(request => request.game_id === game.game_id)
    if (!rows.length) return null
    return <section className="section captain-request-group" key={game.game_id}>
      <div className="captain-game-header">
        <h3><Opponent game={game} teamId={account.team.team_season_id} /></h3>
        <GameWhenWhere startTime={game.start_time} rink={game.rink_name} />
      </div>
      <div className="substitute-list">{rows.map(request => <RequestCard key={request.request_id}
        request={request} game={game} account={account} now={now} historical={historical} />)}</div>
    </section>
  })
}

function GameManagement({ games, account, now }) {
  const awaiting = games.filter(game => (game.home_score == null || game.away_score == null) &&
    (game.status === 'Completed' || (game.status === 'Scheduled' && Date.parse(game.start_time) + hour <= now)))
  const awaitingIds = new Set(awaiting.map(game => game.game_id))
  const completed = games.filter(game => game.status === 'Completed' && !awaitingIds.has(game.game_id)).reverse()

  function entries(rows, showScore) {
    return <ul className="records captain-results">{rows.map(game => <li key={game.game_id}>
      <div><strong><Opponent game={game} teamId={account.team.team_season_id} /></strong>
        {showScore && <p>Final score (home–away) {game.home_score}–{game.away_score}</p>}</div>
      <GameWhenWhere startTime={game.start_time} rink={game.rink_name} />
    </li>)}</ul>
  }
  return <section className="card panel">
    <h2>Game management</h2>
    <div><h3>Awaiting score entry</h3>
      {awaiting.length ? entries(awaiting, false) : <p>No games awaiting score entry.</p>}
    </div>
    <details className="report-legend">
      <summary>Completed games <span className="pill">{completed.length}</span></summary>
      {completed.length ? entries(completed, true) : <p>No scored games yet.</p>}
    </details>
    <p className="report-footnote">Score and player statistics entry are planned for Phase 4.3.</p>
  </section>
}

function CaptainContent({ account, data, now }) {
  const games = [...data.games].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time) || a.game_id - b.game_id)
  const upcoming = games.filter(game => isUpcoming(game, now))
  const upcomingIds = new Set(upcoming.map(game => game.game_id))
  const upcomingRequests = data.requests.filter(row => upcomingIds.has(row.game_id))
  const pending = upcomingRequests.filter(row => row.status === 'Pending')
  const open = upcomingRequests.filter(row => row.status === 'Open')
  const filled = upcomingRequests.filter(row => row.status === 'Filled')
  const historical = data.requests.filter(row => !upcomingIds.has(row.game_id) || !['Pending', 'Open', 'Filled'].includes(row.status))
  const next = upcoming[0]
  const groupProps = { account, now }
  return <>
    <div className="captain-summary">
      <article className="card panel"><h2>Next scheduled game</h2>
        {next ? <><strong><Opponent game={next} teamId={account.team.team_season_id} /></strong>
          <GameWhenWhere startTime={next.start_time} rink={next.rink_name} /></> : <p>No upcoming games.</p>}</article>
      {[['Pending approval', pending.length], ['Awaiting a claim', open.length], ['Confirmed upcoming substitutes', filled.length]]
        .map(([label, value]) => <article className="card panel" key={label}><h2>{label}</h2><strong>{value}</strong></article>)}
    </div>
    <section className="section">
      <h2>Requires your attention</h2>
      <p>Pending substitute requests for your upcoming games.</p>
      {data.namesError && <p className="error" role="status">Some player names are unavailable. {data.namesError}</p>}
      {pending.length ? <RequestsByGame {...groupProps} games={upcoming} requests={pending} />
        : <div className="card panel"><p>No requests need approval.</p></div>}
    </section>
    <section className="section">
      <h2>Upcoming games and attendance</h2>
      {!upcoming.length && <p>No upcoming games to manage.</p>}
      {upcoming.map((game, index) => {
        const substitutes = filled.filter(row => row.game_id === game.game_id)
          .map(row => ({ ...row, player: row.substitutePlayer }))
        return <AttendanceGame key={game.game_id} game={game} account={account} next={index === 0}
          data={{ roster: data.roster, attendance: data.attendance.filter(row => row.game_id === game.game_id), substitutes }} />
      })}
    </section>
    <section className="section">
      <h2>Substitute request status</h2>
      <details className="card panel report-legend captain-monitor" open>
        <summary>Open — awaiting a substitute <span className="pill">{open.length}</span></summary>
        {open.length ? <RequestsByGame {...groupProps} games={upcoming} requests={open} /> : <p>No open requests.</p>}
      </details>
      <details className="card panel report-legend captain-monitor" open>
        <summary>Filled — substitute confirmed <span className="pill">{filled.length}</span></summary>
        {filled.length ? <RequestsByGame {...groupProps} games={upcoming} requests={filled} /> : <p>No filled upcoming requests.</p>}
      </details>
      <details className="card panel report-legend captain-monitor">
        <summary>Historical requests <span className="pill">{historical.length}</span></summary>
        {historical.length ? <RequestsByGame {...groupProps} games={games} requests={historical} historical />
          : <p>No historical requests.</p>}
      </details>
    </section>
    <GameManagement games={games} account={account} now={now} />
  </>
}

export function CaptainDashboard({ account }) {
  const { now, revision } = usePlayerActions()
  const stamp = now ?? Date.now()
  const authorized = isCurrentCaptain(account, stamp)
  const load = useCallback(() => loadCaptainDashboard(account), [account])
  const result = useReport(load, authorized, revision)
  if (!authorized) return <StateCard title="Page access restricted"><p>Captain access is required for the current season.</p></StateCard>
  return <>
    <div className="page-heading"><h1>Captain Dashboard</h1>
      <p>{account.team.team?.team_name ?? 'Current team'} · {seasonName(account.season.active)}</p></div>
    <ReportState result={result} subject="captain dashboard">
      {result.data && <CaptainContent account={account} data={result.data} now={stamp} />}
    </ReportState>
  </>
}
