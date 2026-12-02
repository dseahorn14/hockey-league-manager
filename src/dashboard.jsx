import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, ClipboardList, MapPin, Trophy, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { loadDashboard } from './data'
import { StateCard } from './auth'
import { gameTime } from './league'
import { Attendance } from './attendance'
import { RegistrationSummary } from './registration'
import { usePlayerActions } from './player-actions'
import { canEditAttendance } from './player-rules'

export const playerName = player => player ? [player.first_name, player.last_name].filter(Boolean).join(' ') : null
export const seasonName = season => season ? [season.name, season.year].join(' ') : null

function Metric({ label, value, icon: Icon }) {
  return <article className="card metric">
    <span className="feature-icon"><Icon size={19} /></span>
    <span>{label}</span><strong>{value ?? 'Unavailable'}</strong>
  </article>
}

function QuickLinks({ items }) {
  return <div className="quick-links">{items.map(([path, label]) =>
    <Link key={path} to={path}>{label}<ArrowUpRight size={16} /></Link>)}</div>
}

function AttendanceDetails({ account, game }) {
  const [open, setOpen] = useState(false)
  const { now } = usePlayerActions()
  if (!canEditAttendance(account, game, now ?? Date.now())) return null
  return <details className="report-legend" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Manage attendance and view team responses</summary>
    {open && <Attendance account={account} game={game} />}
  </details>
}

function TeamOverview({ account, data }) {
  const { next, opponent, rink, attendance, standing } = data
  const rank = standing?.rank ?? standing?.standing_rank
  const team = account.team.team
  return <section className="section">
    <h2>My team</h2>
    <div className="metrics">
      <Metric label="Upcoming team games" value={data.upcoming} icon={CalendarDays} />
      <Metric label="Regular-season standing" value={rank != null ? '#' + rank : standing?.points != null ? standing.points + ' pts' : null} icon={Trophy} />
    </div>
    {standing?.error && <p className="error" role="alert">{standing.error}</p>}
    <article className="card panel">
      <h3>Next game</h3>
      {next ? <>
        <p className="matchup">
          <span><i className="team-color" style={{ backgroundColor: team?.team_color }} />{team?.team_name ?? 'Team unavailable'}</span>
          <small>vs</small>
          <span><i className="team-color" style={{ backgroundColor: opponent?.team_color }} />{opponent?.team_name ?? 'Opponent unavailable'}</span>
        </p>
        <div className="game-details">
          <span><CalendarDays size={17} />{gameTime(next.start_time)}</span>
          <span><MapPin size={17} />{rink?.name ?? 'Rink unavailable'}</span>
          <span><ClipboardList size={17} />Attendance <b>{attendance?.response ?? 'No Response'}</b></span>
        </div>
        <AttendanceDetails account={account} game={next} />
      </> : <p>No upcoming scheduled games for your team.</p>}
      <QuickLinks items={[[ '/my-team', 'My Team' ], [ '/schedule', 'Schedule' ], [ '/standings', 'Standings' ],
        ...(account.roles.includes('Captain') ? [['/captain', 'Captain Dashboard']] : [])]} />
    </article>
  </section>
}

function PreviewGame({ game, request, distinguish }) {
  const opponentSide = request?.teamSide === 'home' ? 'away' : 'home'
  const team = request?.teamSide ? game[request.teamSide + '_team_name'] : game.home_team_name
  const opponent = request?.teamSide ? game[opponentSide + '_team_name'] : game.away_team_name
  return <li className="preview-game">
    <div>
      <strong>{team ?? 'Team unavailable'} <span>vs</span> {opponent ?? 'Opponent unavailable'}</strong>
      {request && <span>{request.position_needed ?? 'Position unavailable'}{request.teamSide && team ? ' needed by ' + team : ''}{distinguish && ' · Request #' + request.request_id}</span>}
    </div>
    <div><span>{gameTime(game.start_time)}</span><span>{game.rink_name ?? 'Rink unavailable'}</span></div>
  </li>
}

