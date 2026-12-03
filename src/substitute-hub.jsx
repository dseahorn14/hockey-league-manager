import { useCallback, useEffect, useRef, useState } from 'react'
import { denverDate, gameTime } from './league'
import { playerName } from './dashboard'
import { cancelSubstitute, claimSubstitute, loadSubstituteHub } from './player-data'
import { claimBlock, filterOpenings, hour, isUpcoming, priorityEnds, requestsByGameDate } from './player-rules'
import { ConfirmAction, StatusBadge, usePlayerActions } from './player-actions'
import { ReportState, TeamLabel, useReport } from './report-ui'
import { Registration, useRegistration } from './registration'
import { formatGameDate, GameWhenWhere } from './game-when-where'

const positions = ['Skater', 'Goalie']
const sections = [
  ['openings', 'Available openings'],
  ['assignments', 'My confirmed assignments'],
  ['team', 'My team’s requests'],
]

function fixture(request) {
  const { teamSide, game } = request
  return {
    team: teamSide ? game[teamSide + '_team_name'] : null,
    teamColor: teamSide ? game[teamSide + '_team_color'] : null,
    opponent: teamSide ? game[(teamSide === 'home' ? 'away' : 'home') + '_team_name'] : null,
    matchup: [game.home_team_name, game.away_team_name].filter(Boolean).join(' vs ') || 'Teams unavailable',
    rink: game.rink_name ?? 'Rink unavailable',
  }
}

function FilterSelect({ label, options, value, onChange }) {
  return <label className="report-field">{label}
    <select value={value} onChange={event => onChange(event.target.value)}>
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>
}

function OpeningFilters({ requests, filters, setFilters, reset }) {
  const teams = [...new Map(requests.filter(row => row.teamId != null).map(row =>
    [String(row.teamId), fixture(row).team ?? 'Team unavailable']))].sort((a, b) => a[1].localeCompare(b[1]))
  const rinks = [...new Map(requests.filter(row => row.game.rink_id != null).map(row =>
    [String(row.game.rink_id), fixture(row).rink]))].sort((a, b) => a[1].localeCompare(b[1]))
  const update = (key, value) => setFilters(current => ({ ...current, [key]: value }))
  return <div className="card report-filters">
    <FilterSelect label="Position" value={filters.position} onChange={value => update('position', value)}
      options={[[ '', 'All positions' ], ...positions.map(position => [position, position])]} />
    <label className="report-field">Game date (Mountain Time)
      <input type="date" value={filters.date} onChange={event => update('date', event.target.value)} />
    </label>
    <FilterSelect label="Requesting team" value={filters.team} onChange={value => update('team', value)}
      options={[[ '', 'All teams' ], ...teams]} />
    <FilterSelect label="Rink" value={filters.rink} onChange={value => update('rink', value)}
      options={[[ '', 'All rinks' ], ...rinks]} />
    <button type="button" className="secondary" onClick={reset}>Reset filters</button>
  </div>
}

