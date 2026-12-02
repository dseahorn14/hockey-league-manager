import { useCallback, useEffect, useRef, useState } from 'react'
import { gameTime } from './league'
import { cancelSubstitute, claimSubstitute, loadSubstituteHub } from './player-data'
import { claimBlock, filterOpenings, hour, isUpcoming, priorityEnds } from './player-rules'
import { ConfirmAction, StatusBadge, usePlayerActions } from './player-actions'
import { ReportState, useReport } from './report-ui'
import { Registration, useRegistration } from './registration'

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

function RequestCard({ request, kind, account, assignments, refreshing }) {
  const { pending, run, now } = usePlayerActions()
  const [confirm, setConfirm] = useState(false)
  const actionButton = useRef(null)
  const { game } = request
  const { team, opponent, matchup, rink } = fixture(request)
  const stamp = now ?? Date.now()
  const priority = priorityEnds(request)
  const opening = kind === 'openings'
  const cancelable = kind === 'assignments' && account.playerId != null &&
    request.substitute_player_id === account.playerId && request.status === 'Filled' && isUpcoming(game, stamp)
  const reason = opening ? claimBlock(account, request, assignments, stamp) : null
  const action = opening ? 'Claim opening' : 'Cancel assignment'
  const close = () => { setConfirm(false); actionButton.current?.focus() }
  async function submit() {
    const saved = await run(async () => {
      if (opening) {
        const block = claimBlock(account, request, assignments)
        if (block) throw new Error(block)
        await claimSubstitute(request.request_id)
      } else {
        if (!cancelable || !isUpcoming(game)) throw new Error('Only your own upcoming assignment can be canceled.')
        await cancelSubstitute(request.request_id)
      }
    }, opening ? 'Substitute assignment confirmed.' : 'Substitute assignment canceled.')
    if (saved) close()
  }
  return <article className="card panel substitute-card">
    <div className="substitute-card-header">
      <div><h3>{team ? team + ' vs ' + (opponent ?? 'Opponent unavailable') : matchup}</h3>
        <p>{gameTime(game.start_time)} · {rink}</p></div>
      <StatusBadge value={request.status} />
    </div>
    <div className="actions">
      <strong>{request.position_needed ?? 'Position unavailable'}</strong>
      <span className="report-footnote">Request #{request.request_id}</span>
    </div>
    {!team && <p className="report-footnote">The requesting side is unavailable in the visible records.</p>}
    {opening && <p className="report-footnote">
      {priority == null ? 'Free agent priority timing is unavailable.'
        : priority > stamp ? 'Free agent priority until ' + gameTime(priority) + '.'
          : 'Free agent priority ended ' + gameTime(priority) + '.'}
    </p>}
    {reason && <p>{reason}</p>}
    {(opening ? !reason : cancelable) && <div>
      <button type="button" className="secondary" ref={actionButton} onClick={() => setConfirm(true)}
        disabled={pending || refreshing || !run || confirm}>{action}</button>
    </div>}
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

function HubLists({ data, account, refresh, refreshing }) {
  const { now, pending } = usePlayerActions()
  const [section, setSection] = useState('openings')
  const defaults = { position: account.player?.position ?? '', date: '', team: '', rink: '' }
  const [filters, setFilters] = useState(defaults)
  const stamp = now ?? Date.now()
  const openings = data.requests.filter(request => isUpcoming(request.game, stamp))
  const visible = section === 'openings' ? filterOpenings(openings, filters)
    : section === 'assignments' ? data.assignments : data.teamRequests
  const emptyMessages = {
    openings: 'No upcoming openings match these filters.',
    assignments: 'No confirmed assignments are visible.',
    team: 'No requests for your team are visible.',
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
    {visible.length ? <div className="substitute-list">{visible.map(request =>
      <RequestCard key={section + '-' + request.request_id} request={request} kind={section} account={account}
        assignments={data.assignments} refreshing={refreshing} />)}</div>
      : <div className="card panel"><p>{emptyMessages[section]}</p></div>}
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
    {id == null ? <div className="card panel"><p>No season is available to browse.</p></div> : <>
      <ReportState result={result} subject="substitute requests" />
      {displayed && <HubLists data={displayed} account={effectiveAccount} refresh={result.retry ?? (() => {})}
        refreshing={result.pending || Boolean(result.error)} />}
    </>}
    <Registration account={account} result={registration} />
  </>
}