function Substitutes({ data, registration, position }) {
  const lists = [
    ['Open requests for my position', data.openings, position
      ? 'No upcoming open requests for your registered position are visible.'
      : 'A registered position is needed to match open requests.'],
    ['My confirmed assignments', data.assignments, 'You have no upcoming confirmed assignments.'],
  ]
  return <section className="section">
    <h2>Free agent activity</h2>
    <p>Registration <span className="pill">{registration.approval_status}</span></p>
    <div className="columns substitute-columns">
      {lists.map(([title, items, empty]) => <article className="card panel" key={title}>
        <h3>{title}</h3>
        {items.length ? <ul className="records preview-list">{items.map(item =>
          <PreviewGame key={item.request_id} game={item.game} request={item}
            distinguish={items.some(other => other !== item && other.game_id === item.game_id &&
              other.position_needed === item.position_needed && other.teamSide === item.teamSide)} />)}</ul> : <p>{empty}</p>}
      </article>)}
    </div>
    {data.openings.length > 0 && <p className="report-footnote">Open requests match your position. Scheduling and other eligibility rules still apply.</p>}
    {data.detailError && <p className="error" role="alert">Game details unavailable: {data.detailError}</p>}
    {data.membershipError && <p className="error" role="alert">Requesting team unavailable: {data.membershipError}</p>}
    <QuickLinks items={[[ '/substitutes', 'View All in Substitute Hub' ]]} />
  </section>
}

function Management({ data }) {
  return <section className="section">
    <h2>League overview</h2>
    <div className="metrics">
      <Metric label="Active teams" value={data.teams} icon={Users} />
      <Metric label="Upcoming league games" value={data.upcoming} icon={CalendarDays} />
      <Metric label="Pending substitute requests" value={data.requests} icon={ClipboardList} />
      <Metric label="Pending free agent applications" value={data.registrations} icon={ClipboardList} />
    </div>
    <article className="card panel">
      <h3>Next league games</h3>
      {data.nextGames?.error ? <p className="error" role="alert">{data.nextGames.error}</p>
        : data.nextGames?.length ? <ul className="records preview-list">{data.nextGames.map(game => <PreviewGame key={game.game_id} game={game} />)}</ul>
          : <p>{data.upcoming ? 'No upcoming game details are visible.' : 'No upcoming league games.'}</p>}
      <QuickLinks items={[[ '/commissioner', 'Commissioner Dashboard' ], [ '/schedule', 'Schedule' ]]} />
    </article>
  </section>
}

export function Dashboard({ account, loader = loadDashboard }) {
  const [state, setState] = useState({ pending: true })
  const [attempt, setAttempt] = useState(0)
  const { revision } = usePlayerActions()
  useEffect(() => {
    let current = true
    loader(account).then(
      data => { if (current) setState({ data }) },
      error => { if (current) setState({ error: error.message }) },
    )
    return () => { current = false }
  }, [account, loader, attempt, revision])
  const commissioner = account.roles.includes('Commissioner')
  return <>
    <div className="page-heading">
      <p className="eyebrow">League dashboard</p>
      <h1>{commissioner ? 'Commissioner Dashboard' : playerName(account.player) ? 'Welcome, ' + playerName(account.player) : 'Home'}</h1>
      <p>{account.team?.team?.team_name && account.team.team.team_name + ' · '}
        {account.season.active ? seasonName(account.season.active) : 'No active season'}
      </p>
    </div>
    {state.pending && <StateCard title="Loading dashboard" loading />}
    {state.error && <StateCard title="Dashboard data unavailable" error>
      <p>{state.error}</p>
      <button className="secondary" onClick={() => {
        setState({ pending: true })
        setAttempt(value => value + 1)
      }}>Try again</button>
    </StateCard>}
    {state.data && <>
      {state.data.team && <TeamOverview account={account} data={state.data.team} />}
      {state.data.substitutes && <Substitutes data={state.data.substitutes} registration={account.registration} position={account.player?.position} />}
      {state.data.management && <Management data={state.data.management} />}
      {!account.season.active && <StateCard title="Between seasons">
        <p>{account.season.browsing ? 'Latest browsing season is ' + seasonName(account.season.browsing) + '.' : 'No league seasons are visible.'}</p>
        <QuickLinks items={[[ '/schedule', 'Schedule' ], [ '/profile', 'My Profile' ]]} />
      </StateCard>}
      {account.season.active && !(commissioner && account.playerId == null) && !state.data.team && !state.data.substitutes && <StateCard title="Player activity">
        <p>{account.playerId == null ? 'Your account has no linked player profile.' : 'You have no active roster assignment or approved free agent registration.'}</p>
        {account.playerId != null && <RegistrationSummary account={account} />}
        <QuickLinks items={[[ '/schedule', 'Schedule' ], [ '/profile', 'My Profile' ]]} />
      </StateCard>}
    </>}
  </>
}
