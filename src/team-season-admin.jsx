import { useState } from 'react'
import { adminMutation, loadAdminCatalog, loadAdminRosterData } from './admin-data'
import { isEditableSeason } from './admin-rules'
import { AdminAction, InputField, SelectField, useAdminReport } from './admin-ui'
import { playerName, seasonName } from './dashboard'
import { denverDate } from './league'
import { calendarDateError } from './date-input'
import { usePlayerActions } from './player-actions'
import { ReportState, TeamLabel, useReport } from './report-ui'

function TeamForm({ account, team }) {
  const initialColor = team?.team_color ?? ''
  const [teamName, setTeamName] = useState(team?.team_name ?? '')
  const [color, setColor] = useState(initialColor || '#2563eb')
  const { pending, run } = usePlayerActions()
  async function save(event) {
    event.preventDefault()
    if (!teamName.trim() || !color) return
    const args = { p_team_name: teamName.trim(), p_team_color: color }
    if (team) args.p_team_id = team.team_id
    const ok = await run(() => adminMutation(account, team ? 'update_team' : 'create_team', args), team ? 'Team identity updated.' : 'Team created.')
    if (ok && !team) setTeamName('')
  }
  return <form className="section" onSubmit={save}>
    <h3>{team ? 'Edit team identity' : 'Create team'}</h3>
    {team && <p>Changing this shared name or color also changes how the team appears in historical seasons.</p>}
    <div className="admin-fields">
      <InputField label="Team name" value={teamName} required onChange={event => setTeamName(event.target.value)} />
      <InputField label="Team color" type="color" value={/^#[\da-f]{6}$/i.test(color) ? color : '#2563eb'}
        onChange={event => setColor(event.target.value)} />
      <div><TeamLabel name={teamName.trim() || 'Team name preview'} color={color} /></div>
    </div>
    <div className="actions"><button type="submit" className="primary" disabled={pending || !teamName.trim()}>
      {team ? 'Save team identity' : 'Create team'}</button></div>
  </form>
}

function SeasonForm({ account }) {
  const currentYear = Number(denverDate().slice(0, 4))
  const [draft, setDraft] = useState({ name: 'Spring', year: String(currentYear), start: '', end: '', league: '' })
  const { pending, run } = usePlayerActions()
  const yearError = /^[1-9]\d{3}$/.test(draft.year) && Number(draft.year) >= 1900
    ? null : 'Enter a season year from 1900 through 9999.'
  const startError = calendarDateError(draft.start, { label: 'start date' })
  const endError = calendarDateError(draft.end, { label: 'end date' }) ??
    (!startError && draft.end < draft.start ? 'Choose an end date on or after the start date.' : null)
  const invalid = Boolean(yearError || startError || endError || !draft.league.trim())
  function change(key, value) { setDraft(current => ({ ...current, [key]: value })) }
  async function save(event) {
    event.preventDefault()
    if (invalid) return
    if (await run(() => adminMutation(account, 'create_season', {
      p_name: draft.name, p_year: Number(draft.year), p_start_date: draft.start,
      p_end_date: draft.end, p_league: draft.league.trim(),
    }), 'Season created.')) setDraft({ ...draft, start: '', end: '', league: '' })
  }
  return <form className="card panel" onSubmit={save}>
    <h3>Create season</h3>
    <div className="admin-fields">
      <SelectField label="Season name" value={draft.name} onChange={event => change('name', event.target.value)}>
        {['Spring', 'Summer', 'Fall'].map(value => <option key={value}>{value}</option>)}
      </SelectField>
      <InputField label="Season year" type="number" min="1900" max="9999" step="1" required value={draft.year} error={yearError}
        onChange={event => change('year', event.target.value)} />
      <InputField label="Start date" type="date" required value={draft.start} error={startError} onChange={event => change('start', event.target.value)} />
      <InputField label="End date" type="date" required value={draft.end} error={endError} onChange={event => change('end', event.target.value)} />
      <InputField label="League name" required value={draft.league} onChange={event => change('league', event.target.value)} />
    </div>
    <p className="report-footnote">Register teams and schedule games after creating the season.</p>
    <div className="actions"><button type="submit" className="primary" disabled={pending || invalid}>Create season</button></div>
  </form>
}

function TeamRegistration({ account, team, season }) {
  const report = useAdminReport(loadAdminRosterData, season.season_id)
  const [selected, setSelected] = useState('')
  const data = report.data
  if (!data) return <ReportState result={report} subject="eligible captains" />
  const players = data.players.filter(player =>
    ['Skater', 'Goalie'].includes(player.position) &&
    !data.members.some(row => row.active && row.player_id === player.player_id) &&
    !data.applications.some(row => row.player_id === player.player_id && row.approval_status === 'Approved'))
  const player = players.find(row => String(row.player_id) === selected)
  return <>
    <SelectField label="Eligible captain" value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Choose a captain</option>{players.map(row => <option key={row.player_id} value={row.player_id}>{playerName(row)} · {row.position}</option>)}
    </SelectField>
    <p>The database creates the captain’s initial roster membership when the team is registered.</p>
    <div className="actions"><AdminAction label="Register team" title="Register team for this season?"
      description={<p>{team.team_name} · {seasonName(season)} · Captain {playerName(player)}</p>}
      disabled={!player || !isEditableSeason(season)} success="Team registered for the season."
      action={() => adminMutation(account, 'register_team_season', {
        p_team_id: team.team_id, p_season_id: season.season_id, p_captain_id: player.player_id,
      })} /></div>
  </>
}

function Catalog({ data, account }) {
  const [teamId, setTeamId] = useState('')
  const [seasonId, setSeasonId] = useState('')
  const team = data.teams.find(row => String(row.team_id) === teamId) ?? data.teams[0]
  const teamSeasons = data.registrations.filter(row => row.team_id === team?.team_id)
  const eligible = data.seasons.filter(season => isEditableSeason(season) &&
    !teamSeasons.some(row => row.season_id === season.season_id))
  const target = eligible.find(row => String(row.season_id) === seasonId) ?? eligible[0]
  const years = [...new Set(data.seasons.map(season => season.year))].sort((a, b) => b - a)
  const today = denverDate()
  return <>
    <section className="card panel"><h2>Teams</h2><TeamForm account={account} />
      <SelectField label="Browse teams" value={team?.team_id ?? ''} onChange={event => setTeamId(event.target.value)}>
        {!team && <option value="">No existing teams</option>}
        {data.teams.map(row => <option key={row.team_id} value={row.team_id}>{row.team_name}</option>)}
      </SelectField>
      {team && <>
        <TeamForm key={team.team_id + ':' + team.team_name + ':' + team.team_color} account={account} team={team} />
        <h3>Team season history</h3>
        {teamSeasons.length ? <ul className="records">{teamSeasons.map(row => <li key={row.team_season_id}>
          {seasonName(data.seasons.find(season => season.season_id === row.season_id)) ?? 'Season unavailable'} · {row.active ? 'Active registration' : 'Inactive registration'}
        </li>)}</ul> : <p>No season registrations.</p>}
        <h3>Register for a season</h3>
        <SelectField label="Registration season" value={target?.season_id ?? ''} onChange={event => setSeasonId(event.target.value)}>
          {!target && <option value="">No eligible seasons</option>}
          {eligible.map(row => <option key={row.season_id} value={row.season_id}>{seasonName(row)}</option>)}
        </SelectField>
        {target && <TeamRegistration key={team.team_id + ':' + target.season_id} account={account} team={team} season={target} />}
      </>}
    </section>
    <section className="section"><h2>Seasons</h2><SeasonForm account={account} />
      {years.map(year => <section key={year} className="card panel"><h3>{year}</h3>
        <ul className="records">{data.seasons.filter(row => row.year === year).map(row => <li key={row.season_id}>
          <div><strong>{row.name} · {row.league}</strong><p>{row.start_date} to {row.end_date}</p></div>
          <div><span>{data.registrations.filter(team => team.season_id === row.season_id).length} registered teams</span>{' '}
            <span className="pill">{today < row.start_date ? 'Upcoming' : today > row.end_date ? 'Historical' : 'Current'}</span></div>
        </li>)}</ul></section>)}
    </section>
  </>
}

export function TeamSeasonAdmin({ account }) {
  const { revision } = usePlayerActions()
  const result = useReport(loadAdminCatalog, true, revision)
  return <ReportState result={result} subject="teams and seasons">{result.data && <Catalog data={result.data} account={account} />}</ReportState>
}
