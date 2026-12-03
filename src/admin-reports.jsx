import { useCallback, useState } from 'react'
import { adminMutation, loadAdminReportData } from './admin-data'
import { AdminAction, AdminSeasonPanel, SelectField } from './admin-ui'
import { gameTime } from './league'
import { ReportState, TableRegion, useReport } from './report-ui'
import { formatNumber } from './reports'
import { usePlayerActions } from './player-actions'

const categories = ['Morning', 'Afternoon', 'Evening', 'Late Night']
const startClock = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })

export function demandTotals(rows) {
  const sum = key => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0)
  const requests = sum('substitute_requests')
  const filled = sum('filled_requests')
  return {
    games: rows.length, requests, average: rows.length ? requests / rows.length : null,
    filled, expired: sum('expired_requests'), fulfillment: requests ? 100 * filled / requests : null,
    skaters: sum('skater_requests'), goalies: sum('goalie_requests'),
  }
}

function ScoreValidation({ data, openGame }) {
  const [status, setStatus] = useState('')
  const games = new Map(data.games.map(game => [game.game_id, game]))
  const rows = data.validation.filter(row => !status || row.validation_status === status)
    .sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time) || a.game_id - b.game_id)
  return <section className="section">
    <h2>Game Score Validation</h2>
    <div className="commissioner-season"><SelectField label="Validation status" value={status} onChange={event => setStatus(event.target.value)}>
      <option value="">All statuses</option>{['Valid', 'Discrepancy'].map(value => <option key={value}>{value}</option>)}
    </SelectField></div>
    {rows.length ? <TableRegion label="Game Score Validation"><table className="report-table">
      <thead><tr>{['Game', 'Official H–A', 'Recorded H–A', 'Difference H / A', 'Status', 'Game management'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => {
        const game = games.get(row.game_id)
        return <tr key={row.game_id} className={row.validation_status === 'Valid' ? undefined : 'highlight-row'}>
          <th scope="row">{game ? game.home_team_name + ' vs. ' + game.away_team_name : 'Game ' + row.game_id}
            <small className="row-note">{gameTime(row.start_time)}</small></th>
          <td>{row.home_score ?? '—'}–{row.away_score ?? '—'}</td>
          <td>{row.recorded_home_goals}–{row.recorded_away_goals}</td>
          <td>{row.home_goal_difference ?? '—'} / {row.away_goal_difference ?? '—'}</td>
          <td>{row.validation_status}</td><td>{game && <button className="secondary" type="button" onClick={() => openGame(game)}>Manage game</button>}</td>
        </tr>
      })}</tbody>
    </table></TableRegion> : <p>No completed games match this filter.</p>}
  </section>
}

function SubstituteDemand({ data }) {
  const [type, setType] = useState('')
  const [period, setPeriod] = useState('')
  const filtered = data.demand.filter(row => (!type || row.game_type === type) && (!period || row.time_category === period))
  const totals = demandTotals(filtered)
  const buckets = new Map()
  for (const row of filtered) {
    const key = row.game_time.slice(0, 5)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(row)
  }
  const rows = [...buckets].sort(([a], [b]) => a.localeCompare(b)).map(([key, group]) => ({
    label: startClock.format(new Date('2000-01-01T' + key + ':00Z')), ...demandTotals(group),
  }))
  const max = Math.max(1, ...rows.map(row => row.requests))
  return <section className="section"><h2>Substitute Demand Analysis</h2>
    <p>Simulated demonstration data. Results describe completed games in the selected dataset.</p>
    <div className="card report-filters">
      <SelectField label="Demand game type" value={type} onChange={event => setType(event.target.value)}>
        <option value="">All game types</option><option>Regular</option><option>Postseason</option>
      </SelectField>
      <SelectField label="Mountain Time category" value={period} onChange={event => setPeriod(event.target.value)}>
        <option value="">All start times</option>{categories.map(value => <option key={value}>{value}</option>)}
      </SelectField>
    </div>
    <div className="commissioner-summary">
      {[['Games Analyzed', totals.games], ['Total Requests', totals.requests], ['Requests Per Game', formatNumber(totals.average, 2)],
        ['Filled', totals.filled], ['Expired', totals.expired], ['Fulfillment', totals.fulfillment == null ? '—' : formatNumber(totals.fulfillment, 1) + '%'],
        ['Skater Demand', totals.skaters], ['Goalie Demand', totals.goalies]].map(([label, value]) =>
        <article key={label} className="card panel"><h3>{label}</h3><strong>{value}</strong></article>)}
    </div>
    {rows.length ? <>
      <section className="card panel"><h3>Requests By Scheduled Start Time</h3>
        <ul className="admin-demand-bars" role="list">{rows.map(row => <li key={row.label}>
          <span>{row.label}</span><meter min="0" max={max} value={row.requests} aria-label={'Requests at ' + row.label} /><strong>{row.requests}</strong>
        </li>)}</ul>
      </section>
      <TableRegion label="Substitute demand by start time"><table className="report-table">
        <thead><tr>{['Start time (MT)', 'Games', 'Requests', 'Per game', 'Filled', 'Expired', 'Skaters', 'Goalies'].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th>
          {[row.games, row.requests, formatNumber(row.average, 2), row.filled, row.expired, row.skaters, row.goalies].map((value, index) => <td key={index}>{value}</td>)}
        </tr>)}</tbody></table></TableRegion>
    </> : <p>No completed games match these filters.</p>}
  </section>
}

function ReportSeason({ account, season, openGame }) {
  const { revision } = usePlayerActions()
  const load = useCallback(() => loadAdminReportData(account, season.season_id), [account, season.season_id])
  const result = useReport(load, true, revision)
  return <ReportState result={result} subject="administrative reports">
    {result.data && <>
      <ScoreValidation data={result.data} openGame={openGame} />
      <SubstituteDemand data={result.data} />
    </>}
  </ReportState>
}

export function AdminReports({ account, openGame }) {
  return <>
    <AdminSeasonPanel account={account}>{season =>
      <ReportSeason key={season.season_id} season={season} account={account} openGame={openGame} />}
    </AdminSeasonPanel>
    <section className="card panel"><h2>Expired Request Processing</h2>
      <p>Run the league-wide expiration check manually. It updates requests that meet the existing expiration rules.</p>
      <div className="actions"><AdminAction label="Process expired requests" title="Process expired substitute requests?"
        description={<p>This processes eligible requests across the league, regardless of the selected report season.</p>}
        action={() => adminMutation(account, 'process_expired_requests', {})}
        success={count => Number.isInteger(count) ? 'Processed ' + count + ' expired ' + (count === 1 ? 'request.' : 'requests.')
          : 'Expiration processing completed. The database did not return a request count.'} /></div>
    </section>
  </>
}
