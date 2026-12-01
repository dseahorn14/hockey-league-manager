import { read, readPages, supabase } from './data'
import { scheduleFields } from './reports'

export function scheduleQuery(seasonId) {
  return supabase.from('game_details').select(scheduleFields, { count: 'exact' }).eq('season_id', seasonId)
}

async function getTeamMemberships(seasonId, account) {
  if (account.playerId == null) return []
  if (seasonId === account.season.active?.season_id) return account.team ? [account.team.team_season_id] : []
  const memberships = await read(supabase.from('team_membership')
    .select('team_season_id,team_season!inner(season_id)')
    .eq('player_id', account.playerId).eq('team_season.season_id', seasonId))
  return memberships.map(row => row.team_season_id)
}

export async function loadSchedule(seasonId, account) {
  const [games, myTeams, teams] = await Promise.all([
    readPages(() => scheduleQuery(seasonId).order('start_time').order('game_id')),
    getTeamMemberships(seasonId, account),
    readPages(() => supabase.from('team_season').select('team_season_id,team(team_name)', { count: 'exact' })
      .eq('season_id', seasonId).order('team_season_id')),
  ])
  return { games, myTeams, teams }
}

export const loadGameParticipation = gameId => readPages(() => supabase.from('game_participation')
  .select('team_season_id,player_id,goals,assists,penalty_minutes,saves,shots_against,is_sub,position_played,player(player_id,first_name,last_name,position)', { count: 'exact' })
  .eq('game_id', gameId).order('team_season_id').order('player_id'))

const standingsFields = 'standing_rank,team_season_id,team_name,team_color,games_played,wins,losses,ties,points,goals_for,goals_against,goal_differential'

export async function loadStandings(seasonId, account) {
  const [rows, games, myTeams] = await Promise.all([
    readPages(() => supabase.from('season_standings').select(standingsFields, { count: 'exact' }).eq('season_id', seasonId)
      .order('standing_rank').order('team_season_id')),
    read(supabase.from('game_details').select('game_id', { head: true, count: 'exact' })
      .eq('season_id', seasonId).eq('game_type', 'Regular').eq('status', 'Completed')),
    getTeamMemberships(seasonId, account),
  ])
  return { rows, games, myTeams }
}

const playerFields = 'player_id,first_name,last_name,player_name,position,games_played,goals,assists,points,penalty_minutes,points_per_game,saves,shots_against,goals_against,save_percentage,shutouts,goals_against_per_game'
const teamFields = 'team_season_id,team_name,team_color,games_played,regular_games,postseason_games,wins,win_percentage,goals_per_game,goals_against_per_game,penalty_minutes,saves,shots_against,save_percentage,substitute_appearances,postseason_result'

export function loadStatistics(tab, mode, seasonId) {
  if (tab === 'teams') {
    return readPages(() => supabase.from('team_season_statistics').select(teamFields, { count: 'exact' })
      .eq('season_id', seasonId).order('team_season_id'))
  }
  return readPages(() => {
    const view = mode === 'career' ? 'player_career_statistics' : 'player_season_statistics'
    const query = supabase.from(view).select(playerFields, { count: 'exact' })
      .eq('position', tab === 'goalies' ? 'Goalie' : 'Skater').order('player_id')
    return mode === 'career' ? query : query.eq('season_id', seasonId)
  })
}
