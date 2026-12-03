import { useCallback, useRef, useState } from 'react'
import { StateCard } from './auth'
import { playerName, seasonName } from './dashboard'
import { formatGameDate, GameWhenWhere } from './game-when-where'
import { gameTime } from './league'
import { ConfirmAction, StatusBadge, usePlayerActions } from './player-actions'
import { loadCommissionerDashboard, reviewFreeAgentRegistration } from './player-data'
import { isUpcoming, priorityEnds, requestsByGameDate } from './player-rules'
import { formatRegistrationDate } from './registration'
import { ReportState, SeasonSelect, TeamLabel, useReport, useSeasonChoice } from './report-ui'
import { SubstituteApproval } from './substitute-approval'

import { RosterAdmin } from './roster-admin'
import { TeamSeasonAdmin } from './team-season-admin'
import { SchedulingAdmin } from './scheduling-admin'
import { AdminReports } from './admin-reports'

const tabs = [
  ['overview', 'Overview'],
  ['free-agents', 'Free Agents'],
  ['requests', 'Substitute Requests'],
  ['rosters', 'Players and Rosters'],
  ['seasons', 'Teams and Seasons'],
  ['scheduling', 'Game Scheduling'],
  ['reports', 'Reports'],
]

function ApplicationReview({ application, season, authorized }) {
  const { pending, run } = usePlayerActions()
  const [decision, setDecision] = useState(null)
  const trigger = useRef(null)
  const verb = decision === 'Approved' ? 'Approve' : 'Reject'
  const name = playerName(application.player) || 'Player name unavailable'
  function close() {
    setDecision(null)
    trigger.current?.focus()
  }
  async function confirm() {
    const saved = await run(async () => {
      if (!authorized || application.approval_status !== 'Pending' || application.season_id !== season.season_id) {
        throw new Error('Commissioner access and a pending application are required for review.')
      }
      await reviewFreeAgentRegistration(application.season_id, application.player_id, decision)
    }, 'Free-agent application ' + decision.toLowerCase() + '.')
    if (saved) close()
  }
  return <>
    <div className="actions">
      {[['Approved', 'Approve'], ['Rejected', 'Reject']].map(([value, label]) =>
        <button key={value} type="button" className={value === 'Approved' ? 'primary' : 'secondary'}
          disabled={pending || decision != null} onClick={event => { trigger.current = event.currentTarget; setDecision(value) }}>
          {label}</button>)}
    </div>
    {decision && <ConfirmAction title={verb + ' free-agent application?'} label={decision === 'Approved' ? 'Confirm approval' : 'Confirm rejection'}
      onConfirm={confirm} onClose={close} pending={pending}>
      <p>{verb} the application for {name} for {seasonName(season)}.</p>
    </ConfirmAction>}
  </>
}

function ApplicationCard({ application, season, authorized }) {
  const { player, approval_status: status, registration_date: applied, approval_date: reviewed } = application
  return <article className="card panel commissioner-record">
    <div className="substitute-card-header">
      <div><h3>{playerName(player) || 'Player Name Unavailable'}</h3><p>{player?.position ?? 'Position unavailable'}</p></div>
      <StatusBadge value={status} />
    </div>
    <p>{seasonName(season)} · {applied ? 'Applied ' + formatRegistrationDate(applied) : 'Application date unavailable'}</p>
    {status === 'Approved' && reviewed && <p>Approved {formatRegistrationDate(reviewed)}</p>}
    {status === 'Pending' && <ApplicationReview application={application} season={season} authorized={authorized} />}
  </article>
}

