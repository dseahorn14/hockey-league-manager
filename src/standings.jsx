import { useCallback } from 'react'
import { loadStandings } from './report-data'
import { formatNumber, orderStandings } from './reports'
import { ReportState, SeasonSelect, TableRegion, TeamLabel, useReport, useSeasonChoice } from './report-ui'

const columns = [
  ['standing_rank', 'Rank', 'Official rank'], ['team_name', 'Team', 'Team name'],
  ['games_played', 'GP', 'Games played'], ['wins', 'W', 'Wins'], ['losses', 'L', 'Losses'],
  ['ties', 'T', 'Ties'], ['points', 'PTS', 'Points'], ['goals_for', 'GF', 'Goals for'],
  ['goals_against', 'GA', 'Goals against'], ['goal_differential', 'DIFF', 'Goal differential'],
]

export function Standings({ account }) {
  const choice = useSeasonChoice(account.season)
  const seasonId = choice.value?.season_id
  const load = useCallback(() => loadStandings(seasonId, account), [seasonId, account])
  const result = useReport(load, seasonId != null)
  const rows = orderStandings(result.data?.rows ?? [])
  return <>
    <div className="page-heading report-heading"><div><h1>Standings</h1><p>Official regular-season rankings.</p></div>
      <SeasonSelect season={account.season} choice={choice} /></div>
    {seasonId == null ? <div className="card panel"><p>No seasons are available to browse.</p></div>
      : <ReportState result={result} subject="standings">
        <div className="card panel standings-summary">
          <div><strong>{formatNumber(rows.length)}</strong><p>Teams in standings</p></div>
          <div><strong>{formatNumber(result.data?.games)}</strong><p>Completed regular-season games</p></div>
          <p>Win 2 points · Tie 1 point · Loss 0 points<br />Postseason games do not count toward standings.</p>
        </div>
        {rows.length ? <>
          <TableRegion label="Regular-season standings">
            <table className="report-table standings-table">
              <thead><tr>{columns.map(([key, label, description]) =>
                <th key={key} scope="col"><abbr title={description}>{label}</abbr></th>)}</tr></thead>
              <tbody>{rows.map(row => {
                const mine = result.data.myTeams.includes(row.team_season_id)
                return <tr key={row.team_season_id} className={mine ? 'highlight-row' : undefined}>
                  {columns.map(([key]) => key === 'team_name'
                    ? <th key={key} scope="row"><TeamLabel name={row.team_name} color={row.team_color} />{mine && <span className="row-note">My Team</span>}</th>
                    : <td key={key} className={key === 'points' ? 'strong-cell' : undefined}>{key === 'goal_differential' && row[key] > 0 ? '+' : ''}{formatNumber(row[key])}</td>)}
                </tr>
              })}</tbody>
            </table>
          </TableRegion>
          <details className="card panel report-legend"><summary>Column definitions</summary>
            <dl>{columns.slice(2).map(([key, label, description]) => <div key={key}><dt>{label}</dt><dd>{description}</dd></div>)}</dl>
          </details>
        </> : <div className="card panel"><p>No standings are visible for this season.</p></div>}
      </ReportState>}
  </>
}
