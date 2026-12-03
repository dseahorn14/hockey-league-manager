import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './app'
import { loadAccount, supabase } from './data'
import { loadCaptainDashboard } from './player-data'
import { hour } from './player-rules'

vi.mock('./data', async importOriginal => ({
  ...await importOriginal(),
  supabase: { rpc: vi.fn(), auth: { onAuthStateChange: vi.fn() } },
  loadAccount: vi.fn(),
}))

vi.mock('./player-data', async importOriginal => ({
  ...await importOriginal(),
  loadCaptainDashboard: vi.fn(),
}))

const team = { team_season_id: 10, captain_id: 1, team: { team_name: 'Comets' } }
const season = { season_id: 4, name: 'Winter', year: 2026 }
const account = { linked: true, playerId: 1, roles: ['Captain', 'Rostered player'], team,
  season: { active: season, browsing: season, seasons: [season] } }
const alex = { first_name: 'Alex', last_name: 'Shaw', position: 'Skater' }
const mia = { first_name: 'Mia', last_name: 'Bell', position: 'Goalie' }
const reed = { first_name: 'Reed', last_name: 'Jones', position: 'Skater' }
const kai = { first_name: 'Kai', last_name: 'Gray', position: 'Goalie' }
const roster = [alex, mia, reed].map((player, index) => ({ player_id: index + 1, active: true, player }))
const stamp = Date.now()
const game = (id, opponent, hours, extra) => ({
  game_id: id, season_id: 4, home_team_season_id: 10, away_team_season_id: 20, home_team_name: 'Comets', away_team_name: opponent,
  start_time: new Date(stamp + hours * hour).toISOString(), rink_name: 'South Rink', status: 'Scheduled', ...extra,
})
const next = game(13, 'Owls', 30)
const later = game(14, 'Pumas', 54)
const completed = game(12, 'Bears', -30, { status: 'Completed', home_score: 3, away_score: 2 })
const awaiting = game(11, 'Hawks', -4, { home_score: null, away_score: null })
const pending = { request_id: 22, game_id: 13, status: 'Pending', position_needed: 'Goalie',
  absent_player_id: 2, absentPlayer: mia, created_at: new Date(stamp - hour).toISOString() }
const filled = { ...pending, request_id: 23, game_id: 14, status: 'Filled', substitutePlayer: kai }
const open = { ...pending, request_id: 24, game_id: 14, status: 'Open', approved_at: new Date(stamp - 13 * hour).toISOString() }
const past = { ...pending, request_id: 25, game_id: 12, status: 'Pending' }
const fixture = {
  roster, games: [later, completed, next, awaiting],
  attendance: [{ game_id: 13, player_id: 1, response: 'In' }, { game_id: 13, player_id: 2, response: 'Out' },
    { game_id: 14, player_id: 2, response: 'Out' }],
  requests: [pending, filled, open, past],
}

function visit(profile = account) {
  loadAccount.mockResolvedValue(profile)
  return render(<MemoryRouter initialEntries={['/captain']}><App /></MemoryRouter>)
}

