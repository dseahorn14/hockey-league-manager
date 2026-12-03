import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './app'
import { TeamBoxScore } from './box-score'
import { loadAccount, readPages, supabase } from './data'
import { Dashboard } from './dashboard'
import { chooseSeason } from './league'
import { loadGameParticipation, loadSchedule, loadStandings, loadStatistics } from './report-data'
import { formatPercent, matchPosition, savePercent, scheduleGroups, sortStats, statValue } from './reports'
import { GameCard, Schedule } from './schedule'
import { Standings } from './standings'
import { Statistics } from './statistics'

vi.mock('./data', async importOriginal => ({
  ...await importOriginal(),
  loadAccount: vi.fn(),
  supabase: { auth: { onAuthStateChange: vi.fn(), signOut: vi.fn() } },
}))
vi.mock('./report-data', () => ({
  loadSchedule: vi.fn(), loadGameParticipation: vi.fn(), loadStandings: vi.fn(), loadStatistics: vi.fn(),
}))

const current = { season_id: 8, name: 'Fall', year: 2026, start_date: '2026-09-01', end_date: '2026-12-01' }
const previous = { season_id: 3, name: 'Summer', year: 2026, start_date: '2026-06-01', end_date: '2026-08-30' }
const account = {
  linked: true, playerId: 42, team: { team_season_id: 1 }, roles: ['Rostered player'],
  season: chooseSeason([previous, current], '2026-11-30'),
}
const seasonGames = [
  { game_id: 1, status: 'Completed', start_time: '2026-11-11T02:00:00Z', rink_id: 2, rink_name: 'North Rink',
    game_type: 'Regular', home_team_season_id: 1, away_team_season_id: 2, home_team_name: 'Bears', away_team_name: 'Owls',
    home_score: 2, away_score: 1 },
  { game_id: 2, status: 'Completed', start_time: '2026-11-18T02:00:00Z', rink_id: 2, rink_name: 'North Rink',
    game_type: 'Regular', home_team_season_id: 1, away_team_season_id: 2, home_team_name: 'Bears', away_team_name: 'Owls',
    home_score: 0, away_score: 0 },
  { game_id: 3, status: 'Scheduled', start_time: '2099-11-29T02:00:00Z', rink_id: 4, rink_name: 'South Rink',
    game_type: 'Postseason', home_team_season_id: 2, away_team_season_id: 3, home_team_name: 'Owls', away_team_name: 'Pines',
    home_score: null, away_score: null },
  { game_id: 4, status: 'Canceled', start_time: '2026-11-25T02:00:00Z', rink_id: 2, rink_name: 'North Rink',
    game_type: 'Regular', home_team_season_id: 1, away_team_season_id: 3, home_team_name: 'Bears', away_team_name: 'Pines' },
]
const skaters = [
  { player_id: 42, player_name: 'Alex Hart', points: 6, goals: 4, assists: 2, games_played: 3 },
  { player_id: 8, player_name: 'Owen Hall', points: 6, goals: 2, assists: 4, games_played: 4 },
  { player_id: 10, player_name: 'Amelia Hall', points: 6, goals: 4, assists: 2, games_played: 4 },
  { player_id: 6, player_name: 'Maya Bell', points: null, goals: null, assists: null, games_played: 0 },
]

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('schedule', () => {
  it('defaults a selected future season to Upcoming and retains it across catalog updates', async () => {
    const future = { season_id: 9, name: 'Winter', year: 2099, start_date: '2099-01-01', end_date: '2099-12-31' }
    loadSchedule.mockResolvedValue({ games: [seasonGames[2]], myTeams: [], teams: [] })
    const currentAccount = { ...account, season: chooseSeason([future, previous, current], '2026-11-30') }
    const view = render(<Schedule account={currentAccount} />)
    fireEvent.change(screen.getByLabelText('Season'), { target: { value: '9' } })
    expect((await screen.findByLabelText('Status')).value).toBe('Upcoming')
    const refreshedAccount = { ...currentAccount, season: chooseSeason([future, previous, current], '2026-12-03') }
    view.rerender(<Schedule account={refreshedAccount} />)
    expect(screen.getByLabelText('Season').value).toBe('9')
    expect((await screen.findByLabelText('Status')).value).toBe('Upcoming')
  })
  it('groups games using Denver dates, sorts completed games chronologically by default, and combines filters', () => {
    const completed = scheduleGroups(seasonGames, { status: 'Completed', rink: '2', team: '1', mine: true }, [1])
    expect(completed.map(([date, games]) => [date, games[0].game_id])).toEqual([['2026-11-10', 1], ['2026-11-17', 2]])
    expect(scheduleGroups(seasonGames, { status: 'Upcoming', type: 'Regular' }, [], Date.parse('2026-11-15'))).toEqual([])
    expect(scheduleGroups(seasonGames, { status: 'All', mine: true }, [3]).flatMap(([, games]) => games.map(game => game.game_id))).toEqual([4, 3])
    expect(scheduleGroups(seasonGames, { status: 'Canceled', rink: '4' }, [])).toEqual([])
    const earlier = { ...seasonGames[2], game_id: 5, start_time: '2099-11-28T02:00:00Z' }
    expect(scheduleGroups([...seasonGames, earlier], { status: 'Upcoming' }, [], Date.parse('2026-11-15'))
      .flatMap(([, games]) => games.map(game => game.game_id))).toEqual([5, 3])
  })

  it('uses the active season by default and refreshes team options on season changes', async () => {
    loadSchedule.mockResolvedValueOnce({ games: seasonGames, myTeams: [1], teams: [] })
      .mockResolvedValueOnce({ games: [seasonGames[2]], myTeams: [], teams: [] })
    render(<Schedule account={account} />)
    const season = screen.getByLabelText('Season')
    expect(season.value).toBe('8')
    expect(await screen.findByRole('checkbox', { name: 'My Team' })).toBeTruthy()
    expect(screen.getByText('South Rink', { selector: '.game-meta span' })).toBeTruthy()
    expect(screen.getByText('Showing 1 of 4 games.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Completed' } })
    expect(screen.getAllByText('North Rink', { selector: '.game-meta span' })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(screen.getByLabelText('Status').value).toBe('Upcoming')
    fireEvent.change(season, { target: { value: '3' } })
    const team = await screen.findByLabelText('Team')
    expect(within(team).queryByRole('option', { name: 'Bears' })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'My Team' })).toBeNull()
    expect(screen.getByLabelText('Status').value).toBe('Completed')
    expect(screen.getByText('Showing 0 of 1 games.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'All' } })
    expect(screen.getByText('Showing 1 of 1 games.')).toBeTruthy()
    expect(loadSchedule).toHaveBeenLastCalledWith(3, account)
  })

  it('shows final scores, ties and winners only for completed games', async () => {
    loadGameParticipation.mockResolvedValue([
      { player_id: 42, team_season_id: 1, player: { first_name: 'Alex', last_name: 'Hart' }, goals: 2 },
    ])
    const props = { expanded: false, onToggle: vi.fn() }
    const view = render(<GameCard {...props} game={seasonGames[2]} />)
    expect(screen.queryByLabelText('home final score')).toBeNull()
    expect(screen.getByText('Scheduled')).toBeTruthy()
    view.rerender(<GameCard {...props} game={seasonGames[0]} expanded />)
    expect(screen.getByLabelText('home final score').textContent).toBe('2')
    expect(screen.getByText('Winner')).toBeTruthy()
    expect(await screen.findByText('Alex Hart')).toBeTruthy()
    view.rerender(<GameCard {...props} game={seasonGames[1]} />)
    expect(screen.getByLabelText('home final score').textContent).toBe('0')
    expect(screen.getByText('Completed · Tie')).toBeTruthy()
    expect(screen.queryByText('Winner')).toBeNull()
    view.rerender(<GameCard {...props} game={seasonGames[3]} />)
    expect(screen.getByText('Canceled')).toBeTruthy()
    expect(screen.queryByLabelText('away final score')).toBeNull()
  })

  it('reports a denied view query and retries successfully', async () => {
    loadSchedule.mockRejectedValueOnce(new Error('permission denied for view game_details'))
      .mockResolvedValueOnce({ games: [], myTeams: [], teams: [] })
    render(<Schedule account={account} />)
    expect((await screen.findByRole('alert')).textContent).toContain('permission denied for view game_details')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No games are visible for this season.')).toBeTruthy()
  })
})

