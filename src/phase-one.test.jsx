import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './app'
import { Dashboard } from './dashboard'
import { chooseSeason, denverDate, interpretAccount } from './league'
import { PlayerActions, usePlayerActions } from './player-actions'
import { useAccount } from './auth'
import { useTheme } from './theme'
import { loadAccount, supabase } from './data'

vi.mock('./data', () => ({
  loadAccount: vi.fn(),
  loadDashboard: vi.fn().mockResolvedValue({}),
  supabase: {
    auth: {
      onAuthStateChange: vi.fn(),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}))

const fall = { season_id: 8, name: 'Fall', year: 2026, start_date: '2026-09-01', end_date: '2026-12-01' }
const spring = { season_id: 3, name: 'Spring', year: 2026, start_date: '2026-02-01', end_date: '2026-05-30' }
const player = { player_id: 27, first_name: 'Alex', last_name: 'Hale', position: 'Skater' }
const account = { linked: true, player, playerId: player.player_id, roles: ['Linked player'], season: chooseSeason([fall], '2026-11-30') }
const session = { user: { id: 'test-user', email: 'alex@example.test' } }

function open(path, currentSession, currentAccount) {
  loadAccount.mockResolvedValue(currentAccount)
  supabase.auth.onAuthStateChange.mockImplementation(callback => {
    callback('INITIAL_SESSION', currentSession)
    return { data: { subscription: { unsubscribe: vi.fn() } } }
  })
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('league rules', () => {
  it('uses Denver calendar days and includes season boundaries', () => {
    expect(denverDate(new Date('2026-12-02T02:00:00Z'))).toBe('2026-12-01')
    expect(chooseSeason([spring, fall], '2026-12-01').active).toEqual(fall)
  })

  it('keeps the latest browsing season separate from operational access', () => {
    expect(chooseSeason([spring, fall], '2027-01-01')).toEqual({ active: null, browsing: fall, seasons: [fall, spring] })
    expect(chooseSeason([]).browsing).toBeNull()
  })

  it('distinguishes approved free agents, linked players, and unlinked accounts', () => {
    const mapping = { player_id: player.player_id }
    expect(interpretAccount(mapping, null, { approval_status: 'Approved' }).roles).toEqual(['Free agent'])
    expect(interpretAccount(mapping, null, { approval_status: 'Pending' }).roles).toEqual(['Linked player'])
    expect(interpretAccount({ player_id: null, is_commissioner: false }).linked).toBe(false)
    expect(interpretAccount(null).linked).toBe(false)
  })

  it('combines commissioner, captain, and ordinary team permissions', () => {
    expect(interpretAccount({ player_id: player.player_id, is_commissioner: true }, { captain_id: player.player_id }).roles)
      .toEqual(['Commissioner', 'Captain', 'Rostered player'])
    expect(interpretAccount({ is_commissioner: true }).linked).toBe(true)
    expect(interpretAccount({ player_id: player.player_id }, { captain_id: 3 }).roles).toEqual(['Rostered player'])
  })
})

describe('account refresh and mobile navigation', () => {
  it('prefers the latest completed season during an offseason with future seasons', () => {
    const future = { ...fall, season_id: 19, start_date: '2099-01-01', end_date: '2099-03-01' }
    expect(chooseSeason([future, spring, fall], '2026-12-03')).toEqual({
      active: null, browsing: fall, seasons: [future, fall, spring],
    })
    expect(chooseSeason([future], '2026-12-03')).toMatchObject({ active: null, browsing: future })
  })

  it('refreshes the catalog after a successful mutation and revalidates account status on focus', async () => {
    const future = { ...fall, season_id: 19, start_date: '2099-01-01', end_date: '2099-03-01' }
    const updated = { ...account, roles: ['Rostered player', 'Captain'], season: chooseSeason([fall, future], '2026-11-30') }
    loadAccount.mockResolvedValueOnce(account).mockResolvedValueOnce(updated).mockResolvedValueOnce({
      ...account, roles: ['Free agent'], registration: { approval_status: 'Approved' },
    })
    const { result } = renderHook(() => {
      const { revision, run } = usePlayerActions()
      return { ...useAccount(session.user.id, revision), run }
    }, { wrapper: PlayerActions })
    await waitFor(() => expect(result.current.account).toEqual(account))
    await act(async () => result.current.run(async () => {}, 'Season saved.'))
    await waitFor(() => expect(result.current.account).toEqual(updated))
    fireEvent.focus(window)
    await waitFor(() => expect(result.current.account.roles).toEqual(['Free agent']))
    expect(loadAccount).toHaveBeenCalledTimes(3)
  })

  it('traps drawer focus and restores focus on Escape', async () => {
    open('/captain', session, account)
    await screen.findByRole('heading', { name: 'Page access restricted' })
    const trigger = screen.getByRole('button', { name: 'Open navigation' })
    trigger.focus()
    fireEvent.click(trigger)
    const menu = screen.getByRole('dialog', { name: 'League navigation menu' })
    const close = within(menu).getByRole('button', { name: 'Close navigation' })
    const last = within(menu).getAllByRole('link').at(-1)
    expect(document.activeElement).toBe(close)
    expect(trigger.closest('.workspace').hasAttribute('inert')).toBe(true)
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(document.activeElement).toBe(close)
    fireEvent.keyDown(close, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
})

describe('access and navigation', () => {
  it('redirects signed-out users from a direct management URL', async () => {
    open('/commissioner', null)
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(loadAccount).not.toHaveBeenCalled()
  })

  it('shows unlinked accounts a dedicated message and logout', async () => {
    open('/profile', session, { linked: false })
    expect(await screen.findByRole('heading', { name: 'League access required' })).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('blocks direct restricted routes and hides management links for free agents', async () => {
    open('/captain', session, { ...account, roles: ['Free agent'] })
    expect(await screen.findByRole('heading', { name: 'Page access restricted' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Substitute Hub' })).toBeTruthy()
    for (const name of ['My Team', 'Captain Dashboard', 'Commissioner Dashboard']) {
      expect(screen.queryByRole('link', { name })).toBeNull()
    }
  })

  it('shows navigation for all overlapping permissions', async () => {
    open('/profile', session, { ...account, roles: ['Commissioner', 'Captain', 'Rostered player'] })
    expect(await screen.findByRole('heading', { name: 'My Profile' })).toBeTruthy()
    expect(screen.getByText(session.user.email)).toBeTruthy()
    for (const name of ['My Team', 'Captain Dashboard', 'Commissioner Dashboard']) {
      expect(screen.getByRole('link', { name })).toBeTruthy()
    }
  })

  it('surfaces account query errors without treating them as lack of authorization', async () => {
    loadAccount.mockRejectedValueOnce(new Error('Account lookup failed'))
    open('/profile', session, account)
    expect((await screen.findByRole('alert')).textContent).toContain('Account lookup failed')
    expect(screen.getByText('Account lookup failed')).toBeTruthy()
    expect(screen.queryByText('League access required')).toBeNull()
  })
})

describe('interface state', () => {
  it('starts with the system theme and persists an explicit selection', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    const { result, unmount } = renderHook(useTheme)
    expect(result.current.theme).toBe('dark')
    act(() => result.current.toggle())
    expect(localStorage.getItem('hockey-theme')).toBe('light')
    unmount()
    expect(renderHook(useTheme).result.current.theme).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('shows loading, a query error, and retried dashboard data', async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error('Database unavailable'))
      .mockResolvedValueOnce({ management: { teams: 0, upcoming: 3, requests: 1, registrations: 2 } })
    render(<MemoryRouter><Dashboard account={account} loader={loader} /></MemoryRouter>)
    expect(screen.getByRole('status').textContent).toContain('Loading dashboard')
    expect((await screen.findByRole('alert')).textContent).toContain('Database unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'League overview' })).toBeTruthy()
    expect(screen.getByText('0')).toBeTruthy()
    expect(loader).toHaveBeenCalledTimes(2)
  })
})