beforeEach(() => {
  loadCaptainDashboard.mockResolvedValue(fixture)
  supabase.rpc.mockResolvedValue({ error: null })
  supabase.auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', { user: { id: 'fixture-user', email: 'fixture@example.invalid' } })
    return { data: { subscription: { unsubscribe() {} } } }
  })
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('Captain Dashboard', () => {
  it.each([
    ['rostered players', { ...account, roles: ['Rostered player'], team: { ...team, captain_id: 9 } }],
    ['free agents', { ...account, roles: ['Free agent'], team: null }],
    ['historical captains', { ...account, season: { ...account.season, active: null } }],
    ['expired season snapshots', { ...account, season: { ...account.season, active: { ...season, end_date: '2020-01-01' } } }],
    ['stale captain roles', { ...account, team: { ...team, captain_id: 9 } }],
  ])('blocks %s from direct navigation and does not fetch the captain report', async (_label, profile) => {
    visit(profile)
    expect(await screen.findByRole('heading', { name: 'Page access restricted' })).toBeTruthy()
    expect(loadCaptainDashboard).not.toHaveBeenCalled()
  })

  it('prioritizes the next game and pending requests and shows upcoming attendance in chronological order', async () => {
    const { container } = visit()
    await screen.findByRole('heading', { name: 'Requires your attention' })
    expect(screen.getByRole('heading', { name: 'Next scheduled game' }).parentElement.textContent).toContain('Owls')
    const attention = within(screen.getByRole('heading', { name: 'Requires your attention' }).parentElement)
    expect(attention.getByRole('heading', { name: 'Mia Bell' })).toBeTruthy()
    expect(attention.getByText('Goalie needed')).toBeTruthy()
    expect(attention.getByText('South Rink')).toBeTruthy()
    expect(attention.getByText(/Requested/)).toBeTruthy()
    expect(attention.getAllByRole('button', { name: 'Approve request' })).toHaveLength(1)
    const cards = [...container.querySelectorAll('.captain-game')]
    expect(cards.map(card => card.querySelector('time').dateTime)).toEqual([next.start_time, later.start_time])
    expect(cards[0].classList.contains('captain-next')).toBe(true)
    const first = within(cards[0])
    const count = name => first.getByText(name, { selector: 'dt' }).nextElementSibling.textContent
    expect(count('Confirmed In')).toBe('1')
    expect(count('Out')).toBe('1')
    expect(count('No Response')).toBe('1')
    expect(count('Expected roster attendance')).toBe('2')
    expect(count('Confirmed substitutes')).toBe('0')
    expect(count('Unfilled spots')).toBe('14')
    expect(within(cards[1]).getByText('Confirmed substitutes', { selector: 'dt' }).nextElementSibling.textContent).toBe('1')
    fireEvent.click(cards[1].querySelector('summary'))
    expect(within(cards[1]).getByText('Replacing Mia Bell')).toBeTruthy()
    expect(within(cards[1]).getByText('Kai Gray · Goalie')).toBeTruthy()
    expect(within(cards[1]).getByText('Skater · Captain · You')).toBeTruthy()
    expect(within(cards[1]).queryByRole('button', { name: 'Out' })).toBeNull()
    const history = screen.getByText('Historical requests').parentElement
    expect(history.open).toBe(false)
    expect(within(history).queryByRole('button', { name: 'Approve request' })).toBeNull()
    expect(screen.getByText('Open to all eligible players.')).toBeTruthy()
    expect(screen.getByText('Hawks')).toBeTruthy()
    const scored = screen.getByText('Completed games').parentElement
    expect(within(scored).getByText('Final score (home–away) 3–2')).toBeTruthy()
  })

  it('asks for confirmation, suppresses duplicate clicks and refreshes Pending to Open after approval', async () => {
    loadCaptainDashboard.mockResolvedValueOnce(fixture).mockResolvedValueOnce({
      ...fixture,
      requests: [{ ...pending, status: 'Open', approved_at: new Date(stamp).toISOString() }, filled, open, past],
    })
    let finish
    supabase.rpc.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    visit()
    fireEvent.click(await screen.findByRole('button', { name: 'Approve request' }))
    expect(screen.getByText(/begins the 12-hour free-agent priority period/)).toBeTruthy()
    expect(supabase.rpc).not.toHaveBeenCalled()
    const confirm = screen.getByRole('button', { name: 'Confirm approval' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('authorize_substitute_request', { p_request_id: 22 })
    await act(async () => finish({ error: null }))
    expect(await screen.findByText(/Substitute request approved/)).toBeTruthy()
    expect(await screen.findByText('No requests need approval.')).toBeTruthy()
    const openGroup = screen.getByText('Open — awaiting a substitute').parentElement
    expect(within(openGroup).getByText(/Free-agent priority until/)).toBeTruthy()
    expect(loadCaptainDashboard).toHaveBeenCalledTimes(2)
  })

  it('reports a server authorization failure and keeps the pending request available', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'Captain approval denied.' }, status: 403 })
    visit()
    fireEvent.click(await screen.findByRole('button', { name: 'Approve request' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Captain approval denied.')
    expect(screen.getByRole('heading', { name: 'Requires your attention' }).parentElement.textContent).toContain('Pending')
    expect(screen.getByRole('button', { name: 'Confirm approval' }).disabled).toBe(false)
    expect(loadCaptainDashboard).toHaveBeenCalledTimes(1)
  })

  it('displays an error with retry and useful empty states', async () => {
    loadCaptainDashboard.mockRejectedValueOnce(new Error('Report unavailable')).mockResolvedValueOnce({
      roster: [], games: [], requests: [], attendance: [],
    })
    visit()
    expect((await screen.findByRole('alert')).textContent).toContain('Report unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No upcoming games.')).toBeTruthy()
    expect(screen.getByText('No requests need approval.')).toBeTruthy()
    expect(screen.getByText('No open requests.')).toBeTruthy()
    expect(screen.getByText('No games awaiting score entry.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve request' })).toBeNull()
  })
})
