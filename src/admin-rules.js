import { denverDate, zone } from './league'
import { hour, isCurrentCaptain } from './player-rules'
import { gameIncludesTeam } from './reports'
import { calendarDateError, parseCalendarDate, parseClockTime } from './date-input'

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

const mountainOffset = new Intl.DateTimeFormat('en-US', {
  timeZone: zone, timeZoneName: 'longOffset',
})

export function mountainTimestamp(date, time) {
  const day = parseCalendarDate(date)
  const clock = parseClockTime(time)
  if (day == null || clock == null) return null

  const wall = day + clock
  let instant = wall
  // Resolve the offset at the candidate instant. If a DST jump skips this
  // wall time, the offsets won't agree and the time is rejected.
  for (let step = 0; step < 3; step += 1) {
    const text = mountainOffset.formatToParts(instant).find(part => part.type === 'timeZoneName')?.value
    const offset = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text)
    if (!offset) return null
    const [, sign, hours, minutes, seconds = '0'] = offset
    const millis = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000
    const candidate = wall - (sign === '-' ? -millis : millis)
    if (candidate === instant) return new Date(instant).toISOString()
    instant = candidate
  }
  return null
}

export function schedulingDateError(date, season, now = Date.now()) {
  const error = calendarDateError(date, { min: season.start_date, max: season.end_date, label: 'game date' })
  if (error) return error
  if (new Date(parseCalendarDate(date)).getUTCDay() !== 6) return 'Games must be scheduled on a Saturday.'
  if (date < denverDate(new Date(now))) return 'Choose a future game date within the selected season.'
  return null
}

export function schedulingTimeError(time, date, now = Date.now()) {
  if (!time) return 'Enter the Mountain Time start.'
  if (parseClockTime(time) == null) return 'Enter a valid Mountain Time start.'
  if (time < '10:30' || time > '23:00') return 'Choose a start between 10:30 AM and 11:00 PM Mountain Time.'
  if (!date) return null
  const start = mountainTimestamp(date, time)
  if (!start) return 'Choose a valid Mountain Time start for this date.'
  if (Date.parse(start) <= now) return 'Choose a start time in the future.'
  return null
}

export function postseasonPairings(games, standings, teams) {
  const active = new Set(teams.filter(team => team.active).map(team => team.team_season_id))
  const regular = games.filter(game => game.game_type === 'Regular' && game.status !== 'Canceled')
  const ordered = [...standings].sort((a, b) => a.standing_rank - b.standing_rank)
  if (active.size !== 10 || regular.length !== 45 || ordered.length !== 10 ||
      new Set(ordered.map(row => row.team_season_id)).size !== 10 ||
      ordered.some((row, i) => !active.has(row.team_season_id) || Number(row.standing_rank) !== i + 1)) return []

  const matchups = new Set()
  for (const game of regular) {
    const { home_team_season_id: home, away_team_season_id: away } = game
    if (game.status !== 'Completed' || home === away || !active.has(home) || !active.has(away)) return []
    matchups.add([home, away].sort().join(':'))
  }
  // Forty-five distinct pairs among ten teams means each team played all nine opponents.
  if (matchups.size !== 45) return []
  return ordered.filter((_, i) => i % 2 === 0).map((home, i) => [home, ordered[i * 2 + 1]])
}

export function schedulingError(draft, season, teams, games, now = Date.now()) {
  const { date, time, home, away, rink, type } = draft
  const error = schedulingDateError(date, season, now) ?? schedulingTimeError(time, date, now)
  if (error) return error
  const start = mountainTimestamp(date, time)
  const active = new Set(teams.filter(team => team.active).map(team => String(team.team_season_id)))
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
