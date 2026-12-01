import { createClient } from '@supabase/supabase-js'
import { chooseSeason, interpretAccount } from './league'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabase = url && key ? createClient(url, key) : null

async function read(query) {
  const { data, error, count } = await query
  if (error) throw new Error(error.message)
  return data ?? count
}

export async function loadAccount(userId) {
  const mapping = await read(supabase.from('user_account')
    .select('user_id,player_id,is_commissioner').eq('user_id', userId).maybeSingle())
  if (!interpretAccount(mapping).linked) return { linked: false }

  const playerId = mapping.player_id
  const [seasons, player] = await Promise.all([
    read(supabase.from('season').select('season_id,name,year,start_date,end_date,league')),
    playerId == null ? null : read(supabase.from('player')
      .select('player_id,first_name,last_name,position').eq('player_id', playerId).maybeSingle()),
  ])
  const season = chooseSeason(seasons)
  let team = null
  let registration = null
  if (playerId != null && season.active) {
    const seasonId = season.active.season_id
    const [memberships, entry] = await Promise.all([
      read(supabase.from('team_membership').select('team_season_id')
        .eq('player_id', playerId).eq('active', true)),
      read(supabase.from('free_agent_registration').select('approval_status')
        .eq('player_id', playerId).eq('season_id', seasonId).maybeSingle()),
    ])
    registration = entry
    if (memberships.length) {
      team = await read(supabase.from('team_season')
        .select('team_season_id,team_id,captain_id,team(team_name,team_color)')
        .eq('season_id', seasonId).eq('active', true)
        .in('team_season_id', memberships.map(member => member.team_season_id)).maybeSingle())
    }
  }
  return { ...interpretAccount(mapping, team, registration), player, playerId, season, team, registration }
}

const gameFields = 'game_id,season_id,rink_id,home_team_season_id,away_team_season_id,start_time'
const count = table => supabase.from(table).select('*', { count: 'exact', head: true })

async function teamOverview(account, games) {
  const teamId = account.team.team_season_id
  const upcoming = games.filter(game => [game.home_team_season_id, game.away_team_season_id].includes(teamId))
  const next = upcoming[0]
  const seasonId = account.season.active.season_id
  const standings = read(supabase.from('season_standings').select('*').eq('season_id', seasonId))
    .then(rows => rows.find(row => row.team_season_id === teamId || row.team_id === account.team.team_id) ?? null)
    .then(row => {
      if (row && row.points == null && row.rank == null && row.standing_rank == null) {
        return { error: 'The standings view did not return a points or rank field.' }
      }
      return row
    })
    .catch(error => ({ error: error.message }))
  if (!next) return { upcoming: upcoming.length, standing: await standings }
  const opponentId = next.home_team_season_id === teamId ? next.away_team_season_id : next.home_team_season_id
  const [opponent, rink, attendance, standing] = await Promise.all([
    read(supabase.from('team_season').select('team(team_name,team_color)').eq('team_season_id', opponentId).maybeSingle()),
    read(supabase.from('rink').select('name,address').eq('rink_id', next.rink_id).maybeSingle()),
    read(supabase.from('player_availability').select('response').eq('game_id', next.game_id)
      .eq('player_id', account.playerId).maybeSingle()),
    standings,
  ])
  return { upcoming: upcoming.length, next, opponent: opponent?.team, rink, attendance, standing }
}

async function commissionerOverview(seasonId, gameIds, upcoming) {
  const [teams, requests, registrations] = await Promise.all([
    read(count('team_season').eq('season_id', seasonId).eq('active', true)),
    gameIds.length ? read(count('substitute_request').eq('status', 'Pending').in('game_id', gameIds)) : 0,
    read(count('free_agent_registration').eq('season_id', seasonId).eq('approval_status', 'Pending')),
  ])
  return { teams, upcoming, requests, registrations }
}

async function freeAgentOverview(playerId, games) {
  if (!games.length) return { openings: [], assignments: [] }
  const ids = games.map(game => game.game_id)
  const fields = 'request_id,game_id,position_needed,approved_at'
  const [openings, assignments] = await Promise.all([
    read(supabase.from('substitute_request').select(fields).in('game_id', ids).eq('status', 'Open')),
    read(supabase.from('substitute_request').select(fields).in('game_id', ids)
      .eq('status', 'Filled').eq('substitute_player_id', playerId)),
  ])
  const attachGames = requests => requests.map(request => ({
    ...request, game: games.find(game => game.game_id === request.game_id),
  })).sort((a, b) => a.game.start_time.localeCompare(b.game.start_time))
  return { openings: attachGames(openings), assignments: attachGames(assignments) }
}

export async function loadDashboard(account) {
  const season = account.season.active
  if (!season) return {}
  const commissioner = account.roles.includes('Commissioner')
  const freeAgent = account.roles.includes('Free agent')
  if (!account.team && !commissioner && !freeAgent) return {}
  const games = await read(supabase.from('game').select(gameFields).eq('season_id', season.season_id)
    .eq('status', 'Scheduled').gte('start_time', new Date().toISOString()).order('start_time'))
  const [team, management, substitutes] = await Promise.all([
    account.team ? teamOverview(account, games) : null,
    commissioner ? read(supabase.from('game').select('game_id').eq('season_id', season.season_id))
      .then(rows => commissionerOverview(season.season_id, rows.map(row => row.game_id), games.length)) : null,
    freeAgent ? freeAgentOverview(account.playerId, games) : null,
  ])
  return { team, management, substitutes }
}
