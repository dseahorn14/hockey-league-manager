import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './app'
import { loadAccount, supabase } from './data'
import { PlayerActions } from './player-actions'
import { loadCommissionerDashboard, loadRegistration, loadSubstituteHub } from './player-data'
import { SubstituteHub } from './substitute-hub'

vi.mock('./data', async importOriginal => ({
  ...await importOriginal(),
  supabase: { from: vi.fn(), rpc: vi.fn(), auth: { onAuthStateChange: vi.fn() } },
  loadAccount: vi.fn(),
}))
vi.mock('./player-data', async importOriginal => ({
  ...await importOriginal(),
  loadCommissionerDashboard: vi.fn(), loadRegistration: vi.fn(), loadSubstituteHub: vi.fn(),
}))

const season = { season_id: 6, name: 'Fall', year: 2026 }
const account = { linked: true, playerId: 12, roles: ['Commissioner'],
  season: { active: season, browsing: season, seasons: [season] } }
const stamp = Date.now()
const game = (game_id, start_time, status = 'Scheduled') => ({ game_id, season_id: 6, status, start_time,
  home_team_season_id: 1, away_team_season_id: 2, home_team_name: 'Comets', away_team_name: 'Owls',
  home_team_color: '#289fac', rink_name: 'South Rink', rink_id: 2,
})
const next = game(10, new Date(stamp + 72 * 3600000).toISOString())
const past = game(9, '2026-01-01T01:00:00Z', 'Completed')
const player = { first_name: 'Jules', last_name: 'Test', position: 'Goalie' }
const other = { first_name: 'Taylor', last_name: 'Sample', position: 'Skater' }
const application = { player_id: 222, season_id: 6, approval_status: 'Pending', registration_date: '2026-12-01', player }
const request = (id, game, fields) => ({ request_id: id, game_id: game.game_id, game, status: 'Pending',
  teamSide: 'home', teamId: 1, position_needed: 'Goalie', absentPlayer: player, ...fields,
})
const pending = request(21, next)
const data = {
  activeTeams: 3, rosteredPlayers: 42, games: [next, past],
  applications: [application, { ...application, player_id: 224, approval_status: 'Approved', player: other }],
  requests: [pending, request(22, next, { status: 'Open', teamSide: 'away' }),
    request(23, next, { status: 'Filled', substitute_player_id: 44, substitutePlayer: other }),
    request(24, past, { status: 'Open' })],
}

function visit(profile = account) {
  loadAccount.mockResolvedValue(profile)
  return render(<MemoryRouter initialEntries={['/commissioner']}><App /></MemoryRouter>)
}
function section(name) {
  const navigation = screen.getByRole('navigation', { name: 'Commissioner sections' })
  fireEvent.click(within(navigation).getByRole('button', { name }))
}

beforeEach(() => {
  supabase.rpc.mockResolvedValue({ error: null })
  loadCommissionerDashboard.mockResolvedValue(data)
  loadRegistration.mockResolvedValue(null)
  supabase.auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', { user: { id: 'commissioner-fixture', email: 'fixture@example.invalid' } })
    return { data: { subscription: { unsubscribe() {} } } }
  })
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('Phase 4.2 commissioner management', () => {
  it.each([['Captain', 'Rostered player'], ['Free agent'], ['Linked player']].map(roles => [roles.join(', '), roles]))(
    'denies direct access for %s', async (_label, roles) => {
      visit({ ...account, roles })
      expect(await screen.findByRole('heading', { name: 'Page access restricted' })).toBeTruthy()
      expect(loadCommissionerDashboard).not.toHaveBeenCalled()
    })

  it('shows actionable current-season counts and opens roster administration', async () => {
    visit()
    await screen.findByRole('heading', { name: 'Requires Your Attention' })
    const navigation = within(screen.getByRole('navigation', { name: 'Commissioner sections' }))
    expect(navigation.getAllByRole('button').map(button => button.textContent)).toEqual([
      'Overview', 'Free Agents', 'Substitute Requests', 'Players and Rosters', 'Teams and Seasons',
      'Game Scheduling', 'Reports',
    ])
    const labels = [['Active Teams', 3], ['Rostered Players', 42], ['Approved Free Agents', 1],
      ['Pending Free-Agent Applications', 1], ['Upcoming Games', 1], ['Open Substitute Requests', 1]]
    for (const [label, value] of labels) {
      expect(screen.getByRole('heading', { name: label }).nextElementSibling.textContent).toBe(String(value))
    }
    fireEvent.click(screen.getByRole('button', { name: 'Review applications 1' }))
    expect(screen.getByRole('heading', { name: 'Pending Applications 1' })).toBeTruthy()
    section(/Players and Rosters/)
    expect(screen.getByRole('combobox', { name: 'Administrative Season' })).toBeTruthy()
    expect(screen.queryByText(/Planned for a later phase/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it.each([['Approve', 'Approved'], ['Reject', 'Rejected']])('confirms and refreshes after %s', async (verb, decision) => {
    loadCommissionerDashboard.mockResolvedValueOnce(data).mockResolvedValueOnce({
      ...data, applications: [{ ...application, approval_status: decision }, data.applications[1]],
    })
    visit()
    await screen.findByRole('heading', { name: 'Requires Your Attention' })
    section('Free Agents')
    const applicant = screen.getByRole('heading', { name: 'Jules Test' }).closest('article')
    expect(within(applicant).getByText('Goalie')).toBeTruthy()
    expect(within(applicant).getByText('Fall 2026 · Applied Dec 1, 2026')).toBeTruthy()
    fireEvent.click(within(applicant).getByRole('button', { name: verb }))
    expect(supabase.rpc).not.toHaveBeenCalled()
    expect(screen.getByText(verb + ' the application for Jules Test for Fall 2026.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: decision === 'Approved' ? 'Confirm approval' : 'Confirm rejection' }))
    expect(await screen.findByText('No applications need review.')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Free-agent application ' + decision.toLowerCase())
    expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('review_free_agent_registration', {
      p_season_id: 6, p_player_id: 222, p_decision: decision,
    })
    const history = screen.getByText(decision + ' Applications').parentElement
    expect(history.open).toBe(false)
    expect(within(history).getByRole('heading', { name: 'Jules Test', hidden: true })).toBeTruthy()
    expect(loadCommissionerDashboard).toHaveBeenCalledTimes(2)
  })

  it('shows the RPC error and leaves an unsuccessful review pending', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'Application already reviewed by another commissioner.' }, status: 409 })
    visit()
    await screen.findByRole('heading', { name: 'Requires Your Attention' })
    section('Free Agents')
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }))
    expect((await screen.findByRole('alert')).textContent).toContain('already reviewed by another commissioner')
    expect(screen.getByRole('heading', { name: 'Pending Applications 1' })).toBeTruthy()
    expect(loadCommissionerDashboard).toHaveBeenCalledTimes(1)
  })

  it('approves a league request, refreshes its status, and keeps historical requests collapsed', async () => {
    loadCommissionerDashboard.mockResolvedValueOnce(data).mockResolvedValueOnce({
      ...data, requests: [{ ...pending, status: 'Open', approved_at: new Date(stamp).toISOString() }, ...data.requests.slice(1)],
    })
    visit()
    await screen.findByRole('heading', { name: 'Requires Your Attention' })
    section('Substitute Requests')
    expect(screen.getByText('Taylor Sample')).toBeTruthy()
    expect(screen.getByText('Historical Requests').parentElement.open).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Approve request' }))
    expect(screen.getByText(/begins the 12-hour free-agent priority period/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }))
    expect(await screen.findByText('No substitute requests need approval.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Open Requests 2' })).toBeTruthy()
    expect(screen.getByText(/Free-agent priority until/)).toBeTruthy()
    expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('authorize_substitute_request', { p_request_id: 21 })
  })
})

