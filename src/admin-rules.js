import { denverDate, zone } from './league'
import { hour, isCurrentCaptain } from './player-rules'
import { gameIncludesTeam } from './reports'

export const isCommissioner = account => Boolean(account?.roles.includes('Commissioner'))
export const isEditableSeason = (season, date = denverDate()) => Boolean(season?.end_date && season.end_date >= date)

export function canManageGame(account, game, teamId, now = Date.now()) {
  if (!game || (teamId != null && !gameIncludesTeam(game, teamId))) return false
  if (isCommissioner(account)) return true
  return isCurrentCaptain(account, now) && game.season_id === account.season.active.season_id &&
    gameIncludesTeam(game, account.team.team_season_id) && (teamId == null || teamId === account.team.team_season_id)
}

export const nonnegativeInteger = value => /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value))

export function scoreError(game, home, away, now = Date.now()) {
  if (!['Scheduled', 'Completed'].includes(game.status)) return 'Only scheduled or completed games can receive scores.'
  const start = Date.parse(game.start_time)
  if (!Number.isFinite(start) || start + hour > now) return 'Wait until the one-hour game slot ends.'
  if (![home, away].every(nonnegativeInteger)) return 'Enter two nonnegative whole-number scores.'
  if (game.game_type === 'Postseason' && Number(home) === Number(away)) return 'A postseason game needs a winner.'
  return null
}

const localClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function mountainTimestamp(date, time) {
  const input = date + 'T' + time + ':00'
  const wall = Date.parse(input + 'Z')
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(input) || !Number.isFinite(wall)) return null
  let instant = wall
  for (let step = 0; step < 3; step += 1) {
    const actual = localClock.format(instant).replace(' ', 'T')
    if (actual === input) return new Date(instant).toISOString()
    instant += wall - Date.parse(actual + 'Z')
  }
  return null
}

export function postseasonPairings(games, standings) {
  const regular = games.filter(game => game.game_type === 'Regular')
  const ordered = [...standings].sort((a, b) => a.standing_rank - b.standing_rank)
  if (!regular.length || regular.some(game => game.status !== 'Completed') || ordered.length !== 10 ||
      ordered.some((row, i) => Number(row.standing_rank) !== i + 1)) return []
  return ordered.filter((_, i) => i % 2 === 0).map((home, i) => [home, ordered[i * 2 + 1]])
}

export function schedulingError(draft, season, teams, games, now = Date.now()) {
  const { date, time, home, away, rink, type } = draft
  const start = mountainTimestamp(date, time)
  const active = new Set(teams.filter(team => team.active).map(team => String(team.team_season_id)))
  if (!start || new Date(date + 'T12:00:00Z').getUTCDay() !== 6 || time < '10:30' || time > '23:00') {
    return 'Choose a Saturday start between 10:30 AM and 11:00 PM Mountain Time.'
  }
  if (date < season.start_date || date > season.end_date || Date.parse(start) <= now) {
    return 'Choose a future game date within the selected season.'
  }
  if (!rink || home === away || !active.has(home) || !active.has(away)) return 'Choose a rink and two different active teams.'
  const relevant = games.filter(game => game.status !== 'Canceled')
  if (type === 'Postseason' && relevant.some(game => game.game_type === 'Postseason' &&
    (gameIncludesTeam(game, home) || gameIncludesTeam(game, away)))) return 'One of these teams already has a postseason game.'
  if (relevant.some(game => Math.abs(Date.parse(game.start_time) - Date.parse(start)) < hour &&
    (String(game.rink_id) === rink || gameIncludesTeam(game, home) || gameIncludesTeam(game, away)))) {
    return 'This time overlaps another game for the rink or one of the teams.'
  }
  return null
}

export function scoreReconciliation(game, recorded, teamId) {
  const official = game.home_team_season_id === teamId ? game.home_score : game.away_score
  const goals = recorded.filter(row => row.team_season_id === teamId).reduce((sum, row) => sum + Number(row.goals ?? 0), 0)
  return { official, goals, matches: official != null && Number(official) === goals }
}
