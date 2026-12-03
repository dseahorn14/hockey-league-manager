import { read, readPages, supabase } from './data'
import { getTeamMemberships, scheduleQuery } from './report-data'
import { gameIncludesTeam, scheduleFields } from './reports'

const publicPlayer = 'player_id,first_name,last_name,position'
const requestFields = 'request_id,game_id,status,position_needed,approved_at,absent_player_id,substitute_player_id'

async function visiblePlayers(playerIds) {
  const ids = [...new Set(playerIds.filter(value => value != null))]
  const players = ids.length ? await readPages(() => supabase.from('player').select(publicPlayer, { count: 'exact' })
    .in('player_id', ids).order('player_id')) : []
  return new Map(players.map(player => [player.player_id, player]))
}

async function withPlayers(rows, id = 'player_id') {
  const byId = await visiblePlayers(rows.map(row => row[id]))
  return rows.map(row => ({ ...row, player: byId.get(row[id]) }))
}

export async function loadActiveRoster(teamId) {
  const memberships = await readPages(() => supabase.from('team_membership').select('player_id,active', { count: 'exact' })
    .eq('team_season_id', teamId).eq('active', true).order('player_id'))
  return withPlayers(memberships)
}

export async function loadMyTeams(account, seasonId) {
  const ids = await getTeamMemberships(seasonId, account)
  if (!ids.length) return []
  return readPages(() => supabase.from('team_season').select('team_season_id,captain_id,team(team_name,team_color)', { count: 'exact' })
    .eq('season_id', seasonId).in('team_season_id', ids).order('team_season_id'))
}

export async function loadMyTeam(team, seasonId) {
  const id = team.team_season_id
  const [roster, standing, games, captain] = await Promise.all([
    loadActiveRoster(id),
    read(supabase.from('season_standings').select('standing_rank,games_played,wins,losses,ties,points')
      .eq('season_id', seasonId).eq('team_season_id', id).maybeSingle()),
    readPages(() => scheduleQuery(seasonId)
      .or('home_team_season_id.eq.' + id + ',away_team_season_id.eq.' + id).order('start_time').order('game_id')),
    team.captain_id == null ? null : read(supabase.from('player').select(publicPlayer).eq('player_id', team.captain_id).maybeSingle()),
  ])
  return { roster, standing, games, captain }
}

const requestsForGame = gameId => supabase.from('substitute_request')
  .select(requestFields, { count: 'exact' }).eq('game_id', gameId).order('request_id')

export async function loadAttendance(gameId, teamId, playerId, knownRoster) {
  const roster = knownRoster ?? await loadActiveRoster(teamId)
  const activeIds = new Set(roster.map(row => row.player_id))
  const visibleIds = [...new Set([...activeIds, playerId])]
  const [attendance, requests] = await Promise.all([
    readPages(() => supabase.from('player_availability').select('player_id,response', { count: 'exact' })
      .eq('game_id', gameId).in('player_id', visibleIds).order('player_id')),
    readPages(() => requestsForGame(gameId)),
  ])
  const filled = requests.filter(request => request.status === 'Filled' && activeIds.has(request.absent_player_id))
  const names = await visiblePlayers(filled.map(row => row.substitute_player_id))
    .then(data => ({ data }), error => ({ error: error.message }))
  const rosterById = new Map(roster.map(row => [row.player_id, row.player]))
  const substitutes = filled.map(row => ({ ...row,
    player: names.data?.get(row.substitute_player_id), absentPlayer: rosterById.get(row.absent_player_id),
  }))
  const ownRequests = requests.filter(request => request.absent_player_id === playerId).reverse()
  const ownRequest = ownRequests.find(request => ['Pending', 'Open', 'Filled'].includes(request.status)) ?? ownRequests[0]
  return { roster, attendance, substitutes, ownRequest, namesError: names.error }
}

