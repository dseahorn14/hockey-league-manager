import { useCallback, useState } from 'react'
import { playerName, seasonName } from './dashboard'
import { loadMyTeam, loadMyTeams } from './player-data'
import { isUpcoming } from './player-rules'
import { usePlayerActions } from './player-actions'
import { ReportState, SeasonSelect, TeamLabel, useReport, useSeasonChoice } from './report-ui'
import { formatNumber } from './reports'
import { GameCard } from './schedule'
import { GameWhenWhere } from './game-when-where'

function Roster({ roster, captainId, playerId, historical }) {
  const groups = [['Skaters', 'Skater', 15], ['Goalies', 'Goalie', 1], ['Position unavailable', null, null]]
  return <section className="card panel">
    <h2>{historical ? 'Season roster' : 'Active roster'} <span className="pill">{roster.length}</span></h2>
    {groups.map(([title, position, maximum]) => {
      const members = roster.filter(row => position == null
        ? !['Skater', 'Goalie'].includes(row.player?.position)
        : row.player?.position === position)
        .sort((a, b) => (playerName(a.player) ?? '').localeCompare(playerName(b.player) ?? ''))
      if (!position && !members.length) return null
      return <div key={title}>
        <h3>{title} <small>{members.length}{maximum && ' / ' + maximum}</small></h3>
        {members.length ? <ul className="roster-list" role="list">{members.map(row =>
          <li key={row.player_id}>
            <strong title={playerName(row.player) || undefined}>{playerName(row.player) || 'Player name unavailable'}</strong>
            {row.player_id === captainId && <span className="roster-marker" title="Captain">
              <span aria-hidden="true">C</span><span className="sr-only">Captain</span>
            </span>}
            {row.player_id === playerId && <span className="roster-marker">You</span>}
          </li>)}</ul> : <p>No players visible.</p>}
      </div>
    })}
  </section>
}

function PostseasonPlaceholder({ team }) {
  return <article className="card schedule-game postseason-placeholder" aria-label="Postseason matchup pending">
    <div className="game-card-main">
      <div className="game-meta"><GameWhenWhere pending /></div>
      <div className="report-matchup">
        <strong><TeamLabel name={team.team?.team_name} color={team.team?.team_color} /></strong>
        <p>Opponent TBD</p>
      </div>
      <div className="game-state"><span className="status-label">Awaiting matchup</span><span>Postseason</span></div>
    </div>
    <p className="postseason-note">Final regular-season standings determine the matchup.</p>
  </article>
}

function TeamDetails({ team, season, account }) {
  const { now } = usePlayerActions()
  const load = useCallback(() => loadMyTeam(team, season.season_id), [team, season.season_id])
  const result = useReport(load)
  const [expanded, setExpanded] = useState(null)
  if (!result.data) return <ReportState result={result} subject="team details" />
  const { roster, standing, games, captain } = result.data
  const historical = season.season_id !== account.season.active?.season_id
  const ordered = [...games].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time) || a.game_id - b.game_id)
  const upcoming = ordered.filter(game => isUpcoming(game, now ?? Date.now()))
  const hasPostseason = games.some(game => game.game_type === 'Postseason' && game.status !== 'Canceled')
  const completed = ordered.filter(game => game.status === 'Completed')
  const results = historical ? completed : completed.slice(-5)
  function gameCard(game) {
    return <GameCard key={game.game_id} game={game} account={historical ? undefined : account} roster={roster} expanded={expanded === game.game_id}
      onToggle={() => setExpanded(current => current === game.game_id ? null : game.game_id)} />
  }
  return <>
    <section className="card panel team-overview">
      <div className="team-overview-heading">
        <h2><TeamLabel name={team.team?.team_name} color={team.team?.team_color} /></h2>
        <p><strong>{seasonName(season)}</strong><span className="pill">Captain</span>{playerName(captain) || 'Unavailable'}</p>
      </div>
      <dl className="standing-metrics">
        {[['Regular-season rank', standing?.standing_rank], ['Games played', standing?.games_played],
          ['Wins', standing?.wins], ['Losses', standing?.losses], ['Ties', standing?.ties],
          ['Points', standing?.points]].map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{formatNumber(value)}</dd></div>)}
      </dl>
    </section>
    <Roster roster={roster} playerId={account.playerId} captainId={team.captain_id} historical={historical} />
    {!historical && <section className="section">
      <h2>Upcoming team games</h2>
      {upcoming.map(gameCard)}
      {!hasPostseason && <PostseasonPlaceholder team={team} />}
      {hasPostseason && !upcoming.length && <p>No upcoming team games.</p>}
    </section>}
    <section className="section">
      <h2>{historical ? 'Completed team games' : 'Recent completed games'}</h2>
      {results.length ? results.map(gameCard) : <p>No completed team games are visible.</p>}
    </section>
  </>
}

function TeamsForSeason({ account, season }) {
  const load = useCallback(() => loadMyTeams(account, season.season_id), [account, season.season_id])
  const result = useReport(load)
  const [selected, setSelected] = useState('')
  const team = result.data?.find(row => String(row.team_season_id) === selected) ?? result.data?.[0]
  return <ReportState result={result} subject="your teams">
    {result.data?.length > 1 && <label className="report-field">Team
      <select value={team.team_season_id} onChange={event => setSelected(event.target.value)}>
        {result.data.map(row => <option key={row.team_season_id} value={row.team_season_id}>
          {row.team?.team_name ?? 'Team unavailable'}
        </option>)}
      </select>
    </label>}
    {team ? <TeamDetails key={team.team_season_id} team={team} season={season} account={account} />
      : <div className="card panel"><p>No team memberships are visible for this season.</p></div>}
  </ReportState>
}

export function MyTeam({ account }) {
  const choice = useSeasonChoice(account.season)
  return <>
    <div className="page-heading report-heading">
      <div><h1>My Team</h1><p>Roster, standings, and games by season.</p></div>
      <SeasonSelect season={account.season} choice={choice} />
    </div>
    {choice.value && <TeamsForSeason key={choice.value.season_id} account={account} season={choice.value} />}
  </>
}
