import { useCallback, useState } from 'react'
import { adminMutation, loadAdminRosterData, loadPlayerEmail, loadPlayerHistory } from './admin-data'
import { isEditableSeason } from './admin-rules'
import { AdminAction, AdminSeasonPanel, InputField, SelectField, useAdminReport } from './admin-ui'
import { playerName, seasonName } from './dashboard'
import { denverDate } from './league'
import { calendarDateError } from './date-input'
import { ConfirmAction, usePlayerActions } from './player-actions'
import { ReportState, TableRegion, useReport } from './report-ui'

const pageSize = 20
const name = player => playerName(player) || 'Name unavailable'

function EmailCell({ account, id }) {
  const [show, setShow] = useState(false)
  const load = useCallback(async () => {
    const email = await loadPlayerEmail(account, id)
    if (email != null && typeof email !== 'string') throw new Error('The email RPC returned an unrecognized response.')
    return email
  }, [account, id])
  const result = useReport(load, show)
  if (!show) return <button type="button" className="secondary" onClick={() => setShow(true)}>Show email</button>
  if (result.pending) return <span role="status">Loading email…</span>
  if (result.error) return <span className="error" role="alert">{result.error}{' '}
    <button type="button" className="secondary" onClick={result.retry}>Retry</button></span>
  return <span className="admin-email">{result.data ?? 'Unavailable'}{' '}
    <button type="button" className="secondary" onClick={() => setShow(false)}>Hide</button></span>
}

function PlayerForm({ account, player, email = '', historical = false, onSaved }) {
  const [draft, setDraft] = useState({ first: player?.first_name ?? '', last: player?.last_name ?? '',
    email, position: player?.position ?? 'Skater' })
  const [confirm, setConfirm] = useState(false)
  const { pending, run } = usePlayerActions()
  function field(key, value) { setDraft({ ...draft, [key]: value }) }
  async function save() {
    const params = { p_first_name: draft.first.trim(), p_last_name: draft.last.trim(),
      p_email: draft.email.trim(), p_position: historical ? player.position : draft.position }
    if (player) params.p_player_id = player.player_id
    const success = await run(() => adminMutation(account, player ? 'update_player' : 'create_player', params),
      player ? 'Player record updated.' : id => 'Player record created (ID ' + id + ').')
    if (success) onSaved()
  }
  return <form className="card panel" onSubmit={event => { event.preventDefault(); setConfirm(true) }}>
    <h3>{player ? 'Edit player' : 'Create player'}</h3>
    <fieldset className="admin-fields" disabled={pending || confirm}>
      <InputField label="First name" value={draft.first} required onChange={event => field('first', event.target.value)} />
      <InputField label="Last name" value={draft.last} required onChange={event => field('last', event.target.value)} />
      <InputField label="Email address" type="email" value={draft.email} required onChange={event => field('email', event.target.value)} />
      <SelectField label="Player position" value={draft.position} disabled={historical} onChange={event => field('position', event.target.value)}>
        <option>Skater</option><option>Goalie</option>
      </SelectField>
    </fieldset>
    {historical && <p>Position is fixed because this player has recorded game participation.</p>}
    <div className="actions"><button type="submit" className="primary"
      disabled={pending || confirm || !draft.first.trim() || !draft.last.trim() || !draft.email.trim()}>
      {player ? 'Review player changes' : 'Review new player'}</button></div>
    {confirm && <ConfirmAction title={player ? 'Save changes to this player?' : 'Create this player record?'}
      label={player ? 'Save player' : 'Create player'} pending={pending} onConfirm={save} onClose={() => setConfirm(false)}>
      <p>{draft.first.trim()} {draft.last.trim()} · {draft.position}. Player records are separate from login accounts.</p>
    </ConfirmAction>}
  </form>
}

function EditPlayer({ account, player, onSaved }) {
  const id = player.player_id
  const load = useCallback(async () => {
    const [email, historical] = await Promise.all([loadPlayerEmail(account, id), loadPlayerHistory(account, id)])
    if (email != null && typeof email !== 'string') throw new Error('The email RPC returned an unrecognized response.')
    return { email, historical }
  }, [account, id])
  const result = useReport(load)
  return <ReportState result={result} subject="player record">{result.data && <PlayerForm account={account} player={player}
    email={result.data.email ?? ''} historical={result.data.historical} onSaved={onSaved} />}</ReportState>
}

