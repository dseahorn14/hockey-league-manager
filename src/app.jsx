import { useEffect, useRef, useState } from 'react'
import { BarChart3, CalendarDays, ChevronLeft, ChevronsRight, CircleUserRound, ClipboardList, House, Menu, Moon, Shield, ShieldCheck, Sun, Trophy, Users, X } from 'lucide-react'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { Login, RequireAccess, SignOut, StateCard, useAccount, useAuth } from './auth'
import { Dashboard, playerName, seasonName } from './dashboard'
import { canAccess, routes } from './league'
import { useTheme } from './theme'
import { Schedule } from './schedule'
import { Standings } from './standings'
import { Statistics } from './statistics'
import { MyTeam } from './my-team'
import { CaptainDashboard } from './captain-dashboard'
import { CommissionerDashboard } from './commissioner-dashboard'
import { SubstituteHub } from './substitute-hub'
import { ActionNotice, PlayerActions, usePlayerActions } from './player-actions'
import { RegistrationSummary } from './registration'
import { PageErrorBoundary } from './page-error-boundary'

const reportPages = { '/schedule': Schedule, '/standings': Standings, '/statistics': Statistics, '/my-team': MyTeam, '/substitutes': SubstituteHub, '/captain': CaptainDashboard, '/commissioner': CommissionerDashboard }

const icons = {
  home: House, schedule: CalendarDays, standings: Trophy, statistics: BarChart3, team: Users,
  substitutes: ClipboardList, profile: CircleUserRound, captain: Shield, commissioner: ShieldCheck,
}

function Brand() {
  return <div className="brand"><span className="brand-icon"><Shield size={23} /></span>
    <span>Hockey League<small>MANAGER</small></span>
  </div>
}

export function Navigation({ roles, onNavigate }) {
  return <nav aria-label="League navigation">
    {routes.filter(route => canAccess(route, roles)).map(({ path, label, icon }) => {
      const Icon = icons[icon]
      return <NavLink key={path} to={path} end={path === '/'} title={label} onClick={onNavigate}>
        <Icon size={19} /><span>{label}</span>
      </NavLink>
    })}
  </nav>
}