function FreeAgents({ applications, season, authorized }) {
  const pending = applications.filter(row => row.approval_status === 'Pending')
  const renderCard = application => <ApplicationCard key={application.player_id} application={application}
    season={season} authorized={authorized} />
  return <section className="section">
    <h2>Pending Applications <span className="pill">{pending.length}</span></h2>
    {pending.length ? <div className="substitute-list">{pending.map(renderCard)}</div>
      : <div className="card panel"><p>No applications need review.</p></div>}
    {['Approved', 'Rejected'].map(status => {
      const rows = applications.filter(row => row.approval_status === status)
      return <details key={status} className="card panel report-legend commissioner-history">
        <summary>{status} Applications <span className="pill">{rows.length}</span></summary>
        {rows.length ? <div className="substitute-list">{rows.map(renderCard)}</div> : <p>No {status.toLowerCase()} applications.</p>}
      </details>
    })}
  </section>
}

function CommissionerRequest({ request, active, authorized, now }) {
  const { game, teamSide: side } = request
  const other = side === 'home' ? 'away' : 'home'
  const priority = priorityEnds(request)
  return <article className="card panel commissioner-record">
    <div className="substitute-card-header">
      <div className="substitute-matchup">
        <h4><TeamLabel name={(side && game[side + '_team_name']) || 'Requesting Team Unavailable'}
          color={side ? game[side + '_team_color'] : undefined} /></h4>
        <p>{side ? 'vs. ' + (game[other + '_team_name'] ?? 'Opponent unavailable')
          : [game.home_team_name, game.away_team_name].filter(Boolean).join(' vs. ') || 'Game matchup unavailable'}</p>
      </div>
      <StatusBadge value={request.status} />
    </div>
    <GameWhenWhere startTime={game.start_time} rink={game.rink_name} />
    <dl className="request-facts">
      <div><dt>Absent player</dt><dd>{playerName(request.absentPlayer) || 'Unavailable'}</dd></div>
      <div><dt>Position needed</dt><dd>{request.position_needed ?? 'Unavailable'}</dd></div>
      {request.substitute_player_id != null && <div><dt>Replacement</dt><dd>{playerName(request.substitutePlayer) || 'Unavailable'}</dd></div>}
    </dl>
    {request.created_at && <small className="report-footnote">Requested {gameTime(request.created_at)}</small>}
    {active && request.status === 'Open' && <p>{priority == null ? 'Free-agent priority timing is unavailable.'
      : priority > now ? 'Free-agent priority until ' + gameTime(priority) + '.'
        : 'Open to all eligible players.'}</p>}
    {active && request.status === 'Pending' && <SubstituteApproval request={request} game={game} authorized={() => authorized} />}
  </article>
}

function RequestDays({ requests, active, authorized, now }) {
  return [...requestsByGameDate(requests)].map(([day, rows]) => <section key={day} className="section commissioner-request-day">
    <h3>{formatGameDate(rows[0].game.start_time)} <span className="pill">{rows.length}</span></h3>
    <div className="substitute-list">{rows.map(request => <CommissionerRequest key={request.request_id}
      request={request} active={active} authorized={authorized} now={now} />)}</div>
  </section>)
}

function SubstituteRequests({ requests, authorized, now }) {
  const live = requests.filter(row => isUpcoming(row.game, now))
  const history = requests.filter(row => !isUpcoming(row.game, now) || !['Pending', 'Open', 'Filled'].includes(row.status))
  const sections = [
    ['Pending', 'Pending Approval', 'No substitute requests need approval.'],
    ['Open', 'Open Requests', 'No upcoming open requests.'],
    ['Filled', 'Confirmed Replacements', 'No confirmed upcoming replacements.'],
  ]
  return <>
    {sections.map(([status, title, empty]) => {
      const rows = live.filter(row => row.status === status)
      return <section key={status} className="section"><h2>{title} <span className="pill">{rows.length}</span></h2>
        {rows.length ? <RequestDays requests={rows} active authorized={authorized} now={now} />
          : <div className="card panel"><p>{empty}</p></div>}
      </section>
    })}
    <details className="card panel report-legend commissioner-history">
      <summary>Historical Requests <span className="pill">{history.length}</span></summary>
      {history.length ? <RequestDays requests={history} authorized={authorized} now={now} />
        : <p>No historical requests.</p>}
    </details>
  </>
}

