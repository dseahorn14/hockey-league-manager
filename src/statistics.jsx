import { useCallback, useId, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Search, Trophy } from 'lucide-react'
import { seasonName } from './dashboard'
import { loadStatistics } from './report-data'
import { formatNumber, formatPercent, sortStats, statName, statValue } from './reports'
import { ReportState, SeasonSelect, TableRegion, TeamLabel, useReport, useSeasonChoice } from './report-ui'

const definitions = {
  skaters: {
    name: 'Skaters', rankBy: 'points', secondary: ['goals'], leaders: [['points', 'Points leader'], ['goals', 'Goals leader'], ['assists', 'Assists leader']],
    fields: [
      ['games_played', 'GP', 'Games played'], ['goals', 'G', 'Goals'], ['assists', 'A', 'Assists'],
      ['points', 'PTS', 'Points'], ['penalty_minutes', 'PIM', 'Penalty minutes'], ['points_per_game', 'PTS/GP', 'Points per game', 2],
    ],
  },
  goalies: {
    name: 'Goalies', rankBy: 'save_percentage', secondary: ['games_played', 'saves'], leaders: [['save_percentage', 'Save percentage leader']],
    fields: [
      ['games_played', 'GP', 'Games played'], ['saves', 'Saves'], ['shots_against', 'Shots against'],
      ['goals_against', 'Goals against'], ['save_percentage', 'Save %', 'Save percentage', '%'],
      ['shutouts', 'Shutouts'], ['goals_against_per_game', 'GA/GP', 'Goals against per game', 2],
    ],
  },
  teams: {
    name: 'Teams', rankBy: 'win_percentage', secondary: ['games_played'], leaders: [],
    fields: [
      ['games_played', 'GP', 'Games played'], ['regular_games', 'Reg', 'Regular-season games'], ['postseason_games', 'Post', 'Postseason games'],
      ['win_percentage', 'Win %', 'Win percentage', '%'], ['goals_per_game', 'GF/GP', 'Goals for per game', 2],
      ['goals_against_per_game', 'GA/GP', 'Goals against per game', 2], ['penalty_minutes', 'PIM', 'Penalty minutes'],
      ['save_percentage', 'Save %', 'Save percentage', '%'], ['substitute_appearances', 'Subs', 'Substitute appearances'],
      ['postseason_result', 'Post result', 'Postseason result', 'text'],
    ],
  },
}

const pageSize = 20
const tabKeys = Object.keys(definitions)

function displayValue(row, key, format) {
  const value = statValue(row, key)
  if (format === '%') return formatPercent(value)
  if (format === 'text') return value || '—'
  return formatNumber(value, format)
}

function Leaders({ rows, definitions, secondary, scope, fields }) {
  const leaders = definitions.flatMap(([key, label]) => {
    const [leader] = sortStats(rows, { key, direction: 'desc' }, secondary)
    if (!leader || statValue(leader, key) == null) return []
    return [{ key, label, leader, format: fields.find(field => field[0] === key)?.[3] }]
  })
  if (!leaders.length) return null
  return <section className="section">
    <h2>{scope} leaders</h2>
    <div className="metrics">{leaders.map(({ key, label, leader, format }) => <article key={key} className="card metric leader">
      <span className="feature-icon"><Trophy size={17} /></span>
      <div><span>{label}</span><strong>{statName(leader) || 'Player name unavailable'}</strong></div>
      <b>{displayValue(leader, key, format)}</b>
    </article>)}</div>
  </section>
}

function Affiliation({ value }) {
  if (value?.isFreeAgent) return <abbr title="Approved free agent">FA</abbr>
  if (!value?.teams.length) return '—'
  return <div className="stat-affiliation">
    {value.teams.map(team => <TeamLabel key={team.id} name={team.team_name} color={team.team_color} />)}
    {value.former && <span className="row-note">Former roster</span>}
  </div>
}

