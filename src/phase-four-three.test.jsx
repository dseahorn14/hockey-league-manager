import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { supabase } from './data'
import { ActionNotice, PlayerActions } from './player-actions'
import { AdminReports, demandTotals } from './admin-reports'
import { GameEditor } from './game-management'
import { RosterAdmin } from './roster-admin'
import { SchedulingAdmin } from './scheduling-admin'
import { TeamSeasonAdmin } from './team-season-admin'
import { canManageGame, mountainTimestamp, postseasonPairings, schedulingError, scoreError } from './admin-rules'
import { formatRegistrationDate } from './registration'
import { calendarDateError, nextCalendarDate, parseCalendarDate, parseClockTime } from './date-input'
import { PageErrorBoundary } from './page-error-boundary'
import { loadAdminCatalog, loadAdminReportData, loadAdminRosterData, loadAdminSchedule, loadAdminSeasons,
  loadGamesInWindow, loadPlayerHistory, loadPersistedParticipation, loadStatEntry, statisticsCandidates } from './admin-data'

vi.mock('./data', async importOriginal => ({
  ...await importOriginal(),
  supabase: { rpc: vi.fn(), from: vi.fn() },
}))
vi.mock('./admin-data', async importOriginal => ({
  ...await importOriginal(),
  loadAdminCatalog: vi.fn(), loadAdminReportData: vi.fn(), loadAdminRosterData: vi.fn(),
  loadAdminSchedule: vi.fn(), loadAdminSeasons: vi.fn(), loadGamesInWindow: vi.fn(),
  loadPlayerHistory: vi.fn(), loadPersistedParticipation: vi.fn(), loadStatEntry: vi.fn(),
}))

const season = { season_id: 4, name: 'Winter', year: 2099, start_date: '2025-01-01', end_date: '2099-02-01' }
const admin = { linked: true, playerId: 10, roles: ['Commissioner'], season: { active: season, browsing: season, seasons: [season] } }
const home = { team_season_id: 8, team_id: 3, season_id: 4, captain_id: 10, active: true,
  team: { team_name: 'Comets', team_color: '#224499' } }
const away = { ...home, team_season_id: 9, team_id: 4, captain_id: 31, team: { team_name: 'Owls' } }
const captain = { ...admin, roles: ['Captain', 'Rostered player'], team: home }
const game = { game_id: 6, season_id: 4, home_team_season_id: 8, away_team_season_id: 9,
  home_team_name: 'Comets', away_team_name: 'Owls', rink_id: 3, rink_name: 'East Rink',
  start_time: '2025-12-06T22:00:00Z', status: 'Completed', game_type: 'Regular', home_score: 2, away_score: 1 }
const player = (id, first, position) => ({ player_id: id, first_name: first, last_name: 'Fixture', position })
const dana = player(10, 'Dana', 'Skater')
const cam = player(11, 'Cam', 'Skater')
const rin = player(12, 'Rin', 'Goalie')
const kai = player(13, 'Kai', 'Skater')
const teams = [
  { team_id: 3, team_name: 'Comets', team_color: '#224499' }, { team_id: 4, team_name: 'Owls', team_color: '#116644' },
]
const roster = { teams: [home, away], players: [dana, cam, rin, kai], applications: [], members: [
  { team_season_id: 8, player_id: 10, active: true, joined_date: '2025-02-01' },
  { team_season_id: 8, player_id: 11, active: true, joined_date: '2025-02-10' },
  { team_season_id: 8, player_id: 12, active: false, joined_date: '2025-02-12' },
] }
const match = { game_id: 6, season_id: 4, start_time: game.start_time, home_score: 2, away_score: 1,
  recorded_home_goals: 1, recorded_away_goals: 1, home_goal_difference: 1, away_goal_difference: 0, validation_status: 'Discrepancy' }

function mount(node) {
  return render(<MemoryRouter><PlayerActions><ActionNotice />{node}</PlayerActions></MemoryRouter>)
}
function change(label, value, scope = screen) {
  fireEvent.change(scope.getByLabelText(label), { target: { value } })
}
function click(name, scope = screen) {
  fireEvent.click(scope.getByRole('button', { name, exact: true }))
}
function expectRpc(name, args) {
  return waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith(name, args))
}