describe('standings and statistics', () => {
  it('renders official ranks in order regardless of points and highlights the member team', async () => {
    loadStandings.mockResolvedValue({ games: 5, myTeams: [1], rows: [
      { team_season_id: 1, team_name: 'Bears', standing_rank: 2, points: 8, goal_differential: 3 },
      { team_season_id: 2, team_name: 'Owls', standing_rank: 1, points: 6, goal_differential: -3 },
    ] })
    render(<Standings account={account} />)
    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map(row => within(row).getByRole('rowheader').textContent)).toEqual(['Owls', 'BearsMy Team'])
    expect(screen.getByText('Completed regular-season games')).toBeTruthy()
    expect(within(table).getByText('+3')).toBeTruthy()
    expect(within(table).getByText('-3')).toBeTruthy()
  })

  it('sorts points by goals then name, handles nulls last, and searches case-insensitively', () => {
    const sort = { key: 'points', direction: 'desc' }
    expect(sortStats(skaters, sort, ['goals']).map(row => row.player_id)).toEqual([42, 10, 8, 6])
    expect(sortStats(skaters, sort, ['goals'], '  HALL ').map(row => row.player_id)).toEqual([10, 8])
    expect(sortStats(skaters, { ...sort, direction: 'asc' }).at(-1).player_id).toBe(6)
  })

  it('checks the save percentage scale against saves and shots, including values below one percent', () => {
    const goalie = { saves: 91, shots_against: 100 }
    expect(formatPercent(savePercent({ ...goalie, save_percentage: 0.91 }))).toBe('91.0%')
    expect(formatPercent(savePercent({ saves: 1, shots_against: 200, save_percentage: 0.005 }))).toBe('0.5%')
    expect(formatPercent(savePercent({ saves: 0, shots_against: 10, save_percentage: 0 }))).toBe('0.0%')
    expect(formatPercent(savePercent({ saves: 0, shots_against: 0, save_percentage: null }))).toBe('—')
    expect(formatPercent(savePercent({ ...goalie, save_percentage: null }))).toBe('—')
    expect(formatPercent(statValue({ win_percentage: 0.5 }, 'win_percentage'))).toBe('0.5%')
    expect(formatPercent(statValue({ win_percentage: 100 }, 'win_percentage'))).toBe('100.0%')
  })

  it('switches scope, searches and sorts, and shows empty and null results', async () => {
    loadStatistics.mockResolvedValueOnce({ rows: skaters }).mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ player_id: 11, player_name: 'Terry Day', games_played: 1, saves: 0, shots_against: 0 }] })
    render(<Statistics account={account} />)
    const table = await screen.findByRole('table')
    expect(within(table).getByText('You')).toBeTruthy()
    expect(within(table).getAllByRole('rowheader')[0].textContent).toBe('Alex HartYou')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'hall' } })
    fireEvent.click(screen.getByRole('button', { name: 'Assists sort' }))
    expect(within(table).getAllByRole('rowheader').map(row => row.textContent)).toEqual(['Owen Hall', 'Amelia Hall'])
    fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'career' } })
    expect(await screen.findByText('No statistics are visible for this scope.')).toBeTruthy()
    expect(loadStatistics).toHaveBeenLastCalledWith('skaters', 'career', undefined)
    fireEvent.click(screen.getByRole('tab', { name: 'Goalies' }))
    const goalieTable = await screen.findByRole('table')
    expect(within(goalieTable).getAllByText('—').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('Minimum games played'), { target: { value: '2' } })
    expect(screen.getByText('No statistics match these filters.')).toBeTruthy()
  })

  it('continues pagination when the server caps each request below the requested range', async () => {
    const records = Array.from({ length: 523 }, (_, id) => ({ id }))
    const range = vi.fn((start, end) => Promise.resolve({
      data: records.slice(start, Math.min(start + 100, end + 1)), count: records.length,
    }))
    expect(await readPages(() => ({ range }))).toEqual(records)
    expect(range.mock.calls.map(([start]) => start)).toEqual([0, 100, 200, 300, 400, 500])
  })
})

