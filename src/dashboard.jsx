import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, ClipboardList, MapPin, Trophy, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { loadDashboard } from './data'
import { StateCard } from './auth'
import { gameTime } from './league'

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
          <span><ClipboardList size={17} />Attendance <b>{attendance?.response ?? 'Unavailable'}</b></span>
        </div>
      </> : <p>No upcoming scheduled games for your team.</p>}
      <QuickLinks items={[[ '/my-team', 'My Team' ], [ '/schedule', 'Schedule' ], [ '/standings', 'Standings' ],
        ...(account.roles.includes('Captain') ? [['/captain', 'Captain Dashboard']] : [])]} />
    </article>
  </section>
}

function Substitutes({ data, registration }) {
  return <section className="section">
    <h2>Free agent activity</h2>
    <p>Registration <span className="pill">{registration.approval_status}</span></p>
    <div className="columns">
      {[['Open substitute requests', data.openings], ['Confirmed assignments', data.assignments]].map(([title, items]) =>
        <article className="card panel" key={title}>
          <h3>{title}</h3>
          {items.length ? <ul className="records">{items.map(item => <li key={item.request_id}>
            <strong>{item.position_needed ?? 'Position unavailable'}</strong>
            <span>{gameTime(item.game.start_time)}</span>
          </li>)}</ul> : <p>No upcoming records are visible.</p>}
        </article>)}
    </div>
    <QuickLinks items={[[ '/substitutes', 'Substitute Hub' ], [ '/schedule', 'Schedule' ]]} />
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
    <QuickLinks items={[[ '/commissioner', 'Commissioner Dashboard' ], [ '/schedule', 'Schedule' ]]} />
  </section>
}

export function Dashboard({ account, loader = loadDashboard }) {
  const [state, setState] = useState({ pending: true })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    loader(account).then(
      data => { if (current) setState({ data }) },
      error => { if (current) setState({ error: error.message }) },
    )
    return () => { current = false }
  }, [account, loader, attempt])
  return <>
    <div className="page-heading">
      <p className="eyebrow">League dashboard</p>
      <h1>{playerName(account.player) ? 'Welcome, ' + playerName(account.player) : 'Home'}</h1>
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
      {state.data.substitutes && <Substitutes data={state.data.substitutes} registration={account.registration} />}
      {state.data.management && <Management data={state.data.management} />}
      {!account.season.active && <StateCard title="Between seasons">
        <p>{account.season.browsing ? 'Latest browsing season is ' + seasonName(account.season.browsing) + '.' : 'No league seasons are visible.'}</p>
        <QuickLinks items={[[ '/schedule', 'Schedule' ], [ '/profile', 'My Profile' ]]} />
      </StateCard>}
      {account.season.active && !state.data.team && !state.data.substitutes && <StateCard title="Player activity">
        <p>{account.playerId == null ? 'Your account has no linked player profile.' : 'You have no active roster assignment or approved free agent registration.'}</p>
        {account.registration && <p>Free agent registration <span className="pill">{account.registration.approval_status}</span></p>}
        <QuickLinks items={[[ '/schedule', 'Schedule' ], [ '/profile', 'My Profile' ]]} />
      </StateCard>}
    </>}
  </>
}