function PlayerDirectory({ account, data }) {
  const [filters, setFilters] = useState({ search: '', position: '', team: '', status: '', sort: 'name' })
  const [page, setPage] = useState(0)
  const [editor, setEditor] = useState(null)
  const roster = new Map(data.members.filter(row => row.active).map(row => [row.player_id, row.team_season_id]))
  const teams = new Map(data.teams.map(row => [row.team_season_id, row.team?.team_name]))
  const application = new Map(data.applications.map(row => [row.player_id, row.approval_status]))
  const term = filters.search.trim().toLowerCase()
  const rows = data.players.filter(player => {
    const id = player.player_id
    return (!term || name(player).toLowerCase().includes(term) || String(id).includes(term)) &&
      (!filters.position || player.position === filters.position) &&
      (!filters.team || String(roster.get(id)) === filters.team) &&
      (!filters.status || (application.get(id) ?? 'None') === filters.status)
  }).sort((a, b) => {
    const alpha = name(a).localeCompare(name(b)) || a.player_id - b.player_id
    if (filters.sort === 'id') return a.player_id - b.player_id
    return filters.sort === 'reverse' ? -alpha : alpha
  })
  const index = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  function change(key, value) { setFilters({ ...filters, [key]: value }); setPage(0) }
  return <section className="section">
    <h2>Player directory</h2>
    <p className="report-footnote">Player records are separate from Supabase login accounts.</p>
    <div className="actions"><button type="button" className="secondary" onClick={() => setEditor('new')}>New player</button>
      {editor != null && <button type="button" className="secondary" onClick={() => setEditor(null)}>Close player form</button>}</div>
    {editor === 'new' && <PlayerForm account={account} onSaved={() => setEditor(null)} />}
    {editor && editor !== 'new' && <EditPlayer key={editor.player_id} account={account} player={editor} onSaved={() => setEditor(null)} />}
    <div className="card report-filters">
      <InputField label="Search name or player ID" value={filters.search} onChange={event => change('search', event.target.value)} />
      <SelectField label="Registered position" value={filters.position} onChange={event => change('position', event.target.value)}>
        <option value="">All positions</option><option>Skater</option><option>Goalie</option>
      </SelectField>
      <SelectField label="Roster team" value={filters.team} onChange={event => change('team', event.target.value)}>
        <option value="">All teams</option>{data.teams.map(team => <option key={team.team_season_id} value={team.team_season_id}>{team.team?.team_name ?? team.team_season_id}</option>)}
      </SelectField>
      <SelectField label="Free-agent registration" value={filters.status} onChange={event => change('status', event.target.value)}>
        <option value="">All statuses</option><option>Pending</option><option>Approved</option><option>Rejected</option><option>None</option>
      </SelectField>
      <SelectField label="Sort directory" value={filters.sort} onChange={event => change('sort', event.target.value)}>
        <option value="name">Name A–Z</option><option value="reverse">Name Z–A</option><option value="id">Player ID</option>
      </SelectField>
    </div>
    {!rows.length ? <p>No matching players.</p> : <TableRegion label="Player directory">
      <table className="report-table"><thead><tr>{['Name', 'Player ID', 'Position', 'Team / free-agent status', 'Email', 'Actions'].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.slice(index * pageSize, (index + 1) * pageSize).map(player => <tr key={player.player_id}>
          <th scope="row">{name(player)}</th><td>{player.player_id}</td><td>{player.position}</td>
          <td>{teams.get(roster.get(player.player_id)) ?? application.get(player.player_id) ?? 'Unassigned'}</td>
          <td><EmailCell account={account} id={player.player_id} /></td><td><button type="button" className="secondary"
            aria-label={'Edit ' + name(player)} onClick={() => setEditor(player)}>Edit</button></td>
        </tr>)}</tbody></table>
    </TableRegion>}
    <div className="actions">
      <button type="button" className="secondary" disabled={!index} onClick={() => setPage(index - 1)}>Previous page</button>
      <span role="status">{rows.length ? index * pageSize + 1 : 0}–{Math.min((index + 1) * pageSize, rows.length)} of {rows.length}</span>
      <button type="button" className="secondary" disabled={(index + 1) * pageSize >= rows.length} onClick={() => setPage(index + 1)}>Next page</button>
    </div>
  </section>
}