function RequestCard({ request, kind, account, assignments, rosterGames, refreshing, historical = false, emphasis }) {
  const { pending, run, now } = usePlayerActions()
  const [confirm, setConfirm] = useState(false)
  const actionButton = useRef(null)
  const { game } = request
  const { team, teamColor, opponent, matchup, rink } = fixture(request)
  const stamp = now ?? Date.now()
  const priority = priorityEnds(request)
  const opening = kind === 'openings'
  const cancelable = !historical && kind === 'assignments' && account.playerId != null &&
    request.substitute_player_id === account.playerId && request.status === 'Filled' && isUpcoming(game, stamp)
  const reason = opening ? claimBlock(account, request, assignments, stamp, rosterGames) : null
  const action = opening ? 'Claim opening' : 'Cancel assignment'
  const close = () => { setConfirm(false); actionButton.current?.focus() }
  async function submit() {
    const saved = await run(async () => {
      if (opening) {
        const block = claimBlock(account, request, assignments, Date.now(), rosterGames)
        if (block) throw new Error(block)
        await claimSubstitute(request.request_id)
      } else {
        if (!cancelable || !isUpcoming(game)) throw new Error('Only your own upcoming assignment can be canceled.')
        await cancelSubstitute(request.request_id)
      }
    }, opening ? 'Substitute assignment confirmed.' : 'Substitute assignment canceled.')
    if (saved) close()
  }
  const ownRequest = kind === 'team' && account.playerId != null && request.absent_player_id === account.playerId
  const completedAssignment = kind === 'assignments' && historical && game.status === 'Completed'
  const status = completedAssignment ? 'Completed' : kind === 'assignments' && !historical && request.status === 'Filled'
    ? 'Confirmed' : request.status
  const classes = ['card panel substitute-card', historical || emphasis === 'later' ? 'substitute-compact' : null,
    emphasis === 'next' ? 'substitute-next' : null].filter(Boolean).join(' ')
  return <article className={classes}>
    <div className="substitute-card-header">
      <div className="substitute-matchup">
        <h3><TeamLabel name={team ?? 'Requesting team unavailable'} color={teamColor} /></h3>
        <p>{team ? 'vs. ' + (opponent ?? 'Opponent unavailable') : matchup}</p>
      </div>
      <div className="actions"><StatusBadge value={status} />
        {historical && !completedAssignment && status !== game.status && <StatusBadge value={game.status} />}
        {ownRequest && <span className="pill">Your request</span>}
      </div>
    </div>
    <GameWhenWhere startTime={game.start_time} rink={rink} />
    <div className="actions"><strong className="pill">{request.position_needed ?? 'Position unavailable'}</strong></div>
    {kind === 'team' && <dl className="request-facts">
        <div><dt>Absent player</dt><dd>{playerName(request.absentPlayer ?? (ownRequest ? account.player : null)) || 'Unavailable'}</dd></div>
        {request.substitute_player_id != null && <div><dt>Assigned substitute</dt>
          <dd>{request.substitute_player_id === account.playerId ? 'You' : playerName(request.substitutePlayer) || 'Unavailable'}</dd></div>}
    </dl>}
    {opening && <div className="request-priority">
      {priority == null ? <p>Free agent priority timing is unavailable.</p>
        : priority > stamp ? <>
          <strong>Free agent priority</strong>
          <p>Exclusive window ends <time dateTime={new Date(priority).toISOString()}>{gameTime(priority)}</time>.</p>
        </> : <strong>Open to all eligible players</strong>}
    </div>}
    <div className="substitute-card-footer">
      {reason && <p>{reason}</p>}
      <small>Request #{request.request_id}</small>
      {(opening ? !reason : cancelable) && <button type="button" className="secondary" ref={actionButton} onClick={() => setConfirm(true)}
        disabled={pending || refreshing || !run || confirm}>{action}</button>}
    </div>
    {confirm && (opening ? !reason : cancelable) && <ConfirmAction title={action + '?'} label={opening ? 'Confirm claim' : 'Confirm cancellation'}
      pending={pending || refreshing} onClose={close} onConfirm={submit}>
      <p>{team ? 'Team ' + team + ' · ' : ''}{matchup} · {rink} · {gameTime(game.start_time)}</p>
      <p>{opening ? 'The league checks eligibility and whether this request is still available.'
        : Date.parse(game.start_time) - Date.now() > 24 * hour
          ? 'This request reopens and keeps its original free agent priority window.'
          : 'The game starts within 24 hours, so this request will be canceled.'}</p>
    </ConfirmAction>}
  </article>
}

function RequestGroups({ requests, section, stamp, renderCard }) {
  const isAssignment = section === 'assignments'
  const ordered = [...requests].sort((a, b) => Date.parse(a.game.start_time) - Date.parse(b.game.start_time) ||
    a.request_id - b.request_id)
  const upcoming = []
  const history = []
  for (const request of ordered) {
    const future = isAssignment ? isUpcoming(request.game, stamp)
      : Date.parse(request.game.start_time) > stamp && request.game.status !== 'Completed'
    const group = future ? upcoming : history
    group.push(request)
  }
  const nextDate = isAssignment && upcoming.length ? denverDate(new Date(upcoming[0].game.start_time)) : null
  const firstLater = nextDate ? upcoming.findIndex(request => denverDate(new Date(request.game.start_time)) !== nextDate) : -1
  const next = firstLater < 0 ? upcoming : upcoming.slice(0, firstLater)
  const later = firstLater < 0 ? [] : upcoming.slice(firstLater)
  return <>
    <section className="section">
      <h2>{isAssignment ? 'Upcoming assignments' : 'Upcoming requests'}</h2>
      {isAssignment ? <>
        <section className="section">
          <h3>Next game day</h3>
          {next.length ? <div className="substitute-list">{next.map(request => renderCard(request, false, 'next'))}</div>
            : <div className="card panel"><p>{history.length ? 'No upcoming assignments.' : 'No confirmed assignments are visible.'}</p></div>}
        </section>
        <section className="section">
          <h3>Later assignments</h3>
          {later.length ? <div className="substitute-list">{later.map(request => renderCard(request, false, 'later'))}</div>
            : <p>No later assignments.</p>}
        </section>
      </> : upcoming.length ? <div className="substitute-list">{upcoming.map(request => renderCard(request))}</div>
        : <div className="card panel"><p>No upcoming requests for your team are visible.</p></div>}
    </section>
    <details className="card panel report-legend substitute-history">
      <summary>{isAssignment ? 'Past assignments' : 'Historical requests'} <span className="pill">{history.length}</span></summary>
      {history.length ? <div className="substitute-list">{history.map(request => renderCard(request, true))}</div>
        : <p>{isAssignment ? 'No past assignments are visible.' : 'No historical requests are visible.'}</p>}
    </details>
  </>
}

