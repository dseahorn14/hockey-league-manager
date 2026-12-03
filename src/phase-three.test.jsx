import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './app'
import { Attendance } from './attendance'
import { loadAccount, supabase } from './data'
import { MyTeam } from './my-team'
import { ActionNotice, PlayerActions } from './player-actions'
import { loadAttendance, loadMyTeam, loadMyTeams, loadRegistration, loadSubstituteHub } from './player-data'
import { attendanceGroups, canEditAttendance, claimBlock, filterOpenings, hour } from './player-rules'
import { scheduleGroups } from './reports'
import { SubstituteHub } from './substitute-hub'

vi.mock('./data', async importOriginal => ({
  ...await importOriginal(),
  supabase: { rpc: vi.fn(), auth: { onAuthStateChange: vi.fn() } },
  loadAccount: vi.fn(),
}))

vi.mock('./player-data', async importOriginal => ({
  ...await importOriginal(),
  loadAttendance: vi.fn(), loadMyTeam: vi.fn(), loadMyTeams: vi.fn(),
  loadRegistration: vi.fn(), loadSubstituteHub: vi.fn(),
}))

const season = { season_id: 1, name: 'Winter', year: 2026 }
const team = { team_season_id: 40, captain_id: 5, team: { team_name: 'Comets', team_color: '#101010' } }
const alex = { player_id: 5, first_name: 'Alex', last_name: 'Shaw', position: 'Skater' }
const goalie = { player_id: 8, first_name: 'Kim', last_name: 'Bell', position: 'Goalie' }
const linked = {
  linked: true, playerId: alex.player_id, player: alex, team: null, roles: ['Linked player'],
  season: { active: season, browsing: season, seasons: [season] },
}
const captain = { ...linked, roles: ['Captain', 'Rostered player'], team }
const agent = { ...linked, roles: ['Free agent'], registration: { approval_status: 'Approved' } }
const roster = [
  { player_id: alex.player_id, active: true, player: alex },
  { player_id: goalie.player_id, active: true, player: goalie },
]
const game = {
  game_id: 22, season_id: 1, status: 'Scheduled', start_time: new Date(Date.now() + 30 * hour).toISOString(),
  home_team_season_id: 40, away_team_season_id: 41, home_team_name: 'Comets', away_team_name: 'Owls',
  rink_id: 9, rink_name: 'North Rink',
}
const opening = {
  request_id: 77, game_id: 22, game, teamId: 40, teamSide: 'home', status: 'Open',
  position_needed: 'Skater', approved_at: new Date(Date.now() - hour).toISOString(), absent_player_id: 9,
}
const assignment = { ...opening, status: 'Filled', substitute_player_id: alex.player_id }

function withActions(view) {
  return render(<MemoryRouter><PlayerActions><ActionNotice />{view}</PlayerActions></MemoryRouter>)
}