it('groups filtered openings by Mountain Time date and removes empty groups', async () => {
  loadSubstituteHub.mockResolvedValue({ requests: [
    request(3, game(3, '2099-01-10T06:00:00Z'), { status: 'Open', position_needed: 'Skater' }),
    request(2, game(2, '2099-01-09T06:00:00Z'), { status: 'Open' }),
    request(1, game(1, '2099-01-08T23:00:00Z'), { status: 'Open' }),
  ], assignments: [], teamRequests: [] })
  const playerAccount = { ...account, roles: ['Free agent'], player, registration: { approval_status: 'Approved' } }
  render(<MemoryRouter><PlayerActions><SubstituteHub account={playerAccount} /></PlayerActions></MemoryRouter>)
  const sameDay = (await screen.findByRole('heading', { name: 'Thursday, January 8, 2099 — 2 openings' })).parentElement
  expect(within(sameDay).getAllByText(/Request #/).map(node => node.textContent)).toEqual(['Request #1', 'Request #2'])
  expect(screen.queryByText(/January 9, 2099 —/)).toBeNull()
  fireEvent.change(screen.getByLabelText('Position'), { target: { value: '' } })
  expect(screen.getByRole('heading', { name: 'Friday, January 9, 2099 — 1 opening' })).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Position'), { target: { value: 'Skater' } })
  expect(screen.queryByText(/January 8, 2099 —/)).toBeNull()
  expect(screen.getByText('Request #3')).toBeTruthy()
})


it('counts distinct active members on active teams and resolves both sides of the same game', async () => {
  const { loadCommissionerDashboard: load } = await vi.importActual('./player-data')
  const fixtures = {
    team_season: [{ team_season_id: 1, active: true }, { team_season_id: 2, active: true }, { team_season_id: 3, active: false }],
    game_details: [next],
    free_agent_registration: [application],
    team_membership: [
      { team_season_id: 1, player_id: 222, active: true }, { team_season_id: 1, player_id: 300, active: true },
      { team_season_id: 2, player_id: 300, active: true }, { team_season_id: 2, player_id: 301, active: true },
      { team_season_id: 1, player_id: 302, active: false }, { team_season_id: 3, player_id: 303, active: true },
    ],
    substitute_request: [{ ...pending, absent_player_id: 222 }, { request_id: 40, game_id: next.game_id, absent_player_id: 301 }],
    player: [{ ...player, player_id: 222 }, { ...other, player_id: 301 }],
  }
  supabase.from.mockImplementation(table => {
    let rows = fixtures[table]
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      in(column, values) {
        rows = rows.filter(row => values.includes(row[column]))
        return query
      },
      range: async (start, end) => ({ data: rows.slice(start, end + 1), count: rows.length }),
    }
    return query
  })
  const report = await load(account, season.season_id)
  expect(report.activeTeams).toBe(2)
  expect(report.rosteredPlayers).toBe(3)
  expect(report.requests.map(row => row.teamSide)).toEqual(['home', 'away'])
  expect(report.requests[1].absentPlayer.first_name).toBe('Taylor')
  expect(report.applications[0].player.first_name).toBe('Jules')
})