function ThemeButton({ theme, toggle }) {
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  return <button className="icon-button theme-button" aria-label={label} title={label} onClick={toggle}>
    {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
  </button>
}

function Profile({ account, user }) {
  const values = [
    ['Authentication email', user.email],
    ['Player name', playerName(account.player)],
    ['Registered position', account.player?.position],
    ['Current team', account.team?.team?.team_name],
    ['Current roles', account.roles.join(', ')],
  ]
  return <>
    <div className="page-heading"><h1>My Profile</h1><p>Your league account and current season details.</p></div>
    <section className="card panel"><h2>Account details</h2><dl className="profile">
      {values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}
    </dl></section>
    {account.playerId != null && <div className="card panel"><h2>Free agent registration</h2><RegistrationSummary account={account} /></div>}
  </>
}

function Placeholder({ route }) {
  const Icon = icons[route.icon]
  return <>
    <div className="page-heading"><h1>{route.label}</h1></div>
    <section className="card panel placeholder">
      <span className="feature-icon"><Icon size={24} /></span>
      <div><h2>Planned for a later phase</h2><p>{route.description}</p></div>
    </section>
  </>
}

function RoutePage({ route, account, user }) {
  const Report = reportPages[route.path]
  if (Report) return <Report account={account} />
  if (route.path === '/') return <Dashboard account={account} />
  if (route.path === '/profile') return <Profile account={account} user={user} />
  return <Placeholder route={route} />
}

function Layout({ account, session, theme, refreshError, retryAccount }) {
  const [collapsed, setCollapsed] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const sidebar = useRef(null)
  const trigger = useRef(null)
  const closeButton = useRef(null)
  const wasOpen = useRef(false)

  useEffect(() => {
    if (!drawer) {
      if (wasOpen.current) trigger.current?.focus()
      wasOpen.current = false
      return
    }
    wasOpen.current = true
    closeButton.current?.focus()

    function handleKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setDrawer(false)
      }
      if (event.key !== 'Tab') return
      const controls = [...sidebar.current.querySelectorAll('button:not([hidden]):not(:disabled), a[href]')]
      const edge = event.shiftKey ? controls[0] : controls.at(-1)
      if (document.activeElement === edge || !sidebar.current.contains(document.activeElement)) {
        event.preventDefault()
        const target = event.shiftKey ? controls.at(-1) : controls[0]
        target?.focus()
      }
    }
    const mobile = window.matchMedia?.('(max-width: 800px)')
    function handleResize(event) {
      if (!event.matches) setDrawer(false)
    }
    document.addEventListener('keydown', handleKey)
    mobile?.addEventListener?.('change', handleResize)
    return () => {
      document.removeEventListener('keydown', handleKey)
      mobile?.removeEventListener?.('change', handleResize)
    }
  }, [drawer])

  return <div className={'shell' + (collapsed ? ' collapsed' : '') + (drawer ? ' drawer-open' : '')}>
    {drawer && <button className="backdrop" tabIndex={-1} aria-label="Close navigation" onClick={() => setDrawer(false)} />}
    <aside className="sidebar" id="league-sidebar" ref={sidebar}
      role={drawer ? 'dialog' : undefined} aria-modal={drawer || undefined} aria-label="League navigation menu">
      <div className="sidebar-top"><Brand />
        <button ref={closeButton} className="icon-button drawer-close" aria-label="Close navigation" onClick={() => setDrawer(false)}><X size={20} /></button>
      </div>
      <Navigation roles={account.roles} onNavigate={() => setDrawer(false)} />
      <button className="collapse-button" hidden={drawer} type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>
        {collapsed ? <ChevronsRight size={19} /> : <><ChevronLeft size={19} /><span>Collapse sidebar</span></>}
      </button>
    </aside>
    <div className="workspace" inert={drawer || undefined}>
      <header className="topbar">
        <button ref={trigger} className="icon-button drawer-toggle" aria-label="Open navigation" aria-controls="league-sidebar" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}><Menu size={22} /></button>
        <div className="season-header">
          <CalendarDays size={19} />
          <div><strong>{seasonName(account.season.active ?? account.season.browsing) ?? 'No season available'}</strong>
            <small>{account.season.active ? 'Current season' : 'No active season'}</small></div>
        </div>
        <div className="identity">
          <CircleUserRound size={22} />
          <div><strong>{playerName(account.player) ?? session.user.email}</strong><small>{account.roles.join(' · ')}</small></div>
        </div>
        <ThemeButton {...theme} /><SignOut compact />
      </header>
      <main className="main-content">
        <ActionNotice />
        {refreshError && <div className="card action-notice">
          <p role="alert">League access could not refresh. Account details may be out of date.</p>
          <button type="button" className="secondary" onClick={retryAccount}>Retry access check</button>
        </div>}
        <Routes>
          {routes.map(route => <Route key={route.path} path={route.path} element={
            <RequireAccess session={session} account={account} route={route}>
              <PageErrorBoundary key={route.path}><RoutePage route={route} account={account} user={session.user} /></PageErrorBoundary>
            </RequireAccess>
          } />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  </div>
}

function GuestLayout({ theme, children }) {
  return <div className="guest">
    <header className="guest-header"><Brand /><ThemeButton {...theme} /></header>
    <main className="guest-main">{children}</main>
  </div>
}

export function App() {
  const auth = useAuth()
  const theme = useTheme()
  if (auth.pending) return <GuestLayout theme={theme}>
    <StateCard title="Checking league access" loading />
  </GuestLayout>
  if (!auth.session) return <GuestLayout theme={theme}><Routes>
    <Route path="/login" element={<Login configMissing={auth.configMissing} />} />
    <Route path="*" element={<Navigate to="/login" replace />} />
  </Routes></GuestLayout>
  return <PlayerActions key={auth.session.user.id}><AccountLayout session={auth.session} theme={theme} /></PlayerActions>
}

function AccountLayout({ session, theme }) {
  const { revision } = usePlayerActions()
  const result = useAccount(session.user.id, revision)
  if (result.pending) return <GuestLayout theme={theme}><StateCard title="Checking league access" loading /></GuestLayout>
  if (result.error) return <GuestLayout theme={theme}><StateCard title="League access check failed" error>
    <p>{result.error}</p><div className="actions"><button className="secondary" onClick={result.retry}>Try again</button><SignOut compact /></div>
  </StateCard></GuestLayout>
  if (!result.account?.linked) return <GuestLayout theme={theme}>
    <RequireAccess session={session} account={result.account} />
  </GuestLayout>
  return <Layout account={result.account} session={session} theme={theme} refreshError={result.refreshError} retryAccount={result.retry} />
}
