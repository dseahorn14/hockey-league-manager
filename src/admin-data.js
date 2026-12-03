import { read, readPages, supabase } from './data'
import { playerRpc, loadActiveRoster } from './player-data'
import { loadGameParticipation, scheduleQuery } from './report-data'
import { canManageGame, isCommissioner } from './admin-rules'
import { gameIncludesTeam, scheduleFields } from './reports'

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
  // Identify confirmed substitutes by the absent player's team membership, including former members.
  const absentIds = [...new Set(requests.map(row => row.absent_player_id).filter(id => id != null))]
  const membership = absentIds.length ? await readPages(() => allPages('team_membership', 'team_season_id,player_id,active')
    .in('team_season_id', [game.home_team_season_id, game.away_team_season_id]).in('player_id', absentIds)
    .order('team_season_id').order('player_id')) : []
  const confirmed = requests.filter(request => {
    const candidates = membership.filter(row => row.player_id === request.absent_player_id && gameIncludesTeam(game, row.team_season_id))
    const active = candidates.filter(row => row.active)
    const relevant = active.length ? active : candidates
    return relevant.length === 1 && relevant[0].team_season_id === teamId && request.substitute_player_id != null
  })
  const ids = [...new Set(confirmed.map(row => row.substitute_player_id))]
  const substitutes = ids.length ? await readPages(() => allPages('player', publicPlayer).in('player_id', ids).order('player_id')) : []
  const people = new Map(roster.map(row => [row.player_id, { id: row.player_id, player: row.player, position: row.player?.position }]))
  for (const row of confirmed) people.set(row.substitute_player_id, {
    id: row.substitute_player_id, player: substitutes.find(player => player.player_id === row.substitute_player_id),
    position: row.position_needed, substitute: true,
  })
  for (const row of recorded.filter(row => row.team_season_id === teamId)) people.set(row.player_id, {
    id: row.player_id, player: row.player ?? people.get(row.player_id)?.player,
    position: row.position_played ?? row.player?.position ?? people.get(row.player_id)?.position,
    substitute: row.is_sub, saved: row,
  })
  return { people: [...people.values()], recorded }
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