function StatisticsTable({ account, tab, mode, seasonId, scope, rows }) {
  const { name, fields, rankBy, secondary, leaders } = definitions[tab]
  const teams = tab === 'teams'
  const showAffiliation = !teams && mode === 'season'
  const [sort, setSort] = useState({ key: rankBy, direction: 'desc' })
  const [search, setSearch] = useState('')
  const [minimum, setMinimum] = useState('')
  const [page, setPage] = useState(0)
  const columns = [['name', teams ? 'Team' : 'Player'], ...fields]
  const matching = sortStats(rows, sort, secondary, search, Number(minimum))
  const leaderRows = minimum ? rows.filter(row => row.games_played >= Number(minimum)) : rows
  const totalPages = Math.max(1, Math.ceil(matching.length / pageSize))
  const visiblePage = Math.min(page, totalPages - 1)
  const start = visiblePage * pageSize

  function changeSort(key, format) {
    setPage(0)
    setSort(current => ({
      key, direction: current.key === key ? (current.direction === 'asc' ? 'desc' : 'asc')
        : key === 'name' || format === 'text' ? 'asc' : 'desc',
    }))
  }

  return <div className="section">
    {leaders.length > 0 && <Leaders rows={leaderRows} definitions={leaders} scope={scope} fields={fields} secondary={secondary} />}
    <div className="card report-filters">
      <label className="report-field">Search {teams ? 'teams' : 'players'}
        <span className="search-field"><Search size={17} aria-hidden="true" />
          <input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0) }} />
        </span>
      </label>
      {tab === 'goalies' && <label className="report-field">Minimum games played
        <input type="number" min="0" step="1" value={minimum} onChange={event => {
          setMinimum(event.target.value === '' ? '' : String(Math.max(0, Math.floor(Number(event.target.value)))))
          setPage(0)
        }} />
      </label>}
    </div>
    {matching.length ? <>
      <TableRegion label={scope + ' ' + name.toLowerCase() + ' statistics'}>
        <table className="report-table statistics-table">
          <thead><tr><th scope="col">{teams ? <abbr title="Position in the selected sort order">Rank</abbr> : 'Rank'}</th>
            {columns.map(([key, label, description, format]) => {
              const sorted = sort.key === key
              const Icon = sorted ? sort.direction === 'asc' ? ArrowUp : ArrowDown : ArrowUpDown
              return <th key={key} scope="col" aria-sort={sorted ? sort.direction === 'asc' ? 'ascending' : 'descending' : undefined}>
                <button type="button" className="sort-button" title={description ?? label}
                  aria-label={(description ?? label) + ' sort'} onClick={() => changeSort(key, format)}>
                  {label}<Icon size={14} aria-hidden="true" />
                </button>
              </th>
            })}
            {showAffiliation && <th scope="col" className="affiliation-cell">Team</th>}
          </tr></thead>
          <tbody>{matching.slice(start, start + pageSize).map((row, index) => {
            const mine = teams ? row.isMyTeam ?? (account.season.active?.season_id === seasonId && account.team?.team_season_id === row.team_season_id)
              : account.playerId != null && row.player_id === account.playerId
            return <tr key={teams ? row.team_season_id : row.player_id} className={mine ? 'highlight-row' : undefined}>
              <td>{start + index + 1}</td>
              <th scope="row">{teams ? <TeamLabel name={row.team_name} color={row.team_color} /> : statName(row) || 'Player name unavailable'}
                {mine && <span className="row-note">{teams ? 'My Team' : 'You'}</span>}</th>
              {fields.map(([key, , , format]) => <td key={key} className={key === rankBy ? 'strong-cell' : undefined}>
                {displayValue(row, key, format)}
              </td>)}
              {showAffiliation && <td className="affiliation-cell"><Affiliation value={row.affiliation} /></td>}
            </tr>
          })}</tbody>
        </table>
      </TableRegion>
      <div className="report-pagination">
        <p aria-live="polite">{start + 1}–{Math.min(start + pageSize, matching.length)} of {matching.length}</p>
        <button type="button" className="secondary" disabled={visiblePage === 0} onClick={() => setPage(visiblePage - 1)}>Previous</button>
        <button type="button" className="secondary" disabled={visiblePage + 1 >= totalPages} onClick={() => setPage(visiblePage + 1)}>Next</button>
      </div>
    </> : <div className="card panel"><p>{rows.length ? 'No statistics match these filters.' : 'No statistics are visible for this scope.'}</p></div>}
    {tab === 'goalies' && <p className="report-footnote">A dash indicates an unavailable value. Save percentage is unavailable without shots faced.</p>}
    {teams && <>
      <p className="report-footnote">Rank follows the selected sort order. Team statistics include regular-season and postseason games.</p>
      <details className="card panel report-legend"><summary>Column definitions</summary>
        <dl>{fields.map(([key, label, description]) => <div key={key}><dt>{label}</dt><dd>{description}</dd></div>)}</dl>
      </details>
    </>}
  </div>
}