export async function loadSubstituteHub(seasonId, account) {
  const [games, assigned] = await Promise.all([
    readPages(() => scheduleQuery(seasonId).order('start_time').order('game_id')),
    account.playerId == null ? [] : readPages(() => supabase.from('substitute_request')
      .select(requestFields, { count: 'exact' }).eq('substitute_player_id', account.playerId)
      .eq('status', 'Filled').order('request_id')),
  ])
  const gameMap = new Map(games.map(game => [game.game_id, game]))
  const otherGameIds = [...new Set(assigned.map(row => row.game_id).filter(id => !gameMap.has(id)))]
  const [visible, rows, otherGames] = await Promise.all([
    games.length ? readPages(() => supabase.from('substitute_request_details')
      .select('request_id', { count: 'exact' }).order('request_id')) : [],
    games.length ? readPages(() => supabase.from('substitute_request').select(requestFields, { count: 'exact' })
      .in('game_id', [...gameMap.keys()]).order('request_id')) : [],
    otherGameIds.length ? readPages(() => supabase.from('game_details').select(scheduleFields, { count: 'exact' })
      .in('game_id', otherGameIds).order('game_id')) : [],
  ])
  for (const game of otherGames) gameMap.set(game.game_id, game)
  const visibleIds = new Set(visible.map(row => row.request_id))
  const candidates = [...new Map([...rows, ...assigned]
    .filter(row => gameMap.has(row.game_id)).map(row => [row.request_id, row])).values()]
  const playerIds = [...new Set(candidates.map(row => row.absent_player_id).filter(id => id != null))]
  const teamIds = [...new Set([...gameMap.values()].flatMap(game => [game.home_team_season_id, game.away_team_season_id]))]
  const memberships = playerIds.length && teamIds.length ? await readPages(() => supabase.from('team_membership')
    .select('player_id,team_season_id,active', { count: 'exact' }).in('player_id', playerIds).in('team_season_id', teamIds)
    .order('team_season_id').order('player_id')) : []
  const teamsByPlayer = new Map()
  for (const row of memberships) {
    if (!teamsByPlayer.has(row.player_id)) teamsByPlayer.set(row.player_id, [])
    teamsByPlayer.get(row.player_id).push(row)
  }
  const requests = candidates.map(row => {
    const game = gameMap.get(row.game_id)
    const matches = (teamsByPlayer.get(row.absent_player_id) ?? []).filter(member => gameIncludesTeam(game, member.team_season_id))
    const active = matches.filter(member => member.active)
    const matched = active.length ? active : matches
    const ownTeam = account.team?.team_season_id
    const confirmedOwnTeam = row.absent_player_id === account.playerId && ownTeam != null && gameIncludesTeam(game, ownTeam)
    const teamId = matched.length === 1 ? matched[0].team_season_id : confirmedOwnTeam ? ownTeam : null
    return { ...row, game, teamId, teamSide: teamId == null ? null : teamId === game.home_team_season_id ? 'home' : 'away' }
  }).sort((a, b) => Date.parse(a.game.start_time) - Date.parse(b.game.start_time) || a.request_id - b.request_id)
  const teamRequests = requests.filter(row => row.teamId != null && row.teamId === account.team?.team_season_id)
  const names = await visiblePlayers(teamRequests.flatMap(row => [row.absent_player_id, row.substitute_player_id]))
    .then(data => ({ data }), error => ({ error: error.message }))
  return {
    requests: requests.filter(row => row.status === 'Open' && visibleIds.has(row.request_id)),
    assignments: requests.filter(row => account.playerId != null && row.substitute_player_id === account.playerId && row.status === 'Filled'),
    teamRequests: teamRequests.map(row => ({ ...row,
      absentPlayer: names.data?.get(row.absent_player_id), substitutePlayer: names.data?.get(row.substitute_player_id),
    })),
    teamNamesError: names.error,
  }
}

export function loadRegistration(seasonId, playerId) {
  return read(supabase.from('free_agent_registration').select('approval_status,registration_date,approval_date')
    .eq('season_id', seasonId).eq('player_id', playerId).maybeSingle())
}

async function playerRpc(name, args) {
  const { error, status } = await supabase.rpc(name, args)
  if (!error) return
  if (status === 401 || error.code === 'PGRST301') throw new Error('Your session may have expired. Sign in again and retry.')
  if (name === 'claim_substitute' && (error.code === '23505' ||
    /already (?:been )?claimed|no longer open|not open/i.test(error.message ?? ''))) {
    throw new Error('This opening may have been claimed already. Refresh requests and try again.')
  }
  throw new Error(error.message || 'The league could not complete this action.')
}

export const setAttendance = (gameId, response) => playerRpc('set_player_availability', { p_game_id: gameId, p_response: response })
export const claimSubstitute = requestId => playerRpc('claim_substitute', { p_request_id: requestId })
export const cancelSubstitute = requestId => playerRpc('cancel_my_substitute', { p_request_id: requestId })
export const submitRegistration = seasonId => playerRpc('submit_free_agent_registration', { p_season_id: seasonId })
