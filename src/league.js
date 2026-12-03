export const zone = 'America/Denver'

export function denverDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const get = type => parts.find(part => part.type === type).value
  return [get('year'), get('month'), get('day')].join('-')
}

export function gameTime(value, { full = false } = {}) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: zone, weekday: full ? 'long' : 'short', month: full ? 'long' : 'short', day: 'numeric',
    year: full ? 'numeric' : undefined,
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(new Date(value))
}

export function chooseSeason(seasons, today = denverDate()) {
  const ordered = [...seasons].sort((a, b) => b.start_date.localeCompare(a.start_date))
  const active = ordered.find(season => season.start_date <= today && season.end_date >= today) ?? null
  const completed = ordered.filter(season => season.end_date < today)
    .sort((a, b) => b.end_date.localeCompare(a.end_date))
  return { active, browsing: active ?? completed[0] ?? ordered.at(-1) ?? null, seasons: ordered }
}

export function interpretAccount(mapping, team, registration) {
  const linked = Boolean(mapping?.is_commissioner || mapping?.player_id != null)
  const roles = []
  if (mapping?.is_commissioner) roles.push('Commissioner')
  if (team?.captain_id === mapping?.player_id && team?.captain_id != null) roles.push('Captain')
  if (team) roles.push('Rostered player')
  if (registration?.approval_status === 'Approved') roles.push('Free agent')
  if (mapping?.player_id != null && !team && registration?.approval_status !== 'Approved') roles.push('Linked player')
  return { linked, roles }
}

export const routes = [
  { path: '/', label: 'Home', icon: 'home' },
  { path: '/schedule', label: 'Schedule', icon: 'schedule', description: 'Browse games by season and see fixtures, rinks, and results.' },
  { path: '/standings', label: 'Standings', icon: 'standings', description: 'Explore regular-season standings and team records by season.' },
  { path: '/statistics', label: 'Statistics', icon: 'statistics', description: 'Explore player and team statistics across seasons.' },
  { path: '/my-team', label: 'My Team', icon: 'team', permission: 'Rostered player', description: 'View your roster, upcoming games, and team attendance.' },
  { path: '/substitutes', label: 'Substitute Hub', icon: 'substitutes', description: 'Browse and manage substitute opportunities and assignments.' },
  { path: '/profile', label: 'My Profile', icon: 'profile' },
  { path: '/captain', label: 'Captain Dashboard', icon: 'captain', permission: 'Captain', description: 'Review team attendance and authorize substitute requests.' },
  { path: '/commissioner', label: 'Commissioner Dashboard', icon: 'commissioner', permission: 'Commissioner', description: 'Manage seasons, teams, games, and registrations.' },
]

export const canAccess = (route, roles) => !route.permission || roles.includes(route.permission)