export function Statistics({ account }) {
  const id = useId()
  const tabRefs = useRef({})
  const [tab, setTab] = useState('skaters')
  const [mode, setMode] = useState('season')
  const choice = useSeasonChoice(account.season)
  const effectiveMode = tab === 'teams' ? 'season' : mode
  const seasonId = effectiveMode === 'season' ? choice.value?.season_id : undefined
  const enabled = effectiveMode === 'career' || seasonId != null
  const scope = effectiveMode === 'career' ? 'Career' : seasonName(choice.value)
  const load = useCallback(() => tab === 'teams'
    ? loadStatistics(tab, effectiveMode, seasonId, account)
    : loadStatistics(tab, effectiveMode, seasonId), [tab, effectiveMode, seasonId, account])
  const result = useReport(load, enabled)

  function tabKeysDown(event, key) {
    const index = tabKeys.indexOf(key)
    const nextIndex = { ArrowLeft: (index + tabKeys.length - 1) % tabKeys.length,
      ArrowRight: (index + 1) % tabKeys.length, Home: 0, End: tabKeys.length - 1 }[event.key]
    if (nextIndex === undefined) return
    event.preventDefault()
    const next = tabKeys[nextIndex]
    setTab(next)
    tabRefs.current[next].focus()
  }

  return <>
    <div className="page-heading"><h1>Statistics</h1><p>League reporting for skaters, goalies, and teams.</p></div>
    <div className="report-tabs" role="tablist" aria-label="Statistics category">
      {tabKeys.map(key => <button type="button" key={key} role="tab" id={id + key} aria-controls={id + 'panel'}
        aria-selected={tab === key} tabIndex={tab === key ? 0 : -1}
        ref={element => { tabRefs.current[key] = element }}
        onKeyDown={event => tabKeysDown(event, key)} onClick={() => setTab(key)}>{definitions[key].name}</button>)}
    </div>
    <div className="section" role="tabpanel" id={id + 'panel'} aria-labelledby={id + tab}>
      <div className="card report-filters">
        {tab !== 'teams' && <label className="report-field">Scope
          <select value={mode} onChange={event => setMode(event.target.value)}>
            <option value="season">Individual season</option><option value="career">Career</option>
          </select>
        </label>}
        {effectiveMode === 'season' && <SeasonSelect season={account.season} choice={choice} />}
      </div>
      {enabled ? <ReportState result={result} subject={definitions[tab].name.toLowerCase() + ' statistics'}>
        {result.data && <>
          {result.data.affiliationWarning && <p role="status">{result.data.affiliationWarning}</p>}
          <StatisticsTable key={[tab, effectiveMode, seasonId].join(':')} rows={result.data.rows} scope={scope}
            account={account} tab={tab} mode={effectiveMode} seasonId={seasonId} />
        </>}
      </ReportState> : <div className="card panel"><p>No seasons are available to browse.</p></div>}
    </div>
  </>
}
