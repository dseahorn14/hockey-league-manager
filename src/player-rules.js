import { denverDate } from './league'
import { gameIncludesTeam } from './reports'

export const hour = 60 * 60 * 1000
export const attendanceResponses = ['In', 'Out', 'No Response']

export function isUpcoming(game, now = Date.now()) {
  return game?.status === 'Scheduled' && Date.parse(game.start_time) > now
}

export function isCurrentCaptain(account, now = Date.now()) {
  const season = account?.season?.active
  if (!season || account?.playerId == null || account.team?.captain_id !== account.playerId ||
    !account.roles.includes('Captain')) return false
  const today = denverDate(new Date(now))
  return (!season.start_date || season.start_date <= today) && (!season.end_date || season.end_date >= today)
}

export function canEditAttendance(account, game, now) {
  const team = account?.team
  const active = account?.season.active
  return account?.playerId != null && team != null && active != null && game?.season_id === active.season_id &&
    gameIncludesTeam(game, team.team_season_id) && isUpcoming(game, now)
}

export function attendanceGroups(roster, attendance) {
  const responses = new Map(attendance.map(row => [row.player_id, row.response]))
  const groups = Object.fromEntries(attendanceResponses.map(response => [response, []]))
  for (const player of roster) {
    if (player.active !== true) continue
    const response = responses.get(player.player_id)
    groups[attendanceResponses.includes(response) ? response : 'No Response'].push(player)
  }
  return groups
}

export function priorityEnds(request) {
  const approved = Date.parse(request.approved_at)
  return Number.isFinite(approved) ? approved + 12 * hour : null
}

export function claimBlock(account, request, assignments, now = Date.now(), rosterGames = []) {
  const { game } = request
  const ownTeam = account.team?.team_season_id
  const approved = account.registration?.approval_status === 'Approved'
  if (request.status !== 'Open' || !isUpcoming(game, now)) return 'This opening is no longer upcoming or open.'
  if (account.playerId == null || game.season_id !== account.season.active?.season_id || (!approved && ownTeam == null)) {
    return 'An approved free agent registration or active roster membership is required for this season.'
  }
  if (account.player?.position !== request.position_needed) return 'Your registered position does not match.'
  if (request.absent_player_id === account.playerId) return 'You cannot substitute for yourself.'
  if (ownTeam != null && gameIncludesTeam(game, ownTeam)) return 'This game involves your own team.'
  if (!approved && priorityEnds(request) > now) return 'Free agents have priority for this opening.'
  if (assignments.some(assignment => assignment.game_id === request.game_id)) return 'You already have an assignment for this game.'
  if (assignments.some(assignment => isUpcoming(assignment.game, now) &&
    Math.abs(Date.parse(assignment.game.start_time) - Date.parse(game.start_time)) < hour)) {
    return 'This game overlaps one of your visible assignments.'
  }
  if (ownTeam != null && rosterGames.some(rosterGame => rosterGame.status === 'Scheduled' &&
    gameIncludesTeam(rosterGame, ownTeam) &&
    Math.abs(Date.parse(rosterGame.start_time) - Date.parse(game.start_time)) < hour)) {
    return 'This game overlaps a scheduled game for your rostered team.'
  }
  return null
}

export function filterOpenings(requests, filters) {
  return requests.filter(request =>
    (!filters.position || filters.position === request.position_needed) &&
    (!filters.date || filters.date === denverDate(new Date(request.game.start_time))) &&
    (!filters.team || filters.team === String(request.teamId)) &&
    (!filters.rink || filters.rink === String(request.game.rink_id)))
}


export function requestsByGameDate(requests) {
  const ordered = [...requests].sort((a, b) => Date.parse(a.game.start_time) - Date.parse(b.game.start_time) ||
    a.request_id - b.request_id)
  const days = new Map()
  for (const request of ordered) {
    const day = denverDate(new Date(request.game.start_time))
    if (!days.has(day)) days.set(day, [])
    days.get(day).push(request)
  }
  return days
}
