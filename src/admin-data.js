import { read, readPages, supabase } from './data'
import { playerRpc, loadActiveRoster } from './player-data'
import { loadGameParticipation, scheduleQuery } from './report-data'
import { canManageGame, isCommissioner } from './admin-rules'
import { scheduleFields } from './reports'
import { denverDate } from './league'

const publicPlayer = 'player_id,first_name,last_name,position'
const allPages = (table, fields) => supabase.from(table).select(fields, { count: 'exact' })
const teamSeasonFields = 'team_season_id,team_id,season_id,captain_id,active,team(team_name,team_color)'
const teamSeasonQuery = () => allPages('team_season', teamSeasonFields).order('team_season_id')

export function adminMutation(account, rpc, args) {
  if (!isCommissioner(account)) throw new Error('Commissioner access is required.')
  return playerRpc(rpc, args)
}

export function gameMutation(account, game, teamId, rpc, args) {
  if (!canManageGame(account, game, teamId)) throw new Error('This game or team is outside your authorization.')
  return playerRpc(rpc, args)
}

export function loadAdminSeasons() {
  return readPages(() => allPages('season', 'season_id,name,year,league,start_date,end_date').order('start_date', { ascending: false }).order('season_id'))
}

export async function loadAdminCatalog() {
  const [seasons, teams, registrations] = await Promise.all([
    loadAdminSeasons(),
    readPages(() => allPages('team', 'team_id,team_name,team_color').order('team_name').order('team_id')),
    readPages(teamSeasonQuery),
  ])
  return { seasons, teams, registrations }
}

export async function loadAdminRosterData(seasonId) {
  const [teams, players, applications] = await Promise.all([
    readPages(() => teamSeasonQuery().eq('season_id', seasonId)),
    readPages(() => allPages('player', publicPlayer).order('player_id')),
    readPages(() => allPages('free_agent_registration', 'player_id,approval_status').eq('season_id', seasonId).order('player_id')),
  ])
  const members = teams.length ? await readPages(() => allPages('team_membership', 'team_season_id,player_id,active,joined_date')
    .in('team_season_id', teams.map(team => team.team_season_id)).order('team_season_id').order('player_id')) : []
  return { teams, players, applications, members }
}

export function loadPlayerEmail(account, playerId) {
  if (!isCommissioner(account)) throw new Error('Commissioner access is required.')
  return playerRpc('get_player_email', { p_player_id: playerId })
}

export async function loadAdminSchedule(seasonId) {
  const [teams, rinks, games, standings] = await Promise.all([
    readPages(() => teamSeasonQuery().eq('season_id', seasonId)),
    readPages(() => allPages('rink', 'rink_id,name').order('name').order('rink_id')),
    readPages(() => scheduleQuery(seasonId).order('start_time').order('game_id')),
    readPages(() => allPages('season_standings', 'team_season_id,team_name,standing_rank')
      .eq('season_id', seasonId).order('standing_rank').order('team_season_id')),
  ])
  return { teams, rinks, games, standings }
}

export async function loadStatEntry(account, game, teamId) {
  if (!canManageGame(account, game, teamId) || game.status !== 'Completed') throw new Error('A completed game and authorized team are required.')
  const [roster, recorded, requests] = await Promise.all([
    loadActiveRoster(teamId),
    loadGameParticipation(game.game_id),
    readPages(() => allPages('substitute_request', 'request_id,absent_player_id,substitute_player_id,position_needed')
      .eq('game_id', game.game_id).eq('status', 'Filled').order('request_id')),
  ])
  const absentIds = [...new Set(requests.map(row => row.absent_player_id))]
  const substituteIds = [...new Set(requests.map(row => row.substitute_player_id).filter(id => id != null))]
  const [membership, substitutes] = await Promise.all([
    absentIds.length ? readPages(() => allPages('team_membership', 'player_id,joined_date')
      .eq('team_season_id', teamId).in('player_id', absentIds).order('player_id')) : [],
    substituteIds.length ? readPages(() => allPages('player', publicPlayer)
      .in('player_id', substituteIds).order('player_id')) : [],
  ])
  return { people: statisticsCandidates(game, teamId, roster, recorded, requests, membership, substitutes), recorded }
}

export const loadPersistedParticipation = loadGameParticipation

export function statisticsCandidates(game, teamId, roster, recorded, filledRequests, absentMemberships, substitutes) {
  const gameDay = denverDate(new Date(game.start_time))
  const joinedByGame = row => row.joined_date && row.joined_date <= gameDay
  const replaced = new Set(filledRequests.map(row => row.absent_player_id))
  const opposite = new Set(recorded.filter(row => row.team_season_id !== teamId).map(row => row.player_id))
  const people = new Map()
  for (const row of roster) {
    if (row.active && joinedByGame(row) && !replaced.has(row.player_id) && !opposite.has(row.player_id)) {
      people.set(row.player_id, { id: row.player_id, player: row.player, position: row.player?.position })
    }
  }
  const absent = new Set(absentMemberships.filter(joinedByGame).map(row => row.player_id))
  const players = new Map(substitutes.map(player => [player.player_id, player]))
  for (const row of filledRequests) {
    const id = row.substitute_player_id
    const player = players.get(id)
    if (absent.has(row.absent_player_id) && player && player.position === row.position_needed && !opposite.has(id)) {
      people.set(id, { id, player, position: player.position, substitute: true })
    }
  }
  for (const row of recorded.filter(row => row.team_season_id === teamId)) people.set(row.player_id, {
    id: row.player_id, player: row.player ?? people.get(row.player_id)?.player,
    position: row.position_played ?? row.player?.position ?? people.get(row.player_id)?.position,
    substitute: row.is_sub, saved: row,
  })
  return [...people.values()]
}

export function loadGamesInWindow(start, end) {
  return readPages(() => allPages('game_details', scheduleFields).gte('start_time', start).lt('start_time', end)
    .order('start_time').order('game_id'))
}

export async function loadPlayerHistory(account, playerId) {
  if (!isCommissioner(account)) throw new Error('Commissioner access is required.')
  const count = await read(supabase.from('game_participation').select('player_id', { head: true, count: 'exact' })
    .eq('player_id', playerId))
  return count > 0
}

export async function loadAdminReportData(account, seasonId) {
  if (!isCommissioner(account)) throw new Error('Commissioner access is required.')
  const [validation, demand, games] = await Promise.all([
    readPages(() => supabase.rpc('get_game_score_validation', {}, { count: 'exact' }).eq('season_id', seasonId).order('game_id')),
    readPages(() => supabase.rpc('get_substitute_demand_analysis', {}, { count: 'exact' }).eq('season_id', seasonId).order('game_id')),
    readPages(() => scheduleQuery(seasonId).order('start_time').order('game_id')),
  ])
  return { validation, demand, games }
}