function HubLists({ data, account, refresh, refreshing }) {
  const { now, pending } = usePlayerActions()
  const [section, setSection] = useState('openings')
  const defaults = { position: account.player?.position ?? '', date: '', team: '', rink: '' }
  const [filters, setFilters] = useState(defaults)
  const stamp = now ?? Date.now()
  const openings = data.requests.filter(request => isUpcoming(request.game, stamp))
  const visible = section === 'openings' ? filterOpenings(openings, filters)
    : section === 'assignments' ? data.assignments : data.teamRequests
  function renderCard(request, historical = false, emphasis) {
    return <RequestCard key={section + '-' + request.request_id} request={request} kind={section} account={account}
      assignments={data.assignments} rosterGames={data.rosterGames} refreshing={refreshing} historical={historical} emphasis={emphasis} />
  }
  return <section className="section" aria-label="Substitute requests">
    <div className="report-tabs hub-tabs" role="group" aria-label="Request category">
      {sections.filter(([key]) => key !== 'team' || account.team).map(([key, label]) =>
        <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)}>{label}</button>)}
    </div>
    {section === 'openings' && <>
      <OpeningFilters requests={openings} filters={filters} setFilters={setFilters} reset={() => setFilters(defaults)} />
      <p className="report-footnote">Displayed openings may be claimed by another player. The league checks availability and eligibility when you submit.</p>
    </>}
    <div className="actions"><strong>{visible.length} {visible.length === 1 ? 'request' : 'requests'}</strong>
      <button type="button" className="secondary" disabled={pending || refreshing} onClick={refresh}>Refresh requests</button></div>
    {section === 'team' && data.teamNamesError && <p className="error" role="status">
      Some player names are unavailable. {data.teamNamesError}
    </p>}
    {section === 'openings' ? (visible.length ? [...requestsByGameDate(visible)].map(([day, requests]) =>
      <section key={day} className="section">
        <h2>{formatGameDate(requests[0].game.start_time)} — {requests.length} {requests.length === 1 ? 'opening' : 'openings'}</h2>
        <div className="substitute-list">{requests.map(request => renderCard(request))}</div>
      </section>) : <div className="card panel"><p>No upcoming openings match these filters.</p></div>)
      : <RequestGroups requests={visible} section={section} stamp={stamp} renderCard={renderCard} />}
  </section>
}

export function SubstituteHub({ account }) {
  const { revision } = usePlayerActions()
  const id = account.season.browsing?.season_id
  const registration = useRegistration(account)
  const load = useCallback(() => loadSubstituteHub(id, account), [id, account])
  const result = useReport(load, id != null, revision)
  // Keep the current category and filters while refreshing the affected requests.
  const [previous, setPrevious] = useState(null)
  useEffect(() => {
    if (result.data) setPrevious(result.data)
  }, [result.data])
  const displayed = result.data ?? previous
  const effectiveAccount = registration.data !== undefined ? { ...account, registration: registration.data } : account
  return <>
    <div className="page-heading"><h1>Substitute Hub</h1><p>Find openings, manage your assignments, and follow your team’s requests.</p></div>
    {!account.team && <Registration account={account} result={registration} condensed />}
    {id == null ? <div className="card panel"><p>No season is available to browse.</p></div> : <>
      <ReportState result={result} subject="substitute requests" />
      {displayed && <HubLists data={displayed} account={effectiveAccount} refresh={result.retry ?? (() => {})}
        refreshing={result.pending || Boolean(result.error)} />}
    </>}
  </>
}