beforeEach(() => {
  supabase.rpc.mockResolvedValue({ error: null })
  loadRegistration.mockResolvedValue(null)
  loadAttendance.mockResolvedValue({ roster, attendance: [], substitutes: [] })
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('player operations rules', () => {
  it('sorts all schedule filters oldest first, and supports newest first for My Team', () => {
    const rows = [
      { ...game, game_id: 3, status: 'Completed', start_time: '2026-10-02T02:00:00Z' },
      { ...game, game_id: 2, status: 'Completed', start_time: '2026-10-01T22:00:00Z' },
    ]
    const filters = { status: 'Completed', mine: true }
    const ids = order => scheduleGroups(rows, { ...filters, dateOrder: order }, [40])
      .flatMap(([, games]) => games.map(row => row.game_id))
    expect(ids(undefined)).toEqual([2, 3])
    expect(ids('newest')).toEqual([3, 2])
  })

  it('groups active players only and distinguishes unanswered attendance', () => {
    const groups = attendanceGroups([...roster, { player_id: 9, active: false }], [
      { player_id: 5, response: 'In' }, { player_id: 9, response: 'Out' }, { player_id: 10, response: 'In' },
    ])
    expect(groups.In.map(row => row.player_id)).toEqual([5])
    expect(groups.Out).toEqual([])
    expect(groups['No Response'].map(row => row.player_id)).toEqual([8])
  })

  it('limits attendance to upcoming games for the current team and eligible season', () => {
    expect(canEditAttendance(captain, game)).toBe(true)
    expect(canEditAttendance(agent, game)).toBe(false)
    for (const fields of [{ status: 'Completed' }, { status: 'Canceled' }, { season_id: 2 },
      { start_time: '2020-01-01T00:00:00Z' }, { home_team_season_id: 42 }]) {
      expect(canEditAttendance(captain, { ...game, ...fields })).toBe(false)
    }
  })

  it('filters openings and indicates roster priority, own-team, self, and overlap restrictions', () => {
    const goalieOpening = { ...opening, request_id: 78, position_needed: 'Goalie' }
    expect(filterOpenings([opening, goalieOpening], { position: 'Skater', team: '40', rink: '9' })).toEqual([opening])
    expect(filterOpenings([opening], { date: '2020-01-01' })).toEqual([])
    expect(claimBlock(agent, opening, [])).toBeNull()
    expect(claimBlock(captain, opening, [])).toMatch(/own team/)
    expect(claimBlock({ ...captain, team: { team_season_id: 44 } }, opening, [])).toMatch(/priority/)
    expect(claimBlock(agent, { ...opening, absent_player_id: 5 }, [])).toMatch(/yourself/)
    expect(claimBlock(agent, opening, [assignment])).toMatch(/already/)
    expect(claimBlock(agent, opening, [{ ...assignment, game_id: 90, game: {
      ...game, start_time: new Date(Date.parse(game.start_time) + 30 * 60 * 1000).toISOString(),
    } }])).toMatch(/overlaps/)
  })
})

describe('My Team and attendance', () => {
  it('renders skaters, goalie, captain and current player labels', async () => {
    loadMyTeams.mockResolvedValue([team])
    loadMyTeam.mockResolvedValue({
      roster, standing: { standing_rank: 2, wins: 4, losses: 1, ties: 2, points: 10 }, games: [game], captain: alex,
    })
    withActions(<MyTeam account={captain} />)
    expect(await screen.findByRole('heading', { name: 'Active roster 2' })).toBeTruthy()
    const own = screen.getByText('Alex Shaw', { selector: 'li strong' }).closest('li')
    expect(within(own).getByText('Captain')).toBeTruthy()
    expect(within(own).getByText('You')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Skaters 1 / 15' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Goalies 1 / 1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Details & attendance' })).toBeTruthy()
  })

  it('confirms Out, sends only authenticated-player arguments, and refreshes trigger results', async () => {
    loadAttendance.mockResolvedValueOnce({ roster, attendance: [], substitutes: [] })
      .mockResolvedValueOnce({ roster, attendance: [{ player_id: 5, response: 'Out' }],
        substitutes: [], ownRequest: { status: 'Pending' } })
    withActions(<Attendance account={captain} game={game} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Out' }))
    expect(screen.getByText(/more than 24 hours before start creates a pending/)).toBeTruthy()
    expect(supabase.rpc).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Out' }))
    expect(await screen.findByText('Attendance saved as Out.')).toBeTruthy()
    expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('set_player_availability', { p_game_id: 22, p_response: 'Out' })
    expect(await screen.findByText('Pending')).toBeTruthy()
    expect(loadAttendance).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Out' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps confirmed attendance on rejection and prevents duplicate submissions', async () => {
    let finish
    supabase.rpc.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    withActions(<Attendance account={captain} game={game} />)
    const button = await screen.findByRole('button', { name: 'In' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(button.disabled).toBe(true)
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
    await act(async () => finish({ error: { message: 'A replacement is already assigned.' }, status: 400 }))
    expect(screen.getByRole('alert').textContent).toContain('A replacement is already assigned.')
    expect(screen.getByRole('button', { name: 'No Response' }).getAttribute('aria-pressed')).toBe('true')
    expect(loadAttendance).toHaveBeenCalledTimes(1)
  })

  it('disables withdrawing an Out response after a substitute is confirmed', async () => {
    loadAttendance.mockResolvedValue({ roster, attendance: [{ player_id: 5, response: 'Out' }],
      substitutes: [], ownRequest: { status: 'Filled' } })
    withActions(<Attendance account={captain} game={game} />)
    expect((await screen.findByRole('button', { name: 'In' })).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'No Response' }).disabled).toBe(true)
  })
})

describe('substitute hub', () => {
  it('defaults to the player position, shows priority, and refreshes after claiming or canceling', async () => {
    const goalieOpening = { ...opening, request_id: 78, position_needed: 'Goalie' }
    loadRegistration.mockResolvedValue({ approval_status: 'Approved' })
    loadSubstituteHub.mockResolvedValueOnce({ requests: [opening, goalieOpening], assignments: [], teamRequests: [] })
      .mockResolvedValueOnce({ requests: [goalieOpening], assignments: [assignment], teamRequests: [] })
      .mockResolvedValueOnce({ requests: [opening, goalieOpening], assignments: [], teamRequests: [] })
    withActions(<SubstituteHub account={agent} />)
    expect(await screen.findByText('Free agent priority', { exact: true })).toBeTruthy()
    expect(screen.getByLabelText('Position').value).toBe('Skater')
    expect(screen.queryByText('Request #78')).toBeNull()
    expect(screen.queryByRole('button', { name: 'My team’s requests' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Claim opening' }))
    expect(screen.getByText(/Team Comets · Comets vs Owls · North Rink/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm claim' }))
    expect(await screen.findByText('Substitute assignment confirmed.')).toBeTruthy()
    expect(supabase.rpc).toHaveBeenNthCalledWith(1, 'claim_substitute', { p_request_id: 77 })
    await waitFor(() => expect(screen.queryByText('Request #77')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'My confirmed assignments' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel assignment' }))
    expect(screen.getByText(/reopens and keeps its original/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText('Substitute assignment canceled.')).toBeTruthy()
    expect(supabase.rpc).toHaveBeenNthCalledWith(2, 'cancel_my_substitute', { p_request_id: 77 })
    await screen.findByText('No confirmed assignments are visible.')
    expect(loadSubstituteHub).toHaveBeenCalledTimes(3)
  })

  it('explains claim races and leaves the last confirmed request list visible', async () => {
    loadRegistration.mockResolvedValue({ approval_status: 'Approved' })
    loadSubstituteHub.mockResolvedValue({ requests: [opening], assignments: [], teamRequests: [] })
    supabase.rpc.mockResolvedValue({ error: { message: 'Request is no longer open' }, status: 400 })
    withActions(<SubstituteHub account={agent} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Claim opening' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm claim' }))
    expect((await screen.findByRole('alert')).textContent).toContain('may have been claimed already')
    expect(screen.getByText('Request #77')).toBeTruthy()
    expect(loadSubstituteHub).toHaveBeenCalledTimes(1)
  })

  it('shows team request status without captain approval actions', async () => {
    loadSubstituteHub.mockResolvedValue({ requests: [opening], assignments: [], teamRequests: [{ ...opening, status: 'Pending' }] })
    withActions(<SubstituteHub account={captain} />)
    expect(await screen.findByText(/involves your own team/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'My team’s requests' }))
    expect(screen.getByText('Pending')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /approve|claim|cancel assignment/i })).toBeNull()
  })

  it('submits a free agent application once and displays the refreshed Pending status', async () => {
    loadRegistration.mockResolvedValueOnce(null).mockResolvedValueOnce({ approval_status: 'Pending', registration_date: '2026-12-01' })
    loadSubstituteHub.mockResolvedValue({ requests: [], assignments: [], teamRequests: [] })
    withActions(<SubstituteHub account={linked} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Submit application' }))
    expect(await screen.findByText('Free agent application submitted.')).toBeTruthy()
    expect(await screen.findByText('Pending')).toBeTruthy()
    expect(screen.getByText('Applied Dec 1, 2026')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Submit application' })).toBeNull()
    expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('submit_free_agent_registration', { p_season_id: 1 })
  })

  it('prompts for sign-in when a mutation fails because the session expired', async () => {
    loadSubstituteHub.mockResolvedValue({ requests: [], assignments: [], teamRequests: [] })
    supabase.rpc.mockResolvedValue({ error: { message: 'JWT expired', code: 'PGRST301' }, status: 401 })
    withActions(<SubstituteHub account={linked} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Submit application' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Sign in again')
    expect(screen.getByText('No application')).toBeTruthy()
    expect(loadRegistration).toHaveBeenCalledTimes(1)
  })

  it('does not offer reapplication for rejected registrations', async () => {
    loadRegistration.mockResolvedValue({ approval_status: 'Rejected' })
    loadSubstituteHub.mockResolvedValue({ requests: [], assignments: [], teamRequests: [] })
    withActions(<SubstituteHub account={linked} />)
    expect(await screen.findByText('Rejected')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Submit application' })).toBeNull()
  })

  it('blocks unlinked accounts from the new operation routes', async () => {
    loadAccount.mockResolvedValue({ linked: false })
    supabase.auth.onAuthStateChange.mockImplementation(callback => {
      callback('INITIAL_SESSION', { user: { id: 'test-user' } })
      return { data: { subscription: { unsubscribe() {} } } }
    })
    render(<MemoryRouter initialEntries={['/substitutes']}><App /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'League access required' })).toBeTruthy()
    expect(loadSubstituteHub).not.toHaveBeenCalled()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })
})


describe('Phase 3.1 player experience', () => {
  const pastSeason = { season_id: 2, name: 'Fall', year: 2025 }
  const completedGame = (id, day) => ({ ...game, game_id: id, status: 'Completed',
    start_time: '2025-12-' + String(day).padStart(2, '0') + 'T02:30:00Z', home_score: 4, away_score: 2 })

  it('shows Mountain Time dates on collapsed games and keeps current and historical results ordered', async () => {
    const laterGame = { ...game, game_id: 30, start_time: new Date(Date.parse(game.start_time) + hour).toISOString() }
    const olderGames = [8, 6, 4, 2, 7, 3].map(day => completedGame(day, day))
    loadMyTeams.mockResolvedValue([team])
    loadMyTeam.mockResolvedValueOnce({
      roster, standing: { games_played: 12 }, games: [laterGame, completedGame(25, 10), game, completedGame(24, 9)], captain: alex,
    }).mockResolvedValueOnce({ roster, games: [...olderGames, laterGame], captain: alex })
    const account = { ...captain, season: { ...captain.season, seasons: [season, pastSeason] } }
    const view = withActions(<MyTeam account={account} />)
    await screen.findByRole('heading', { name: 'Upcoming team games' })
    const times = () => [...view.container.querySelectorAll('.game-meta time')].map(node => node.dateTime)
    expect(times()).toEqual([game.start_time, laterGame.start_time, completedGame(24, 9).start_time, completedGame(25, 10).start_time])
    expect(screen.getAllByText(/2025 at 7:30 PM MST/)).toHaveLength(2)
    expect(screen.getByText('Games played').nextElementSibling.textContent).toBe('12')
    expect(screen.getAllByRole('button', { name: 'Details & attendance', expanded: false })).toHaveLength(2)

    fireEvent.change(screen.getByLabelText('Season'), { target: { value: '2' } })
    expect(await screen.findByRole('heading', { name: 'Season roster 2' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Upcoming team games' })).toBeNull()
    expect(times()).toEqual(olderGames.map(row => row.start_time).sort())
    expect(screen.getAllByRole('button', { name: 'Details', expanded: false })).toHaveLength(6)
    expect(screen.queryByRole('button', { name: 'Details & attendance' })).toBeNull()
  })

  it('shows active attendance in alphabetical order with role labels, totals and visible replacement details', async () => {
    const parker = { player_id: 10, first_name: 'Parker', last_name: 'James', position: 'Skater' }
    loadAttendance.mockResolvedValue({
      roster: [{ player_id: 10, active: true, player: parker }, ...roster],
      attendance: [{ player_id: 10, response: 'In' }, { player_id: 5, response: 'In' }],
      substitutes: [{ request_id: 123, position_needed: 'Goalie', player: { first_name: 'Joel', last_name: 'Bell' }, absentPlayer: goalie }],
    })
    withActions(<Attendance account={captain} game={game} />)
    expect(await screen.findByText('Your saved response')).toBeTruthy()
    const confirmed = screen.getByRole('heading', { name: 'In 2' }).parentElement
    expect(within(confirmed).getAllByRole('listitem').map(row => row.firstChild.textContent)).toEqual(['Alex Shaw', 'Parker James'])
    expect(within(confirmed).getByText('Captain · You')).toBeTruthy()
    const unanswered = screen.getByRole('heading', { name: 'No Response 1' }).parentElement
    expect(within(unanswered).getByText('Goalie')).toBeTruthy()
    expect(screen.getByText('Expected roster attendance').textContent).toMatch(/^3/)
    expect(screen.getByText('Replacing Kim Bell')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'In', pressed: true }).className).toContain('positive')
    expect(screen.getByRole('button', { name: 'Out' }).className).toContain('negative')
    expect(screen.getByRole('button', { name: 'No Response' }).className).toContain('neutral')
  })

  it('labels the requesting team, shows separate opponents and does not call elapsed priority expired', async () => {
    const pastPriority = { ...opening, request_id: 79, approved_at: new Date(Date.now() - 14 * hour).toISOString() }
    loadSubstituteHub.mockResolvedValue({ requests: [opening, pastPriority], assignments: [], teamRequests: [] })
    loadRegistration.mockResolvedValue({ approval_status: 'Approved', registration_date: '2026-12-01', approval_date: '2026-12-02' })
    withActions(<SubstituteHub account={agent} />)
    const open = (await screen.findByText('Request #77')).closest('article')
    const older = screen.getByText('Request #79').closest('article')
    expect(within(open).getByRole('heading', { name: 'Comets' })).toBeTruthy()
    expect(within(open).getByText('Opponent').nextElementSibling.textContent).toBe('Owls')
    expect(within(open).getByText(/Exclusive window ends/)).toBeTruthy()
    expect(within(older).getByText('Open to all eligible players')).toBeTruthy()
    expect(within(older).queryByText(/expired/i)).toBeNull()
    const registration = screen.getByRole('region', { name: 'Free agent registration' })
    expect(registration.className).toContain('registration-approved')
    expect(within(registration).getByText(/Applied Dec 1, 2026.*Approved Dec 2, 2026/)).toBeTruthy()
  })

  it('shows assignment history below upcoming assignments and only offers upcoming cancellation', async () => {
    const past = { ...assignment, request_id: 80, game: completedGame(80, 1) }
    const later = { ...assignment, request_id: 81, game: { ...game, start_time: new Date(Date.parse(game.start_time) + hour).toISOString() } }
    loadSubstituteHub.mockResolvedValue({ requests: [], assignments: [past, later, assignment], teamRequests: [] })
    withActions(<SubstituteHub account={agent} />)
    fireEvent.click(await screen.findByRole('button', { name: 'My confirmed assignments' }))
    const upcoming = within(screen.getByRole('heading', { name: 'Upcoming assignments' }).parentElement)
    expect(upcoming.getAllByText(/Request #/).map(node => node.textContent)).toEqual(['Request #77', 'Request #81'])
    expect(upcoming.getAllByRole('button', { name: 'Cancel assignment' })).toHaveLength(2)
    const historical = screen.getByText('Past assignments').parentElement
    expect(historical.open).toBe(false)
    fireEvent.click(within(historical).getByText('Past assignments'))
    expect(within(historical).getByText('Completed')).toBeTruthy()
    expect(within(historical).queryByRole('button', { name: 'Cancel assignment' })).toBeNull()
  })

  it('splits team requests, identifies the requesting player and shows authorized names', async () => {
    const current = { ...assignment, absent_player_id: alex.player_id, substitute_player_id: 8, substitutePlayer: goalie }
    const past = { ...opening, request_id: 82, game: completedGame(82, 1), status: 'Canceled', absentPlayer: goalie }
    loadSubstituteHub.mockResolvedValue({ requests: [], assignments: [], teamRequests: [past, current] })
    withActions(<SubstituteHub account={captain} />)
    fireEvent.click(await screen.findByRole('button', { name: 'My team’s requests' }))
    const upcoming = within(screen.getByRole('heading', { name: 'Upcoming requests' }).parentElement)
    expect(upcoming.getByText('Your request')).toBeTruthy()
    expect(upcoming.getByText('Absent player').nextElementSibling.textContent).toBe('Alex Shaw')
    expect(upcoming.getByText('Assigned substitute').nextElementSibling.textContent).toBe('Kim Bell')
    const historical = screen.getByText('Historical requests').parentElement
    expect(within(historical).getByText('Canceled')).toBeTruthy()
    expect(within(historical).getByText('Absent player').nextElementSibling.textContent).toBe('Kim Bell')
    expect(screen.queryByRole('region', { name: 'Free agent registration' })).toBeNull()
  })

  it.each([null, { approval_status: 'Pending' }])('puts registration before the request controls (%j)', async registration => {
    loadRegistration.mockResolvedValue(registration)
    loadSubstituteHub.mockResolvedValue({ requests: [], assignments: [], teamRequests: [] })
    withActions(<SubstituteHub account={linked} />)
    const tabs = await screen.findByRole('group', { name: 'Request category' })
    const section = screen.getByRole('region', { name: 'Free agent registration' })
    expect(section.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    if (registration) {
      expect(await within(section).findByText('Pending')).toBeTruthy()
      expect(within(section).queryByRole('button', { name: 'Submit application' })).toBeNull()
    } else {
      expect(await within(section).findByRole('button', { name: 'Submit application' })).toBeTruthy()
    }
  })
})
