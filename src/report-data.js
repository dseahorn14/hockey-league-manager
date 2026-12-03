import { read, readPages, supabase } from './data'
import { scheduleFields } from './reports'

export function scheduleQuery(seasonId) {
  return supabase.from('game_details').select(scheduleFields, { count: 'exact' }).eq('season_id', seasonId)
}

function loadSeasonTeams(seasonId) {
  return readPages(() => supabase.from('team_season')
    .select('team_season_id,team(team_name,team_color)', { count: 'exact' })
    .eq('season_id', seasonId).order('team_season_id'))
}

export async function getTeamMemberships(seasonId, account, seasonTeams) {
  if (account.playerId == null) return []
  if (seasonId === account.season.active?.season_id) return account.team ? [account.team.team_season_id] : []

  // The roster and captain foreign keys both connect these tables. Match scalar IDs.
  const [teams, memberships] = await Promise.all([
    seasonTeams ?? loadSeasonTeams(seasonId),
    readPages(() => supabase.from('team_membership').select('team_season_id', { count: 'exact' })
      .eq('player_id', account.playerId).order('team_season_id')),
  ])
  const ids = new Set(teams.map(team => team.team_season_id))
  return memberships.filter(row => ids.has(row.team_season_id)).map(row => row.team_season_id)
}

export async function loadSchedule(seasonId, account) {
  const seasonTeams = loadSeasonTeams(seasonId)
  const [games, myTeams, teams] = await Promise.all([
    readPages(() => scheduleQuery(seasonId).order('start_time').order('game_id')),
    getTeamMemberships(seasonId, account, seasonTeams),
    seasonTeams,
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

function addAffiliations(rows, seasonTeams, memberships, registrations) {
  const teams = new Map(seasonTeams.map(row => [row.team_season_id, row.team]))
  const approved = new Set(registrations.map(row => row.player_id))
  const roster = new Map()
  for (const membership of memberships) {
    if (!teams.has(membership.team_season_id)) continue
    const team = { ...teams.get(membership.team_season_id), id: membership.team_season_id }
    if (!roster.has(membership.player_id)) roster.set(membership.player_id, { active: [], former: [] })
    roster.get(membership.player_id)[membership.active ? 'active' : 'former'].push(team)
  }
  return rows.map(row => {
    const { active = [], former = [] } = roster.get(row.player_id) ?? {}
    const isFreeAgent = active.length === 0 && approved.has(row.player_id)
    return { ...row, affiliation: { teams: isFreeAgent ? [] : active.length ? active : former,
      isFreeAgent, former: !active.length && !isFreeAgent } }
  })
}

async function loadAffiliations(rows, seasonId) {
  if (!rows.length) return rows
  const teams = await loadSeasonTeams(seasonId)
  const teamIds = teams.map(team => team.team_season_id)
  const [memberships, registrations] = await Promise.all([
    teamIds.length ? readPages(() => supabase.from('team_membership')
      .select('player_id,team_season_id,active', { count: 'exact' })
      .in('team_season_id', teamIds).order('team_season_id').order('player_id')) : [],
    readPages(() => supabase.from('free_agent_registration').select('player_id', { count: 'exact' })
      .eq('season_id', seasonId).eq('approval_status', 'Approved').order('player_id')),
  ])
  return addAffiliations(rows, teams, memberships, registrations)
}

export async function loadStatistics(tab, mode, seasonId, account) {
  if (tab === 'teams') {
    const [rows, myTeams] = await Promise.all([
      readPages(() => supabase.from('team_season_statistics').select(teamFields, { count: 'exact' })
        .eq('season_id', seasonId).order('team_season_id')),
      account ? getTeamMemberships(seasonId, account).catch(() => null) : [],
    ])
    if (!myTeams) return { rows, affiliationWarning: 'Your team affiliation could not be loaded. Statistics are still shown.' }
    const teamIds = new Set(myTeams)
    return { rows: rows.map(row => ({ ...row, isMyTeam: teamIds.has(row.team_season_id) })) }
  }
  const rows = await readPages(() => {
    const view = mode === 'career' ? 'player_career_statistics' : 'player_season_statistics'
    const query = supabase.from(view).select(playerFields, { count: 'exact' })
      .eq('position', tab === 'goalies' ? 'Goalie' : 'Skater').order('player_id')
    return mode === 'career' ? query : query.eq('season_id', seasonId)
  })
  if (mode === 'career') return { rows }
  try {
    return { rows: await loadAffiliations(rows, seasonId) }
  } catch {
    return { rows, affiliationWarning: 'Roster and free-agent affiliation information is unavailable. Statistics are still shown.' }
  }
}