function Overview({ data, now, setTab }) {
  const upcomingGames = data.games.filter(game => isUpcoming(game, now)).length
  const upcomingRequests = data.requests.filter(request => isUpcoming(request.game, now))
  const pendingApps = data.applications.filter(row => row.approval_status === 'Pending').length
  const pendingRequests = upcomingRequests.filter(row => row.status === 'Pending').length
  const metrics = [
    ['Active Teams', data.activeTeams], ['Rostered Players', data.rosteredPlayers],
    ['Approved Free Agents', data.applications.filter(row => row.approval_status === 'Approved').length],
    ['Pending Free-Agent Applications', pendingApps], ['Upcoming Games', upcomingGames],
    ['Open Substitute Requests', upcomingRequests.filter(row => row.status === 'Open').length],
  ]
  return <>
    <section className="card panel commissioner-attention">
      <h2>Requires Your Attention</h2>
      <div className="actions">
        <button type="button" className="secondary" onClick={() => setTab('free-agents')}>Review applications <strong>{pendingApps}</strong></button>
        <button type="button" className="secondary" onClick={() => setTab('requests')}>Review substitute requests <strong>{pendingRequests}</strong></button>
      </div>
    </section>
    <div className="commissioner-summary">
      {metrics.map(([label, count]) => <article className="card panel" key={label}><h2>{label}</h2><strong>{count}</strong></article>)}
    </div>
  </>
}

export function CommissionerDashboard({ account }) {
  const { now, revision } = usePlayerActions()
  const stamp = now ?? Date.now()
  const [tab, setTab] = useState('overview')
  const [initialGame, setInitialGame] = useState(null)
  const choice = useSeasonChoice(account.season)
  const current = account.season.active
  const season = tab === 'overview' ? current ?? account.season.browsing : choice.value
  const seasonId = season?.season_id
  const authorized = account.roles.includes('Commissioner')
  const overviewWorkflow = ['overview', 'free-agents', 'requests'].includes(tab)
  const load = useCallback(() => loadCommissionerDashboard(account, seasonId), [account, seasonId])
  const result = useReport(load, authorized && seasonId != null && overviewWorkflow, revision)
  if (!authorized) return <StateCard title="Page access restricted"><p>Commissioner access is required.</p></StateCard>
  const data = result.data
  function openQueue(key) {
    choice.setSelected(String(seasonId))
    setTab(key)
  }
  return <>
    <div className="page-heading"><h1>Commissioner Dashboard</h1>
      <p>{season ? seasonName(season) : 'No season available'}{!current && season && ' · No active season'}</p></div>
    <nav className="report-tabs commissioner-nav" aria-label="Commissioner sections">
      {tabs.map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key}
        onClick={() => { setTab(key); setInitialGame(null) }}>{label}</button>)}
    </nav>
    {tab === 'rosters' && <RosterAdmin account={account} />}
    {tab === 'seasons' && <TeamSeasonAdmin account={account} />}
    {tab === 'scheduling' && <SchedulingAdmin account={account} initialGame={initialGame} />}
    {tab === 'reports' && <AdminReports account={account} openGame={game => { setInitialGame(game); setTab('scheduling') }} />}
    {overviewWorkflow && <>
      {tab !== 'overview' && <div className="commissioner-season"><SeasonSelect season={account.season} choice={choice} /></div>}
      {seasonId == null ? <StateCard title="No season available"><p>Season data is required for this report.</p></StateCard>
        : <ReportState result={result} subject="commissioner dashboard">
          {data?.namesError && tab !== 'overview' && <p className="error" role="status">Some player names are unavailable. {data.namesError}</p>}
          {data && tab === 'overview' && <Overview data={data} now={stamp} setTab={openQueue} />}
          {data && tab === 'free-agents' && <FreeAgents applications={data.applications} season={season} authorized={authorized} />}
          {data && tab === 'requests' && <SubstituteRequests requests={data.requests} authorized={authorized} now={stamp} />}
        </ReportState>}
    </>}
  </>
}