describe('dashboard and access regression', () => {
  it('matches open requests to a registered position without including unknown positions', () => {
    const requests = [{ position_needed: 'Skater' }, { position_needed: 'Goalie' }, { position_needed: null }]
    expect(matchPosition(requests, 'goalie')).toEqual([requests[1]])
    expect(matchPosition(requests, null)).toEqual([])
  })

  it('shows distinct opening and personal assignment cards with a View All link', async () => {
    const loader = vi.fn().mockResolvedValue({ substitutes: {
      openings: [{ request_id: 1, position_needed: 'Goalie', teamSide: 'home', game: seasonGames[2] }],
      assignments: [],
    } })
    const agent = { ...account, team: null, roles: ['Free agent'], player: { position: 'Goalie' },
      registration: { approval_status: 'Approved' } }
    render(<MemoryRouter><Dashboard account={agent} loader={loader} /></MemoryRouter>)
    expect(await screen.findByText('Goalie needed by Owls')).toBeTruthy()
    expect(screen.getByText('You have no upcoming confirmed assignments.')).toBeTruthy()
    expect(screen.getByRole('link', { name: /view all/i }).getAttribute('href')).toBe('/substitutes')
  })

  it('keeps commissioner metrics and previews without a player activity card for unlinked commissioners', async () => {
    const loader = vi.fn().mockResolvedValue({ management: {
      teams: 4, upcoming: 1, requests: 2, registrations: 3, nextGames: [seasonGames[2]],
    } })
    render(<MemoryRouter><Dashboard account={{ ...account, playerId: null, team: null, roles: ['Commissioner'] }}
      loader={loader} /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Commissioner Home' })).toBeTruthy()
    expect(await screen.findByText('Next league games')).toBeTruthy()
    expect(screen.getByText('South Rink')).toBeTruthy()
    expect(screen.getByText('Pending substitute requests')).toBeTruthy()
    expect(screen.queryByText('Player activity')).toBeNull()
  })

  it.each([
    ['/statistics', { linked: false }, 'League access required'],
    ['/commissioner', account, 'Page access restricted'],
  ])('enforces protection for %s', async (path, mapping, title) => {
    loadAccount.mockResolvedValue(mapping)
    supabase.auth.onAuthStateChange.mockImplementation(callback => {
      callback('INITIAL_SESSION', { user: { id: 'test-user', email: 'test@example.test' } })
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    })
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy()
    expect(loadStatistics).not.toHaveBeenCalled()
  })
})


describe('Phase 2.1 display regressions', () => {
  it('separates skaters and goalies and counts goalie offense once in team totals', () => {
    render(<TeamBoxScore title="Comets" rows={[
      { player_id: 1, player: { first_name: 'Abby' }, goals: 0, assists: 2, penalty_minutes: 0 },
      { player_id: 2, player: { first_name: 'Zoe' }, goals: 2, assists: 0, penalty_minutes: 2, is_sub: true },
      { player_id: 3, player: { first_name: 'Pat', position: 'Skater' }, position_played: 'Goalie',
        goals: 1, assists: 1, penalty_minutes: 0, shots_against: 10, saves: 8 },
      { player_id: 4, player: { first_name: 'Kim', position: 'Goalie' }, shots_against: 0, saves: 0 },
    ]} />)
    const skaters = within(screen.getByRole('table', { name: 'Skaters' }))
    expect(skaters.getAllByRole('rowheader').map(row => row.textContent)).toEqual(['ZoeSubstitute', 'Abby', 'Team totals'])
    expect(within(skaters.getByText('Team totals').closest('tr')).getAllByRole('cell').map(cell => cell.textContent))
      .toEqual(['3', '3', '6', '2'])
    const goalies = within(screen.getByRole('table', { name: 'Goalies' }))
    expect(goalies.getByText('1 G · 1 A · 0 PIM')).toBeTruthy()
    expect(within(goalies.getByText('Kim').closest('tr')).getAllByRole('cell').at(-1).textContent).toBe('—')
    expect(within(goalies.getByText('Goalie totals').closest('tr')).getAllByRole('cell').map(cell => cell.textContent))
      .toEqual(['10', '8', '2', '80.0%'])
  })

  it('shows core statistics with an affiliation warning', async () => {
    loadStatistics.mockResolvedValue({ rows: skaters, affiliationWarning: 'Affiliations unavailable.' })
    render(<Statistics account={account} />)
    expect(await screen.findByText('Affiliations unavailable.')).toBeTruthy()
    expect(within(await screen.findByRole('table')).getByText('Alex Hart')).toBeTruthy()
  })

  it('shows season affiliations and leaves Team out of career reports', async () => {
    loadStatistics.mockResolvedValueOnce({ rows: [
      { ...skaters[0], affiliation: { teams: [{ id: 30, team_name: 'Comets' }], former: true } },
      { ...skaters[1], affiliation: { teams: [], isFreeAgent: true } },
    ] }).mockResolvedValueOnce({ rows: skaters })
    render(<Statistics account={account} />)
    const seasonTable = within(await screen.findByRole('table'))
    expect(seasonTable.getByRole('columnheader', { name: 'Team' })).toBeTruthy()
    expect(seasonTable.getByText('Comets')).toBeTruthy()
    expect(seasonTable.getByText('Former roster')).toBeTruthy()
    expect(seasonTable.getByText('FA')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'career' } })
    const careerTable = within(await screen.findByRole('table'))
    expect(careerTable.queryByRole('columnheader', { name: 'Team' })).toBeNull()
  })

  it('explains the displayed team rank and abbreviated statistics', async () => {
    loadStatistics.mockImplementation(async tab => ({ rows: tab === 'teams'
      ? [{ team_season_id: 30, team_name: 'Comets', isMyTeam: true }] : [] }))
    render(<Statistics account={account} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Teams' }))
    const table = within(await screen.findByRole('table'))
    expect(table.getByRole('button', { name: 'Substitute appearances sort' }).textContent).toBe('Subs')
    expect(table.getByText('My Team')).toBeTruthy()
    expect(screen.getByText(/Rank follows the selected sort order/)).toBeTruthy()
    expect(screen.getByText('Column definitions')).toBeTruthy()
  })

  it('distinguishes separate substitute requests for the same team, position, and game', async () => {
    const request = { game_id: 3, position_needed: 'Goalie', teamSide: 'home', game: seasonGames[2] }
    const loader = vi.fn().mockResolvedValue({ substitutes: {
      openings: [{ ...request, request_id: 41 }, { ...request, request_id: 42 }], assignments: [],
    } })
    const agent = { ...account, team: null, roles: ['Free agent'], player: { position: 'Goalie' },
      registration: { approval_status: 'Approved' } }
    render(<MemoryRouter><Dashboard account={agent} loader={loader} /></MemoryRouter>)
    expect(await screen.findByText(/Request #41/)).toBeTruthy()
    expect(screen.getByText(/Request #42/)).toBeTruthy()
  })
})
