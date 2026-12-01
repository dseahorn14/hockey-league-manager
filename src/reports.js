import { denverDate } from './league'

export const scheduleFields = [
  'game_id', 'season_id', 'start_time', 'rink_id', 'rink_name', 'rink_address', 'game_type', 'status',
  'home_team_season_id', 'home_team_name', 'home_team_color', 'away_team_season_id', 'away_team_name',
  'away_team_color', 'home_score', 'away_score',
].join(',')

export function gameIncludesTeam(game, teamId) {
  return [game.home_team_season_id, game.away_team_season_id].some(id => String(id) === String(teamId))
}

export function scheduleGroups(games, filters, myTeams, now = Date.now()) {
  const filtered = games.filter(game => {
    if (filters.status === 'Upcoming' && (game.status !== 'Scheduled' || Date.parse(game.start_time) < now)) return false
    if (['Completed', 'Canceled'].includes(filters.status) && game.status !== filters.status) return false
    if (filters.team && !gameIncludesTeam(game, filters.team)) return false
    if (filters.rink && String(game.rink_id) !== filters.rink) return false
    if (filters.type && game.game_type !== filters.type) return false
    return !filters.mine || myTeams.some(id => gameIncludesTeam(game, id))
  })
  const direction = filters.status === 'Completed' ? -1 : 1
  filtered.sort((a, b) => direction * (Date.parse(a.start_time) - Date.parse(b.start_time)) || a.game_id - b.game_id)
  const groups = new Map()
  for (const game of filtered) {
    const date = denverDate(new Date(game.start_time))
    if (!groups.has(date)) groups.set(date, [])
    groups.get(date).push(game)
  }
  return [...groups]
}

export function scoreResult(game) {
  if (game.status !== 'Completed' || game.home_score == null || game.away_score == null) return null
  if (game.home_score === game.away_score) return { tie: true }
  return { winner: game.home_score > game.away_score ? 'home' : 'away' }
}

export function orderStandings(rows) {
  return [...rows].sort((a, b) =>
    (a.standing_rank ?? Infinity) - (b.standing_rank ?? Infinity) || a.team_name.localeCompare(b.team_name))
}

export const statName = row => row.player_name || row.team_name ||
  [row.first_name, row.last_name].filter(Boolean).join(' ')

function reportNumber(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

export function formatNumber(value, digits = 0) {
  const numeric = reportNumber(value)
  return numeric == null ? '—' : new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(numeric)
}

export function reportPercent(value, numerator, denominator) {
  const stored = reportNumber(value)
  if (stored == null || !(denominator > 0)) return null
  if (stored > 1) return stored
  if (numerator == null) return stored === 0 ? 0 : null
  // Check both scales against the accompanying totals while retaining the view's precision.
  const expected = 100 * numerator / denominator
  return Math.abs(expected - stored) <= Math.abs(expected - 100 * stored) ? stored : 100 * stored
}

export const savePercent = row => reportPercent(row.save_percentage, row.saves, row.shots_against)

export const formatPercent = value => value == null ? '—' : formatNumber(value, 1) + '%'

export function statValue(row, key) {
  if (key === 'name') return statName(row)
  if (key === 'save_percentage') return savePercent(row)
  if (key === 'win_percentage') return reportPercent(row.win_percentage, row.wins, row.games_played)
  if (key === 'postseason_result') return row[key] || null
  return reportNumber(row[key])
}

function compareValues(a, b, direction) {
  if (a == null || b == null) return Number(a == null) - Number(b == null)
  const difference = typeof a === 'string' && typeof b === 'string'
    ? a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })
    : Number(a) - Number(b)
  return direction === 'asc' ? difference : -difference
}

export function sortStats(rows, { key, direction }, secondary = [], search = '', minGames = 0) {
  const term = search.trim().toLocaleLowerCase('en-US')
  return rows.filter(row => (!term || statName(row).toLocaleLowerCase('en-US').includes(term)) &&
    (!minGames || Number(row.games_played) >= minGames)).sort((a, b) =>
    compareValues(statValue(a, key), statValue(b, key), direction) ||
    secondary.reduce((result, field) => result || compareValues(statValue(a, field), statValue(b, field), 'desc'), 0) ||
    compareValues(statName(a), statName(b), 'asc') ||
    (a.player_id ?? a.team_season_id) - (b.player_id ?? b.team_season_id))
}

export function matchPosition(requests, position) {
  if (!position) return []
  return requests.filter(request => request.position_needed?.trim().toLowerCase() === position.trim().toLowerCase())
}
