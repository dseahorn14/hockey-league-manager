import { formatNumber, formatPercent, sortStats } from './reports'
import { TableRegion } from './report-ui'

const skaterColumns = [
  ['goals', 'G', 'Goals'], ['assists', 'A', 'Assists'], ['points', 'PTS', 'Points'],
  ['penalty_minutes', 'PIM', 'Penalty minutes'],
]
const goalieColumns = [
  ['shots_against', 'SA', 'Shots against'], ['saves', 'SV', 'Saves'],
  ['goals_against', 'GA', 'Goals against'], ['save_pct', 'SV%', 'Save percentage'],
]

const sum = (rows, key) => {
  const values = rows.map(row => row[key]).filter(value => value != null)
  return values.length ? values.reduce((total, value) => total + Number(value), 0) : null
}

function goalieStats(row) {
  const { shots_against: shots, saves } = row
  return { ...row,
    goals_against: shots != null && saves != null ? shots - saves : null,
    save_pct: shots > 0 && saves != null ? 100 * saves / shots : null,
  }
}

function BoxScoreTable({ team, kind, rows, columns, totals }) {
  if (!rows.length) return <p>No {kind.toLowerCase()} statistics are visible.</p>
  return <TableRegion label={team + ' ' + kind.toLowerCase() + ' statistics'}>
    <table className="report-table box-score-table">
      <caption>{kind}</caption>
      <thead><tr><th scope="col">Player</th>{columns.map(([key, label, title]) =>
        <th key={key} scope="col"><abbr title={title}>{label}</abbr></th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.player_id}>
        <th scope="row">{row.player_name || 'Player name unavailable'}
          {row.is_sub && <span className="row-note">Substitute</span>}
          {kind === 'Goalies' && (row.goals > 0 || row.assists > 0 || row.penalty_minutes > 0) &&
            <span className="row-note">{formatNumber(row.goals)} G · {formatNumber(row.assists)} A · {formatNumber(row.penalty_minutes)} PIM</span>}
        </th>
        {columns.map(([key]) => <td key={key}>{key === 'save_pct' ? formatPercent(row[key]) : formatNumber(row[key])}</td>)}
      </tr>)}</tbody>
      <tfoot><tr><th scope="row">{kind === 'Skaters' ? 'Team totals' : 'Goalie totals'}</th>
        {columns.map(([key]) => <td key={key}>{key === 'save_pct' ? formatPercent(totals[key]) : formatNumber(totals[key])}</td>)}
      </tr></tfoot>
    </table>
  </TableRegion>
}

export function TeamBoxScore({ title, rows }) {
  const players = rows.map(row => ({
    ...row,
    player_name: [row.player?.first_name, row.player?.last_name].filter(Boolean).join(' '),
    points: row.goals == null && row.assists == null ? null : Number(row.goals ?? 0) + Number(row.assists ?? 0),
  }))
  const isGoalie = row => (row.position_played ?? row.player?.position) === 'Goalie'
  const skaters = sortStats(players.filter(row => !isGoalie(row)), { key: 'points', direction: 'desc' }, ['goals'])
  const goalies = players.filter(isGoalie).map(goalieStats)
  const offense = Object.fromEntries(skaterColumns.map(([key]) => [key, sum(players, key)]))
  const goalieTotals = goalieStats({ shots_against: sum(goalies, 'shots_against'), saves: sum(goalies, 'saves') })
  return <section className="section">
    <h4>{title}</h4>
    {players.length ? <>
      <BoxScoreTable team={title} kind="Skaters" rows={skaters} columns={skaterColumns} totals={offense} />
      <BoxScoreTable team={title} kind="Goalies" rows={goalies} columns={goalieColumns} totals={goalieTotals} />
      {goalies.some(row => row.goals > 0 || row.assists > 0 || row.penalty_minutes > 0) &&
        (skaters.length ? <p className="report-footnote">Team totals include goalie goals, assists, and penalties.</p>
          : <p className="report-footnote">Team totals · {formatNumber(offense.goals)} G · {formatNumber(offense.assists)} A · {formatNumber(offense.points)} PTS · {formatNumber(offense.penalty_minutes)} PIM</p>)}
    </> : <p>No player statistics are visible for this team.</p>}
  </section>
}
