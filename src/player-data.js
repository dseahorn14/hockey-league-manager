import { read, readPages, supabase } from './data'
import { getTeamMemberships, scheduleQuery } from './report-data'
import { gameIncludesTeam, scheduleFields } from './reports'
import { isCurrentCaptain } from './player-rules'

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
  const memberships = await readPages(() => supabase.from('team_membership').select('player_id,active,joined_date', { count: 'exact' })
    .eq('team_season_id', teamId).eq('active', true).order('player_id'))
  return withPlayers(memberships)
}

function loadTeamGames(seasonId, teamId) {
  return readPages(() => scheduleQuery(seasonId)
    .or('home_team_season_id.eq.' + teamId + ',away_team_season_id.eq.' + teamId).order('start_time').order('game_id'))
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
    loadTeamGames(seasonId, id),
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

function indexMemberships(memberships) {
  const teamsByPlayer = new Map()
  for (const row of memberships) {
    if (!teamsByPlayer.has(row.player_id)) teamsByPlayer.set(row.player_id, [])
    teamsByPlayer.get(row.player_id).push(row)
  }
  return teamsByPlayer
}

function requestingTeamId(request, game, teamsByPlayer, account) {
  const matches = (teamsByPlayer.get(request.absent_player_id) ?? [])
    .filter(member => gameIncludesTeam(game, member.team_season_id))
  const active = matches.filter(member => member.active)
  const matched = active.length ? active : matches
  const ownTeam = account.team?.team_season_id
  const confirmedOwnTeam = request.absent_player_id === account.playerId && ownTeam != null && gameIncludesTeam(game, ownTeam)
  return matched.length === 1 ? matched[0].team_season_id : confirmedOwnTeam ? ownTeam : null
}

export async function loadCaptainDashboard(account) {
  if (!isCurrentCaptain(account)) throw new Error('Captain access is required for the current season.')
  const teamId = account.team.team_season_id
  const [roster, games] = await Promise.all([loadActiveRoster(teamId),
    loadTeamGames(account.season.active.season_id, teamId)])
  const gameMap = new Map(games.map(game => [game.game_id, game]))
  const gameIds = [...gameMap.keys()]
  const rosterIds = roster.map(row => row.player_id)
  const scheduledIds = games.filter(game => game.status === 'Scheduled').map(game => game.game_id)
  const [attendance, requests] = await Promise.all([
    scheduledIds.length && rosterIds.length ? readPages(() => supabase.from('player_availability')
      .select('game_id,player_id,response', { count: 'exact' }).in('game_id', scheduledIds).in('player_id', rosterIds)
      .order('game_id').order('player_id')) : [],
    gameIds.length ? readPages(() => supabase.from('substitute_request')
      .select(requestFields + ',created_at', { count: 'exact' }).in('game_id', gameIds).order('request_id')) : [],
  ])
  const absentIds = [...new Set(requests.map(row => row.absent_player_id).filter(id => id != null))]
  const teamIds = [...new Set(games.flatMap(game => [game.home_team_season_id, game.away_team_season_id]))]
  const memberships = absentIds.length ? await readPages(() => supabase.from('team_membership')
    .select('player_id,team_season_id,active', { count: 'exact' }).in('player_id', absentIds).in('team_season_id', teamIds)
    .order('team_season_id').order('player_id')) : []
  const teamsByPlayer = indexMemberships(memberships)
  const ownRequests = requests.filter(row => {
    const game = gameMap.get(row.game_id)
    return game && requestingTeamId(row, game, teamsByPlayer, account) === teamId
  })
  const names = await visiblePlayers(ownRequests.flatMap(row => [row.absent_player_id, row.substitute_player_id]))
    .then(data => ({ data }), error => ({ error: error.message }))
  const rosterNames = new Map(roster.map(row => [row.player_id, row.player]))
  return {
    roster, games, attendance, namesError: names.error,
    requests: ownRequests.map(row => ({ ...row,
      absentPlayer: names.data?.get(row.absent_player_id) ?? rosterNames.get(row.absent_player_id),
      substitutePlayer: names.data?.get(row.substitute_player_id),
    })),
  }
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
  const teamsByPlayer = indexMemberships(memberships)
  const requests = candidates.map(row => {
    const game = gameMap.get(row.game_id)
    const teamId = requestingTeamId(row, game, teamsByPlayer, account)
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
    rosterGames: account.team ? games.filter(game => gameIncludesTeam(game, account.team.team_season_id)) : [],
    teamNamesError: names.error,
  }
}

export function loadRegistration(seasonId, playerId) {
  return read(supabase.from('free_agent_registration').select('approval_status,registration_date,approval_date')
    .eq('season_id', seasonId).eq('player_id', playerId).maybeSingle())
}

export async function playerRpc(name, args) {
  const { data, error, status } = await supabase.rpc(name, args)
  if (!error) return data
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

export const authorizeSubstituteRequest = requestId => playerRpc('authorize_substitute_request', { p_request_id: requestId })


export async function loadCommissionerDashboard(account, seasonId) {
  if (!account.roles.includes('Commissioner')) throw new Error('Commissioner access is required.')
  const [teams, games, applications] = await Promise.all([
    readPages(() => supabase.from('team_season').select('team_season_id,active', { count: 'exact' })
      .eq('season_id', seasonId).order('team_season_id')),
    readPages(() => scheduleQuery(seasonId).order('start_time').order('game_id')),
    readPages(() => supabase.from('free_agent_registration')
      .select('season_id,player_id,approval_status,registration_date,approval_date', { count: 'exact' })
      .eq('season_id', seasonId).order('registration_date').order('player_id')),
  ])
  const teamIds = teams.map(team => team.team_season_id)
  const activeTeams = new Set(teams.filter(team => team.active).map(team => team.team_season_id))
  const gameMap = new Map(games.map(game => [game.game_id, game]))
  const gameIds = [...gameMap.keys()]
  const [memberships, requestRows] = await Promise.all([
    teamIds.length ? readPages(() => supabase.from('team_membership')
      .select('team_season_id,player_id,active', { count: 'exact' }).in('team_season_id', teamIds)
      .order('team_season_id').order('player_id')) : [],
    gameIds.length ? readPages(() => supabase.from('substitute_request')
      .select(requestFields + ',created_at', { count: 'exact' }).in('game_id', gameIds).order('request_id')) : [],
  ])
  const requests = requestRows.filter(row => gameMap.has(row.game_id))
  const names = await visiblePlayers([
    ...applications.map(row => row.player_id),
    ...requests.flatMap(row => [row.absent_player_id, row.substitute_player_id]),
  ]).then(data => ({ data }), error => ({ error: error.message }))
  const teamsByPlayer = indexMemberships(memberships)
  return {
    activeTeams: activeTeams.size,
    rosteredPlayers: new Set(memberships.filter(row => row.active && activeTeams.has(row.team_season_id))
      .map(row => row.player_id)).size,
    games,
    applications: applications.map(row => ({ ...row, player: names.data?.get(row.player_id) })),
    requests: requests.map(row => {
      const game = gameMap.get(row.game_id)
      const teamId = requestingTeamId(row, game, teamsByPlayer, account)
      return { ...row, game, teamSide: teamId == null ? null : teamId === game.home_team_season_id ? 'home' : 'away',
        absentPlayer: names.data?.get(row.absent_player_id), substitutePlayer: names.data?.get(row.substitute_player_id) }
    }),
    namesError: names.error,
  }
}

export const reviewFreeAgentRegistration = (seasonId, playerId, decision) =>
  playerRpc('review_free_agent_registration', { p_season_id: seasonId, p_player_id: playerId, p_decision: decision })
