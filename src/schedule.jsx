import { useCallback, useId, useState } from 'react'
import { CalendarDays, ChevronDown, MapPin } from 'lucide-react'
import { gameTime, zone } from './league'
import { loadGameParticipation, loadSchedule } from './report-data'
import { formatNumber, scheduleGroups, scoreResult } from './reports'
import { ReportState, SeasonSelect, TableRegion, TeamLabel, useReport, useSeasonChoice } from './report-ui'

const gameDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full', timeZone: 'UTC',
})
const startTime = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: zone,
})
const scheduleStatuses = ['Upcoming', 'Completed', 'Canceled', 'All']

function Filter({ label, value, onChange, options }) {
  return <label className="report-field">{label}
    <select value={value} onChange={event => onChange(event.target.value)}>
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>
}

function filterOptions(entries) {
  return [...new Map(entries.filter(([id]) => id != null))]
    .sort((a, b) => (a[1] ?? '').localeCompare(b[1] ?? ''))
    .map(([id, name]) => [String(id), name ?? 'Name unavailable'])
}

function ParticipationTable({ title, rows }) {
  return <section className="section">
    <h4>{title}</h4>
    {rows.length ? <TableRegion label={title + ' player statistics'}>
      <table className="report-table">
        <thead><tr>{['Player', 'Position', 'G', 'A', 'PIM', 'Saves', 'Shots against'].map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.player_id}>
          <th scope="row">{row.player ? [row.player.first_name, row.player.last_name].filter(Boolean).join(' ') : 'Player name unavailable'}
            {row.is_sub && <span className="row-note">Substitute</span>}</th>
          <td>{row.position_played ?? row.player?.position ?? '—'}</td>
          {[row.goals, row.assists, row.penalty_minutes, row.saves, row.shots_against].map((value, index) =>
            <td key={index}>{formatNumber(value)}</td>)}
        </tr>)}</tbody>
      </table>
    </TableRegion> : <p>No player statistics are visible for this team.</p>}
  </section>
}

function GameDetails({ game }) {
  const load = useCallback(() => loadGameParticipation(game.game_id), [game.game_id])
  const result = useReport(load, game.status === 'Completed')
  return <div className="game-panel">
    <p>{gameTime(game.start_time)} · {game.rink_name ?? 'Rink unavailable'}</p>
    {game.rink_address && <p>{game.rink_address}</p>}
    {game.status === 'Completed' && <ReportState result={result} subject="game statistics">
      {result.data && <>
        <ParticipationTable title={game.home_team_name ?? 'Home team'}
          rows={result.data.filter(row => row.team_season_id === game.home_team_season_id)} />
        <ParticipationTable title={game.away_team_name ?? 'Away team'}
          rows={result.data.filter(row => row.team_season_id === game.away_team_season_id)} />
      </>}
    </ReportState>}
  </div>
}

export function GameCard({ game, expanded, onToggle }) {
  const id = useId()
  const result = scoreResult(game)
  return <article className="card schedule-game">
    <div className="game-card-main">
      <div className="game-meta">
        <span><CalendarDays size={16} />{startTime.format(new Date(game.start_time))}</span>
        <span><MapPin size={16} />{game.rink_name ?? 'Rink unavailable'}</span>
      </div>
      <div className="report-matchup">
        {['home', 'away'].map(side => <div key={side} className={result?.winner === side ? 'winning-team' : undefined}>
          <TeamLabel name={game[side + '_team_name']} color={game[side + '_team_color']} />
          <span className="side-name">{side}</span>
          {result?.winner === side && <span className="winner-mark">Winner</span>}
          {result && <strong aria-label={side + ' final score'}>{game[side + '_score']}</strong>}
        </div>)}
      </div>
      <div className="game-state">
        <span className={'status-label ' + game.status.toLowerCase()}>{result?.tie ? 'Completed · Tie' : game.status}</span>
        <span>{game.game_type}</span>
        {game.status === 'Completed' && !result && <span>Final score unavailable</span>}
      </div>
      <button className="secondary game-detail-toggle" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
        onClick={onToggle}>Details <ChevronDown size={16} /></button>
    </div>
    {expanded && <div id={id}><GameDetails game={game} /></div>}
  </article>
}

function SeasonSchedule({ account, seasonId, isCurrent }) {
  const defaults = { status: isCurrent ? 'Upcoming' : 'All', team: '', rink: '', type: '', mine: false }
  const [filters, setFilters] = useState(defaults)
  const [expanded, setExpanded] = useState(null)
  const load = useCallback(() => loadSchedule(seasonId, account), [seasonId, account])
  const result = useReport(load)
  const update = (key, value) => {
    setFilters(current => ({ ...current, [key]: value }))
    setExpanded(null)
  }
  const { games, myTeams, teams } = result.data ?? { games: [], myTeams: [], teams: [] }
  const teamOptions = filterOptions([
    ...games.flatMap(game => [[game.home_team_season_id, game.home_team_name], [game.away_team_season_id, game.away_team_name]]),
    ...teams.filter(row => row.team?.team_name).map(row => [row.team_season_id, row.team.team_name]),
  ])
  const rinks = filterOptions(games.map(game => [game.rink_id, game.rink_name]))
  const groups = scheduleGroups(games, filters, myTeams)
  return <ReportState result={result} subject="schedule">
    <div className="card report-filters">
      <Filter label="Status" value={filters.status} onChange={value => update('status', value)}
        options={scheduleStatuses.map(status => [status, status])} />
      <Filter label="Team" value={filters.team} onChange={value => update('team', value)}
        options={[[ '', 'All teams' ], ...teamOptions]} />
      <Filter label="Rink" value={filters.rink} onChange={value => update('rink', value)}
        options={[[ '', 'All rinks' ], ...rinks]} />
      <Filter label="Game type" value={filters.type} onChange={value => update('type', value)}
        options={[[ '', 'All game types' ], [ 'Regular', 'Regular season' ], [ 'Postseason', 'Postseason' ]]} />
      {myTeams.length > 0 && <label className="report-checkbox"><input type="checkbox" checked={filters.mine}
        onChange={event => update('mine', event.target.checked)} />My Team</label>}
      <button className="secondary" onClick={() => { setFilters(defaults); setExpanded(null) }}>Reset filters</button>
    </div>
    {groups.length ? groups.map(([date, rows]) => <section className="schedule-date" key={date}>
      <h2>{gameDate.format(new Date(date + 'T00:00:00Z'))}</h2>
      {rows.map(game => <GameCard key={game.game_id} game={game} expanded={expanded === game.game_id}
        onToggle={() => setExpanded(expanded === game.game_id ? null : game.game_id)} />)}
    </section>) : <div className="card panel"><p>{games.length ? 'No games match these filters.' : 'No games are visible for this season.'}</p></div>}
  </ReportState>
}

export function Schedule({ account }) {
  const choice = useSeasonChoice(account.season)
  const id = choice.value?.season_id
  return <>
    <div className="page-heading report-heading"><div><h1>Schedule</h1><p>Fixtures and results in Mountain Time.</p></div>
      <SeasonSelect season={account.season} choice={choice} /></div>
    {id == null ? <div className="card panel"><p>No seasons are available to browse.</p></div>
      : <SeasonSchedule key={id} seasonId={id} account={account} isCurrent={id === account.season.active?.season_id} />}
  </>
}