function TeamRoster({ account, season, data, team }) {
  const [playerId, setPlayerId] = useState('')
  const [joined, setJoined] = useState(() => season.start_date > denverDate() ? season.start_date : denverDate())
  const [captain, setCaptain] = useState('')
  const byId = new Map(data.players.map(player => [player.player_id, player]))
  const id = team.team_season_id
  const existing = data.members.filter(row => row.team_season_id === id)
    .sort((a, b) => name(byId.get(a.player_id)).localeCompare(name(byId.get(b.player_id))))
  const active = existing.filter(row => row.active)
  const capacity = { Skater: 15 - active.filter(row => byId.get(row.player_id)?.position === 'Skater').length,
    Goalie: 1 - active.filter(row => byId.get(row.player_id)?.position === 'Goalie').length }
  const eligible = data.players.filter(player => !existing.some(row => row.player_id === player.player_id) && canJoin(player.player_id))
  const editable = team.active && isEditableSeason(season)
  const joiningDateError = calendarDateError(joined, { min: season.start_date, max: season.end_date, label: 'joining date' })

  function canJoin(candidate) {
    return capacity[byId.get(candidate)?.position] > 0 &&
      !data.members.some(member => member.active && member.player_id === candidate) &&
      !data.applications.some(row => row.player_id === candidate && row.approval_status === 'Approved')
  }
  function mutate(rpc, args) {
    if (!team.active || !isEditableSeason(season)) throw new Error('Historical or inactive team rosters are read-only.')
    return adminMutation(account, rpc, { p_team_season_id: id, ...args })
  }
  return <section className="card panel">
    <h3>{team.team?.team_name ?? 'Team roster'} · {seasonName(season)}</h3>
    <p>Captain {name(byId.get(team.captain_id))} · {15 - capacity.Skater}/15 skaters · {1 - capacity.Goalie}/1 goalie</p>
    <p>Remaining capacity {Math.max(0, capacity.Skater)} skater · {Math.max(0, capacity.Goalie)} goalie</p>
    {!editable && <p>This roster is read-only.</p>}
    {[true, false].map(status => <div key={String(status)} className="section">
      <h4>{status ? 'Active roster' : 'Inactive memberships'}</h4>
      <ul className="records">{existing.filter(row => row.active === status).map(row =>
        <li key={row.player_id}><div><strong>{name(byId.get(row.player_id))}</strong>{row.player_id === team.captain_id && ' · Captain'}
          <p>{byId.get(row.player_id)?.position ?? 'Position unavailable'} · Joined {row.joined_date ?? '—'}</p></div>
          {editable && row.player_id !== team.captain_id && <AdminAction label={status ? 'Deactivate' : 'Reactivate'}
            title={status ? 'Deactivate membership?' : 'Reactivate membership?'} disabled={!status && !canJoin(row.player_id)}
            description={<p>{name(byId.get(row.player_id))} · Historical membership is preserved. Existing participation may prevent this change.</p>}
            success="Roster membership updated." action={() => mutate('set_roster_member_status', {
              p_player_id: row.player_id, p_active: !status,
            })} />}</li>)}</ul>
      {!existing.some(row => row.active === status) && <p>No memberships in this category.</p>}
    </div>)}
    {editable && <>
      <p className="report-footnote">Reassign the captain before deactivating their membership.</p>
      <div className="admin-fields">
        <SelectField label="Eligible player" value={playerId} onChange={event => setPlayerId(event.target.value)}>
          <option value="">Choose a player</option>{eligible.map(player => <option key={player.player_id} value={player.player_id}>{name(player)} · {player.position}</option>)}
        </SelectField>
        <InputField label="Joining date" type="date" required min={season.start_date} max={season.end_date} value={joined} error={joiningDateError}
          onChange={event => setJoined(event.target.value)} />
      </div>
      <div className="actions"><AdminAction label="Add roster member" title="Add this player to the roster?"
        description={<p>{name(byId.get(Number(playerId)))} · {joined}</p>}
        disabled={!eligible.some(player => String(player.player_id) === playerId) || Boolean(joiningDateError)}
        success="Roster member added." action={() => {
          if (joiningDateError) throw new Error(joiningDateError)
          return mutate('add_roster_member', { p_player_id: Number(playerId), p_joined_date: joined })
        }} /></div>
      <div className="admin-fields"><SelectField label="New captain" value={captain} onChange={event => setCaptain(event.target.value)}>
        <option value="">Choose an active member</option>{active.filter(row => row.player_id !== team.captain_id).map(row =>
          <option key={row.player_id} value={row.player_id}>{name(byId.get(row.player_id))}</option>)}
      </SelectField></div>
      <div className="actions"><AdminAction label="Assign captain" title="Reassign team captain?"
        description={<p>{name(byId.get(Number(captain)))} will become captain.</p>}
        disabled={!active.some(row => String(row.player_id) === captain && row.player_id !== team.captain_id)}
        success="Team captain assigned." action={() => mutate('assign_team_captain', { p_player_id: Number(captain) })} /></div>
    </>}
  </section>
}

function RosterForSeason({ account, season }) {
  const result = useAdminReport(loadAdminRosterData, season.season_id)
  const [teamId, setTeamId] = useState('')
  const data = result.data
  const team = data?.teams.find(row => String(row.team_season_id) === teamId) ?? data?.teams[0]
  return <ReportState result={result} subject="players and rosters">{data && <>
    <PlayerDirectory account={account} data={data} />
    <div className="commissioner-season"><SelectField label="Roster details for team" value={team?.team_season_id ?? ''} onChange={event => setTeamId(event.target.value)}>
      {!team && <option value="">No registered teams</option>}
      {data.teams.map(row => <option key={row.team_season_id} value={row.team_season_id}>{row.team?.team_name ?? row.team_season_id}</option>)}
    </SelectField></div>
    {team && <TeamRoster key={team.team_season_id} account={account} season={season} data={data} team={team} />}
  </>}</ReportState>
}

export function RosterAdmin({ account }) {
  return <AdminSeasonPanel account={account}>{season =>
    <RosterForSeason key={season.season_id} account={account} season={season} />}</AdminSeasonPanel>
}