beforeEach(() => {
  supabase.rpc.mockImplementation(async rpc => ({ data: rpc === 'get_player_email' ? 'fixture@example.invalid' :
    rpc === 'create_player' ? 74 : rpc === 'process_expired_requests' ? 3 : null }))
  loadAdminSeasons.mockResolvedValue([season])
  loadAdminRosterData.mockResolvedValue(roster)
  loadAdminCatalog.mockResolvedValue({ seasons: [season], teams, registrations: [home] })
  loadAdminSchedule.mockResolvedValue({ teams: [home, away], rinks: [{ rink_id: 3, name: 'East Rink' }],
    games: [game, { ...game, game_id: 7, status: 'Scheduled', start_time: '2099-01-03T18:00:00Z' }], standings: [] })
  loadGamesInWindow.mockResolvedValue([])
  loadPlayerHistory.mockResolvedValue(true)
  loadAdminReportData.mockResolvedValue({ validation: [match], games: [game], demand: [
    { game_id: 6, game_time: '15:00:00', game_type: 'Regular', time_category: 'Afternoon', substitute_requests: 4, filled_requests: 2, skater_requests: 3, goalie_requests: 1, expired_requests: 1 },
    { game_id: 8, game_time: '22:00:00', game_type: 'Postseason', time_category: 'Late Night', substitute_requests: 1, filled_requests: 1 },
  ] })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('administrator and captain game rules', () => {
  it('restricts captains to their games and their own team statistics', () => {
    expect(canManageGame(captain, game)).toBe(true)
    expect(canManageGame(captain, game, 8)).toBe(true)
    expect(canManageGame(captain, game, 9)).toBe(false)
    expect(canManageGame(captain, { ...game, season_id: 99 })).toBe(false)
    expect(canManageGame(captain, { ...game, home_team_season_id: 31 })).toBe(false)
    expect(canManageGame(admin, game, 9)).toBe(true)
    expect(canManageGame({ ...admin, roles: ['Rostered player'] }, game)).toBe(false)
  })

  it('honors Mountain Time date boundaries, winter and summer offsets and invalid DST wall times', () => {
    expect(mountainTimestamp('2026-12-05', '23:00')).toBe('2026-12-06T06:00:00.000Z')
    expect(mountainTimestamp('2026-07-04', '10:30')).toBe('2026-07-04T16:30:00.000Z')
    expect(mountainTimestamp('2026-03-08', '02:30')).toBeNull()
    expect(formatRegistrationDate('2026-12-03')).toBe('Dec 3, 2026')
    expect(formatRegistrationDate('2026-12-03T01:00:00Z')).toBe('Dec 2, 2026')
  })

  it('protects score entry and only suggests postseason pairings for final standings', () => {
    expect(scoreError({ ...game, game_type: 'Postseason' }, '2', '2')).toMatch(/winner/)
    expect(scoreError(game, '2', '2')).toBeNull()
    expect(scoreError({ ...game, status: 'Canceled' }, '2', '1')).toMatch(/Only scheduled or completed/)
    expect(scoreError({ ...game, start_time: '2099-01-01T01:00:00Z' }, '2', '1')).toMatch(/slot ends/)
    const standings = Array.from({ length: 10 }, (_, i) => ({ standing_rank: i + 1, team_season_id: i + 20 }))
    const teams = standings.map(row => ({ ...row, active: true }))
    const fixtures = teams.flatMap((home, i) => teams.slice(i + 1).map(away => ({
      ...game, home_team_season_id: home.team_season_id, away_team_season_id: away.team_season_id,
    })))
    expect(postseasonPairings(fixtures, standings, teams).map(pair => pair.map(row => row.standing_rank)))
      .toEqual([[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]])
    expect(postseasonPairings(fixtures.slice(1), standings, teams)).toEqual([])
    expect(postseasonPairings([...fixtures.slice(1), { ...fixtures[0], status: 'Scheduled' }], standings, teams)).toEqual([])
    expect(postseasonPairings([...fixtures.slice(1), fixtures[1]], standings, teams)).toEqual([])
    expect(postseasonPairings([...fixtures, { ...fixtures[0], status: 'Canceled' }], standings, teams)).toHaveLength(5)
    expect(postseasonPairings(fixtures, standings, teams.slice(1))).toEqual([])
    expect(postseasonPairings(fixtures, [...standings.slice(1), standings[1]], teams)).toEqual([])
    const draft = { date: '2099-01-03', time: '12:00', rink: '3', home: '8', away: '9', type: 'Regular' }
    expect(schedulingError(draft, season, [home, away], [{ ...game, start_time: '2099-01-03T19:20:00Z' }])).toMatch(/overlaps/)
    expect(schedulingError({ ...draft, type: 'Postseason' }, season, [home, away], [{ ...game, game_type: 'Postseason' }])).toMatch(/already/)
  })
})

describe('commissioner player and roster operations', () => {
  it('creates a player through the documented RPC and confirms first', async () => {
    mount(<RosterAdmin account={admin} />)
    fireEvent.click(await screen.findByRole('button', { name: 'New player' }))
    change('First name', '  New ')
    change('Last name', ' Fixture ')
    change('Email address', 'fresh@example.invalid')
    change('Player position', 'Goalie')
    click('Review new player')
    expect(supabase.rpc).not.toHaveBeenCalled()
    click('Create player')
    await expectRpc('create_player', { p_first_name: 'New', p_last_name: 'Fixture', p_email: 'fresh@example.invalid', p_position: 'Goalie' })
    expect(await screen.findByText('Player record created (ID 74).')).toBeTruthy()
  })

  it('retrieves authorized email and preserves position when editing players with recorded games', async () => {
    mount(<RosterAdmin account={admin} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Dana Fixture' }))
    await screen.findByRole('heading', { name: 'Edit player' })
    expect(screen.getByLabelText('Email address').value).toBe('fixture@example.invalid')
    expect(screen.getByLabelText('Player position').disabled).toBe(true)
    change('First name', 'Dane')
    click('Review player changes')
    click('Save player')
    await expectRpc('get_player_email', { p_player_id: 10 })
    await expectRpc('update_player', { p_player_id: 10, p_first_name: 'Dane', p_last_name: 'Fixture',
      p_email: 'fixture@example.invalid', p_position: 'Skater' })
  })

  it.each([
    ['Deactivate', 'set_roster_member_status', { p_player_id: 11, p_active: false }],
    ['Reactivate', 'set_roster_member_status', { p_player_id: 12, p_active: true }],
    ['Assign captain', 'assign_team_captain', { p_player_id: 11 }],
    ['Add roster member', 'add_roster_member', { p_player_id: 13, p_joined_date: '2026-12-03' }],
  ])('confirms %s and calls the secured roster RPC', async (button, rpc, args) => {
    mount(<RosterAdmin account={admin} />)
    await screen.findByRole('heading', { name: 'Active roster' })
    if (button === 'Assign captain') change('New captain', '11')
    if (button === 'Add roster member') {
      change('Eligible player', '13'); change('Joining date', '2026-12-03')
    }
    click(button)
    expect(supabase.rpc).not.toHaveBeenCalled()
    click('Confirm')
    await expectRpc(rpc, { p_team_season_id: 8, ...args })
  })

  it('keeps past rosters read-only', async () => {
    loadAdminSeasons.mockResolvedValue([{ ...season, end_date: '2020-01-01' }])
    mount(<RosterAdmin account={admin} />)
    expect(await screen.findByText('This roster is read-only.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Deactivate' })).toBeNull()
  })
})

describe('teams, seasons, and scheduling', () => {
  it('creates and edits shared team identities', async () => {
    mount(<TeamSeasonAdmin account={admin} />)
    const edit = (await screen.findByRole('heading', { name: 'Edit team identity' })).closest('form')
    const create = screen.getByRole('heading', { name: 'Create team' }).closest('form')
    change('Team name', 'Foxes', within(create))
    click('Create team', within(create))
    await expectRpc('create_team', { p_team_name: 'Foxes', p_team_color: '#2563eb' })
    await screen.findByText('Team created.')
    const currentEdit = (await screen.findByRole('heading', { name: 'Edit team identity' })).closest('form')
    expect(edit).toBeTruthy()
    change('Team name', 'Bright Comets', within(currentEdit))
    click('Save team identity', within(currentEdit))
    await expectRpc('update_team', { p_team_id: 3, p_team_name: 'Bright Comets', p_team_color: '#224499' })
  })

  it('creates a season from explicit dates', async () => {
    mount(<TeamSeasonAdmin account={admin} />)
    await screen.findByRole('heading', { name: 'Create season' })
    change('Season name', 'Fall')
    change('Season year', '2098')
    change('Start date', '2098-09-01')
    change('End date', '2098-12-01')
    change('League name', 'Fixture league')
    click('Create season')
    await expectRpc('create_season', { p_name: 'Fall', p_year: 2098, p_start_date: '2098-09-01',
      p_end_date: '2098-12-01', p_league: 'Fixture league' })
  })

  it('registers a team and its eligible captain', async () => {
    mount(<TeamSeasonAdmin account={admin} />)
    await screen.findByLabelText('Browse teams')
    change('Browse teams', '4')
    await screen.findByLabelText('Eligible captain')
    change('Eligible captain', '13')
    click('Register team')
    click('Confirm')
    await expectRpc('register_team_season', { p_team_id: 4, p_season_id: 4, p_captain_id: 13 })
  })

  it('previews a game and submits Mountain Time as a UTC instant', async () => {
    mount(<SchedulingAdmin account={admin} />)
    await screen.findByLabelText('Game date')
    change('Game date', '2099-01-10')
    change('Mountain Time start', '23:00')
    change('Home team', '8')
    change('Away team', '9')
    change('Rink', '3')
    expect(await screen.findByText('No games are visible on that date.')).toBeTruthy()
    click('Review game')
    expect(supabase.rpc).not.toHaveBeenCalled()
    click('Schedule game')
    await expectRpc('schedule_game', { p_season_id: 4, p_rink_id: 3, p_home_team_season_id: 8,
      p_away_team_season_id: 9, p_start_time: '2099-01-11T06:00:00.000Z', p_game_type: 'Regular' })
  })

  it('confirms cancellation of an eligible scheduled game', async () => {
    mount(<SchedulingAdmin account={admin} />)
    await screen.findByLabelText('Manage an existing game')
    change('Manage an existing game', '7')
    click('Cancel game')
    expect(screen.getByText(/affects its associated substitute requests/)).toBeTruthy()
    click('Confirm')
    await expectRpc('cancel_game', { p_game_id: 7 })
  })
})

describe('score, statistics, and reports', () => {
  it.each(['Scheduled', 'Completed'])('confirms score entry or correction for a %s game', async status => {
    mount(<GameEditor account={captain} game={{ ...game, status }} />)
    change('Home score', '3')
    change('Away score', '3')
    click('Review final score')
    click('Save score')
    await expectRpc('record_game_score', { p_game_id: 6, p_home_score: 3, p_away_score: 3 })
  })

  it('records participation individually, keeps failed inputs, and counts goals from a substitute goalie once', async () => {
    loadStatEntry.mockResolvedValue({ people: [{ id: 10, player: dana, position: 'Skater' },
      { id: 12, player: rin, position: 'Goalie', substitute: true }], recorded: [
      { team_season_id: 9, player_id: 77, goals: 1 },
    ] })
    const initialRows = [{ team_season_id: 8, player_id: 10, goals: 1 }, { team_season_id: 9, player_id: 77, goals: 1 }]
    loadPersistedParticipation.mockResolvedValueOnce(initialRows)
      .mockResolvedValueOnce([...initialRows, { team_season_id: 8, player_id: 12, goals: 1 }])
    supabase.rpc.mockResolvedValueOnce({}).mockResolvedValueOnce({ error: { message: 'Player conflict' }, status: 400 })
      .mockResolvedValueOnce({})
    mount(<GameEditor account={captain} game={game} />)
    expect(screen.queryByLabelText('Statistics team')).toBeNull()
    const skater = (await screen.findByText('Dana Fixture', { selector: 'summary' })).closest('details')
    const goalie = screen.getByText('Rin Fixture', { selector: 'summary' }).closest('details')
    skater.open = true; goalie.open = true
    change('Goals', '1', within(skater))
    click('Record appearance and statistics', within(skater))
    await expectRpc('record_player_statistics', { p_game_id: 6, p_team_season_id: 8, p_player_id: 10,
      p_goals: 1, p_assists: 0, p_penalty_minutes: 0, p_saves: 0, p_shots_against: 0 })
    change('Goals', '1', within(goalie))
    change('Shots against', '15', within(goalie))
    change('Saves', '14', within(goalie))
    click('Record appearance and statistics', within(goalie))
    expect((await screen.findByRole('alert')).textContent).toContain('Player conflict')
    expect(within(goalie).getByLabelText('Saves').value).toBe('14')
    click('Record appearance and statistics', within(goalie))
    await expectRpc('record_player_statistics', { p_game_id: 6, p_team_season_id: 8, p_player_id: 12,
      p_goals: 1, p_assists: 0, p_penalty_minutes: 0, p_saves: 14, p_shots_against: 15 })
    await waitFor(() => expect(screen.getByText('Comets', { selector: 'strong' }).parentElement.textContent).toContain('Recorded 2 · Match'))
  })

  it('uses Denver joining dates and preserves existing appearances and matched substitutes', () => {
    const evening = { ...game, start_time: '2025-12-07T02:00:00Z' }
    const candidates = [
      { player_id: 1, active: true, joined_date: '2025-12-06' },
      { player_id: 2, active: true, joined_date: '2025-12-07' },
      { player_id: 3, active: false, joined_date: '2025-12-01' },
      { player_id: 4, active: false, joined_date: '2025-12-01' },
      { player_id: 5, active: true, joined_date: '2025-12-01' },
      { player_id: 6, active: true, joined_date: '2025-12-01' },
    ]
    const recorded = [{ player_id: 4, team_season_id: 8, position_played: 'Goalie', is_sub: false },
      { player_id: 6, team_season_id: 9 }]
    const requests = [{ absent_player_id: 5, substitute_player_id: 12, position_needed: 'Goalie' },
      { absent_player_id: 3, substitute_player_id: 11, position_needed: 'Goalie' },
      { absent_player_id: 2, substitute_player_id: 13, position_needed: 'Skater' }]
    const people = statisticsCandidates(evening, 8, candidates, recorded, requests,
      candidates.filter(row => row.player_id !== 1).map(row => ({ ...row, active: false })), [rin, cam, kai])
    expect(people.map(person => person.id)).toEqual([1, 12, 4])
    expect(people[1]).toMatchObject({ substitute: true, position: 'Goalie' })
    expect(people[2]).toMatchObject({ saved: recorded[0], position: 'Goalie' })
  })

  it('records the first score and appearance, preserves other drafts, and reconciles after a failed refresh', async () => {
    loadStatEntry.mockResolvedValue({ people: [{ id: 10, player: dana, position: 'Skater' },
      { id: 11, player: cam, position: 'Skater' }], recorded: [] })
    loadPersistedParticipation.mockRejectedValueOnce(new Error('Read unavailable'))
      .mockResolvedValueOnce([{ team_season_id: 8, player_id: 10, goals: 2 }])
    loadAdminSchedule.mockResolvedValueOnce({ teams: [home, away], rinks: [], standings: [],
      games: [{ ...game, status: 'Scheduled', home_score: null, away_score: null }] })
      .mockResolvedValue({ teams: [home, away], rinks: [], standings: [], games: [game] })
    mount(<SchedulingAdmin account={admin} initialGame={game} />)
    await screen.findByRole('heading', { name: 'Record final score' })
    change('Home score', '2')
    change('Away score', '1')
    click('Review final score')
    click('Save score')
    await expectRpc('record_game_score', { p_game_id: 6, p_home_score: 2, p_away_score: 1 })
    const skater = (await screen.findByText('Dana Fixture', { selector: 'summary' })).closest('details')
    const other = screen.getByText('Cam Fixture', { selector: 'summary' }).closest('details')
    skater.open = true
    other.open = true
    change('Goals', '7', within(other))
    change('Goals', '2', within(skater))
    click('Record appearance and statistics', within(skater))
    expect(await screen.findByText(/the totals shown may be stale/i)).toBeTruthy()
    expect(screen.getByText('Statistics saved for Dana Fixture.')).toBeTruthy()
    expect(within(other).getByLabelText('Goals').value).toBe('7')
    click('Retry reconciliation')
    await waitFor(() => expect(screen.getByText('Comets', { selector: 'strong' }).parentElement.textContent)
      .toContain('Recorded 2 · Match'))
    expect(within(other).getByLabelText('Goals').value).toBe('7')
    expect(loadPersistedParticipation.mock.calls).toEqual([[6], [6]])
    expect(supabase.rpc.mock.calls.map(([rpc]) => rpc)).toEqual(['record_game_score', 'record_player_statistics'])
  })

  it('shows empty administrative reports without scheduling or expiration writes', async () => {
    loadAdminReportData.mockResolvedValue({ validation: [], demand: [], games: [] })
    mount(<AdminReports account={admin} />)
    expect(await screen.findByText('No completed games match this filter.')).toBeTruthy()
    expect(screen.getByText('No completed games match these filters.')).toBeTruthy()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('uses weighted fulfillment, filters official reports, and confirms manual expiration', async () => {
    expect(demandTotals([{ substitute_requests: 1, filled_requests: 1 }, { substitute_requests: 9, filled_requests: 0 }]).fulfillment).toBe(10)
    const openGame = vi.fn()
    mount(<AdminReports account={admin} openGame={openGame} />)
    expect(await screen.findByText('Discrepancy', { selector: 'td' })).toBeTruthy()
    click('Manage game')
    expect(openGame).toHaveBeenCalledWith(game)
    change('Validation status', 'Valid')
    expect(screen.getByText('No completed games match this filter.')).toBeTruthy()
    change('Mountain Time category', 'Late Night')
    expect(screen.getByLabelText('Requests at 10:00 PM')).toBeTruthy()
    expect(screen.queryByLabelText('Requests at 3:00 PM')).toBeNull()
    click('Process expired requests')
    expect(supabase.rpc).not.toHaveBeenCalled()
    click('Confirm')
    await expectRpc('process_expired_requests', {})
    expect(await screen.findByText('Processed 3 expired requests.')).toBeTruthy()
  })
})


describe('date-entry regression coverage', () => {
  it.each(['', '2026', '2026-12-', '2026-2-03', '2026-02-29', '2026-04-31', '2026-13-01',
    '2026-00-01', '0000-12-05', '10000-12-05', '2026-12-05\n'])('rejects malformed calendar input %j before conversion', input => {
    expect(parseCalendarDate(input)).toBeNull()
    expect(mountainTimestamp(input, '11:00')).toBeNull()
    expect(nextCalendarDate(input)).toBeNull()
  })

  it.each(['', '1', '12:', '24:00', '10:60', '9:30', '10:30:00', '10:30\n'])('rejects malformed clock input %j', input => {
    expect(parseClockTime(input)).toBeNull()
    expect(mountainTimestamp('2026-12-05', input)).toBeNull()
  })

  it('converts valid wall times without reparsing a locale-formatted year', () => {
    expect(mountainTimestamp('0002-12-05', '00:00')).toBe('0002-12-05T06:59:56.000Z')
    expect(mountainTimestamp('2026-12-05', '23:00')).toBe('2026-12-06T06:00:00.000Z')
    expect(mountainTimestamp('2026-07-04', '10:30')).toBe('2026-07-04T16:30:00.000Z')
    expect(mountainTimestamp('2026-03-08', '02:30')).toBeNull()
    expect(nextCalendarDate('2024-02-29')).toBe('2024-03-01')
    expect(nextCalendarDate('2099-12-31')).toBe('2100-01-01')
    expect(nextCalendarDate('9999-12-31')).toBeNull()
    expect(calendarDateError('0002-12-05', { min: '2025-01-01', max: '2099-02-01' })).toMatch(/2025-01-01/)
  })

  it('queries bookings with the shared game fields and the requested timestamp bounds', async () => {
    const actual = await vi.importActual('./admin-data')
    const query = {
      select: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: [game], count: 1 }),
    }
    supabase.from.mockReturnValue(query)
    const start = '2099-01-10T07:00:00.000Z'
    const end = '2099-01-11T07:00:00.000Z'
    await expect(actual.loadGamesInWindow(start, end)).resolves.toEqual([game])
    expect(supabase.from).toHaveBeenCalledWith('game_details')
    expect(query.select).toHaveBeenCalledWith(expect.stringContaining('start_time'), { count: 'exact' })
    expect(query.gte).toHaveBeenCalledWith('start_time', start)
    expect(query.lt).toHaveBeenCalledWith('start_time', end)
  })

  it('preserves other scheduling inputs and checks bookings only for valid dates', async () => {
    mount(<SchedulingAdmin account={admin} />)
    const date = await screen.findByLabelText('Game date')
    const time = screen.getByLabelText('Mountain Time start')
    const review = screen.getByRole('button', { name: 'Review game' })
    change('Home team', '8')
    change('Away team', '9')
    change('Rink', '3')
    change('Mountain Time start', '23:00')
    expect(review.disabled).toBe(true)
    expect(screen.queryByText('Enter the game date.')).toBeNull()

    change('Game date', '0002-12-05')
    expect(review.disabled).toBe(true)
    fireEvent.blur(date)
    expect(screen.getByText('Choose a game date from 2025-01-01 through 2099-02-01.')).toBeTruthy()
    change('Game date', '10000-12-05')
    expect(review.disabled).toBe(true)
    expect(screen.getByText('Enter a valid game date with a four-digit year.')).toBeTruthy()
    change('Game date', '')
    expect(screen.getByText('Enter the game date.')).toBeTruthy()
    expect(screen.getByLabelText('Home team').value).toBe('8')
    expect(screen.getByLabelText('Away team').value).toBe('9')
    expect(screen.getByLabelText('Rink').value).toBe('3')
    expect(time.value).toBe('23:00')
    expect(loadGamesInWindow).not.toHaveBeenCalled()

    change('Game date', '2099-01-10')
    await waitFor(() => expect(review.disabled).toBe(false))
    expect(loadGamesInWindow).toHaveBeenCalledExactlyOnceWith('2099-01-10T07:00:00.000Z', '2099-01-11T07:00:00.000Z')
    change('Mountain Time start', '')
    fireEvent.blur(time)
    expect(review.disabled).toBe(true)
    expect(screen.getByText('Enter the Mountain Time start.')).toBeTruthy()
    change('Mountain Time start', '04:00')
    expect(review.disabled).toBe(true)
    expect(screen.getByText('Choose a start between 10:30 AM and 11:00 PM Mountain Time.')).toBeTruthy()
    change('Mountain Time start', '23:00')
    expect(review.disabled).toBe(false)
    click('Review game')
    expect(screen.getByText('11:00 PM MST')).toBeTruthy()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('keeps season details while a year or date range is invalid', async () => {
    mount(<TeamSeasonAdmin account={admin} />)
    const create = within((await screen.findByRole('heading', { name: 'Create season' })).closest('form'))
    change('League name', 'Fixture league', create)
    change('Season year', '10000', create)
    change('Start date', '2098-12-01', create)
    change('End date', '2098-09-01', create)
    fireEvent.blur(create.getByLabelText('Season year'))
    fireEvent.blur(create.getByLabelText('End date'))
    expect(create.getByText('Enter a season year from 1900 through 9999.')).toBeTruthy()
    expect(create.getByText('Choose an end date on or after the start date.')).toBeTruthy()
    expect(create.getByRole('button', { name: 'Create season' }).disabled).toBe(true)
    change('Season year', '2098', create)
    change('End date', '', create)
    expect(create.getByRole('button', { name: 'Create season' }).disabled).toBe(true)
    expect(create.getByLabelText('League name').value).toBe('Fixture league')
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('disables adding a roster member for an invalid or cleared joining date', async () => {
    mount(<RosterAdmin account={admin} />)
    const date = await screen.findByLabelText('Joining date')
    change('Eligible player', '13')
    change('Joining date', '0002-12-05')
    fireEvent.blur(date)
    expect(screen.getByText('Choose a joining date from 2025-01-01 through 2099-02-01.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add roster member' }).disabled).toBe(true)
    change('Joining date', '')
    expect(screen.getByText('Enter the joining date.')).toBeTruthy()
    expect(screen.getByLabelText('Eligible player').value).toBe('13')
    expect(screen.getByRole('button', { name: 'Add roster member' }).disabled).toBe(true)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('isolates a page rendering failure and lets the user retry', () => {
    let fails = true
    function FaultyPage() {
      if (fails) throw new RangeError('Invalid time value')
      return <h1>Scheduling recovered</h1>
    }
    render(<><nav aria-label="League navigation" /><PageErrorBoundary><FaultyPage /></PageErrorBoundary></>,
      { onCaughtError: vi.fn() })
    expect(screen.getByRole('navigation', { name: 'League navigation' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('This page could not be displayed')
    fails = false
    click('Try again')
    expect(screen.getByRole('heading', { name: 'Scheduling recovered' })).toBeTruthy()
  })
})
