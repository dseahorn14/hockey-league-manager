import { beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from './data'
import { loadSchedule, loadStandings, loadStatistics } from './report-data'

vi.mock('./data', async importOriginal => ({
  ...await importOriginal(),
  supabase: { from: vi.fn() },
}))

const account = { playerId: 2, team: { team_season_id: 90 }, season: { active: { season_id: 9 } } }
const tables = {
  team_season: [
    { team_season_id: 30, season_id: 3, team: { team_name: 'Comets' } },
    { team_season_id: 31, season_id: 3, team: { team_name: 'Orcas' } },
    { team_season_id: 90, season_id: 9, team: { team_name: 'Foxes' } },
  ],
  team_membership: [
    { player_id: 2, team_season_id: 30, active: false },
    { player_id: 2, team_season_id: 90, active: true },
    { player_id: 4, team_season_id: 31, active: false },
    { player_id: 5, team_season_id: 30, active: false },
    { player_id: 5, team_season_id: 31, active: true },
    { player_id: 6, team_season_id: 30, active: false },
    { player_id: 6, team_season_id: 31, active: false },
  ],
  free_agent_registration: [
    { player_id: 4, season_id: 3, approval_status: 'Approved' },
    { player_id: 5, season_id: 9, approval_status: 'Approved' },
    { player_id: 7, season_id: 3, approval_status: 'Pending' },
  ],
  game_details: [
    { game_id: 1, season_id: 3, game_type: 'Regular', status: 'Completed' },
    { game_id: 2, season_id: 3, game_type: 'Postseason', status: 'Completed' },
    { game_id: 3, season_id: 9, game_type: 'Regular', status: 'Completed' },
  ],
  season_standings: [{ season_id: 3, team_season_id: 30, standing_rank: 1 }],
  team_season_statistics: [{ season_id: 3, team_season_id: 30 }, { season_id: 3, team_season_id: 31 }],
  player_season_statistics: [2, 4, 5, 6, 7].map(player_id => ({ player_id, season_id: 3, position: 'Skater' })),
  player_career_statistics: [{ player_id: 2, position: 'Goalie' }],
}

beforeEach(() => {
  supabase.from.mockReset()
  supabase.from.mockImplementation(table => {
    let rows = tables[table]
    let head = false
    const query = {
      select(fields, options) {
        head = options?.head
        if (table === 'team_membership' && fields.includes('(')) {
          throw new Error('Could not embed because more than one relationship was found')
        }
        return query
      },
      eq(column, value) {
        rows = rows.filter(row => row[column] === value)
        return query
      },
      in(column, values) {
        rows = rows.filter(row => values.includes(row[column]))
        return query
      },
      order: () => query,
      range: (start, end) => Promise.resolve({ data: rows.slice(start, end + 1), count: rows.length }),
      then: resolve => Promise.resolve({ data: head ? null : rows, count: rows.length }).then(resolve),
    }
    return query
  })
})

describe('season report queries', () => {
  it('loads historical schedule and standings through separate scoped team and membership queries', async () => {
    const [schedule, standings] = await Promise.all([loadSchedule(3, account), loadStandings(3, account)])
    expect(schedule.games.map(game => game.game_id)).toEqual([1, 2])
    expect(schedule.myTeams).toEqual([30])
    expect(standings.myTeams).toEqual([30])
    expect(standings.games).toBe(1)
    expect(standings.rows).toHaveLength(1)
  })

  it('reuses current membership and highlights historical team statistics by the selected season', async () => {
    expect((await loadSchedule(9, account)).myTeams).toEqual([90])
    expect(supabase.from).not.toHaveBeenCalledWith('team_membership')
    const { rows } = await loadStatistics('teams', 'season', 3, account)
    expect(rows.map(row => row.isMyTeam)).toEqual([true, false])
  })

  it('uses active, former, and approved free agent affiliations without duplicating season stats', async () => {
    const { rows } = await loadStatistics('skaters', 'season', 3)
    expect(rows.map(row => row.player_id)).toEqual([2, 4, 5, 6, 7])
    expect(rows.map(({ affiliation }) => [
      affiliation.teams.map(team => team.team_name), affiliation.isFreeAgent, affiliation.former,
    ])).toEqual([
      [['Comets'], false, true], [[], true, false], [['Orcas'], false, false],
      [['Comets', 'Orcas'], false, true], [[], false, true],
    ])
  })

  it('keeps player and team statistics when affiliation reads fail', async () => {
    const query = supabase.from.getMockImplementation()
    supabase.from.mockImplementation(table => {
      if (table === 'team_membership') throw new Error('Membership unavailable')
      return query(table)
    })
    const players = await loadStatistics('skaters', 'season', 3)
    const teams = await loadStatistics('teams', 'season', 3, account)
    expect(players.rows).toEqual(tables.player_season_statistics)
    expect(teams.rows).toEqual(tables.team_season_statistics)
    expect(players.affiliationWarning).toMatch(/affiliation/)
    expect(teams.affiliationWarning).toMatch(/affiliation/)
  })

  it('leaves career statistics free of affiliation lookups', async () => {
    expect(await loadStatistics('goalies', 'career')).toEqual({ rows: tables.player_career_statistics })
    expect(supabase.from.mock.calls).toEqual([['player_career_statistics']])
  })
})
