import { useCallback, useState } from 'react'
import { playerName } from './dashboard'
import { GameWhenWhere } from './game-when-where'
import { adminMutation, gameMutation, loadPersistedParticipation, loadStatEntry } from './admin-data'
import { canManageGame, isCommissioner, nonnegativeInteger, scoreError, scoreReconciliation } from './admin-rules'
import { AdminAction, InputField, SelectField } from './admin-ui'
import { ConfirmAction, StatusBadge, usePlayerActions } from './player-actions'
import { ReportState, TeamLabel, useReport } from './report-ui'
import { isUpcoming } from './player-rules'

function ScoreForm({ game, account }) {
  const [scores, setScores] = useState({ home: game.home_score ?? '', away: game.away_score ?? '' })
  const [confirm, setConfirm] = useState(false)
  const [validation, setValidation] = useState(null)
  const { pending, run, now } = usePlayerActions()
  const blocked = scoreError(game, 0, game.game_type === 'Postseason' ? 1 : 0, now ?? Date.now())
  if (blocked) return <p>{blocked}</p>
  function preview(event) {
    event.preventDefault()
    const error = scoreError(game, scores.home, scores.away)
    setValidation(error)
    if (!error) setConfirm(true)
  }
  async function save() {
    const saved = await run(() => {
      const error = scoreError(game, scores.home, scores.away)
      if (error) throw new Error(error)
      return gameMutation(account, game, null, 'record_game_score', {
        p_game_id: game.game_id, p_home_score: Number(scores.home), p_away_score: Number(scores.away),
      })
    }, 'Final score saved.')
    if (saved) setConfirm(false)
  }
  return <form className="section" onSubmit={preview}>
    <h3>{game.status === 'Completed' ? 'Correct final score' : 'Record final score'}</h3>
    <div className="admin-fields">
      {['home', 'away'].map(side => <InputField key={side} label={side === 'home' ? 'Home score' : 'Away score'}
        type="number" min="0" step="1" required value={scores[side]} disabled={confirm || pending}
        onChange={event => setScores({ ...scores, [side]: event.target.value })} />)}
    </div>
    {validation && <p className="error" role="alert">{validation}</p>}
    <div className="actions"><button type="submit" className="primary" disabled={pending || confirm}>Review final score</button></div>
    {confirm && <ConfirmAction title="Save final score?" label="Save score" onConfirm={save} onClose={() => setConfirm(false)} pending={pending}>
      <p>{game.home_team_name ?? 'Home'} {scores.home}–{scores.away} {game.away_team_name ?? 'Away'}</p>
    </ConfirmAction>}
  </form>
}

const offense = [['goals', 'Goals'], ['assists', 'Assists'], ['penalty_minutes', 'Penalty minutes']]
const defense = [['saves', 'Saves'], ['shots_against', 'Shots against']]
const allFields = [...offense, ...defense]

function PlayerStatisticsRow({ person, game, account, teamId, onSaved, refreshing }) {
  const [values, setValues] = useState(() => Object.fromEntries(allFields.map(([key]) => [key, person.saved?.[key] ?? 0])))
  const [validation, setValidation] = useState(null)
  const [saved, setSaved] = useState(Boolean(person.saved))
  const { pending, run } = usePlayerActions()
  const goalie = person.position === 'Goalie'
  const fields = goalie ? allFields : offense
  const points = Number(values.goals) + Number(values.assists)
  const shots = Number(values.shots_against)
  const saves = Number(values.saves)
  const validPosition = ['Skater', 'Goalie'].includes(person.position)
  async function submit(event) {
    event.preventDefault()
    const valid = fields.every(([key]) => nonnegativeInteger(values[key])) && (!goalie || saves <= shots)
    setValidation(valid ? null : 'Enter nonnegative whole numbers. Saves cannot exceed shots against.')
    if (!valid || refreshing) return
    const row = Object.fromEntries(allFields.map(([key]) => [key, Number(values[key])]))
    if (!goalie) { row.saves = 0; row.shots_against = 0 }
    const complete = await run(() => {
      if (game.status !== 'Completed' || !validPosition) throw new Error('A completed game and eligible player are required.')
      return gameMutation(account, game, teamId, 'record_player_statistics', {
        p_game_id: game.game_id, p_team_season_id: teamId, p_player_id: person.id,
        p_goals: row.goals, p_assists: row.assists, p_penalty_minutes: row.penalty_minutes,
        p_saves: row.saves, p_shots_against: row.shots_against,
      })
    }, 'Statistics saved for ' + (playerName(person.player) || 'this player') + '.', false)
    if (complete) {
      setSaved(true)
      await onSaved()
    }
  }
  return <details className="card panel report-legend admin-player-stat">
    <summary>{playerName(person.player) || 'Player ' + person.id} <span className="pill">{person.substitute ? 'Substitute' : 'Rostered player'}</span>
      {' '}<span className="pill">{saved ? 'Recorded appearance' : 'No appearance recorded'}</span></summary>
    <form className="section" onSubmit={submit}>
      <div className="admin-fields">
        {fields.map(([key, label]) => <InputField key={key} label={label} type="number" min="0" step="1" required
          value={values[key]} onChange={event => setValues({ ...values, [key]: event.target.value })} />)}
      </div>
      <p>Points {points}{goalie && <> · Goals against {Math.max(0, shots - saves)} · Save percentage {shots ? (100 * saves / shots).toFixed(1) + '%' : '—'}</>}</p>
      {validation && <p role="alert" className="error">{validation}</p>}
      <div className="actions"><button type="submit" className="secondary" disabled={pending || refreshing || !validPosition}>
        {saved ? 'Save statistics' : 'Record appearance and statistics'}</button></div>
    </form>
  </details>
}

function StatisticsEditor({ account, game, teamId }) {
  const load = useCallback(() => loadStatEntry(account, game, teamId), [account, game, teamId])
  const result = useReport(load)
  const [persisted, setPersisted] = useState({})
  const [refreshing, setRefreshing] = useState(false)
  async function refreshParticipation() {
    setRefreshing(true)
    try {
      const rows = await loadPersistedParticipation(game.game_id)
      setPersisted({ rows })
    } catch {
      setPersisted(previous => ({ ...previous, stale: true }))
    } finally {
      setRefreshing(false)
    }
  }

  if (!result.data) return <ReportState result={result} subject="eligible players and recorded statistics" />
  const { people, recorded } = result.data
  const results = persisted.rows ?? recorded
  return <div className="section">
    <div className="card panel"><h4>Score reconciliation</h4>
      {['home', 'away'].map(side => {
        const id = game[side + '_team_season_id']
        const { official, goals, matches } = scoreReconciliation(game, results, id)
        const visible = id === teamId || isCommissioner(account) || results.some(row => row.team_season_id === id)
        return <p key={side}><strong>{game[side + '_team_name'] ?? side}</strong> · Official {official ?? '—'} · Recorded {visible ? goals : 'Unavailable'} ·{' '}
          <StatusBadge value={visible ? (matches ? 'Match' : 'Mismatch') : 'Unavailable'} /></p>
      })}
      <p className="report-footnote">Reconciliation uses participation rows visible to your account.</p>
      {refreshing && <p role="status">Refreshing recorded statistics…</p>}
      {persisted.stale && <div>
        <p role="alert" className="error">Statistics were saved, but reconciliation could not refresh. The totals shown may be stale.</p>
        <button type="button" className="secondary" disabled={refreshing} onClick={refreshParticipation}>Retry reconciliation</button>
      </div>}
    </div>
    <p className="report-footnote">Save only players who actually participated. Each player is saved separately; a failed save leaves that player’s inputs in place.</p>
    {['Skater', 'Goalie'].map(position => {
      const rows = people.filter(person => person.position === position)
        .sort((a, b) => (playerName(a.player) ?? '').localeCompare(playerName(b.player) ?? ''))
      return <section key={position} className="section"><h4>{position === 'Goalie' ? 'Goalies' : 'Skaters'}</h4>
        {rows.length ? rows.map(person => <PlayerStatisticsRow key={person.id} person={person} game={game} account={account}
          teamId={teamId} onSaved={refreshParticipation} refreshing={refreshing} />)
          : <p>No eligible {position.toLowerCase()}s are visible.</p>}
      </section>
    })}
    {people.some(row => !['Skater', 'Goalie'].includes(row.position)) &&
      <p>Some players have unavailable positions and are excluded from entry.</p>}
  </div>
}

export function GameEditor({ account, game, cancel = false }) {
  const { now } = usePlayerActions()
  const [selected, setSelected] = useState('')
  const allowed = ['home', 'away'].filter(side => canManageGame(account, game, game[side + '_team_season_id']))
  const side = allowed.includes(selected) ? selected : allowed[0]
  if (!side) return null
  const id = game[side + '_team_season_id']
  return <section className="card panel admin-game-editor">
    <h2><TeamLabel name={game.home_team_name} color={game.home_team_color} /> vs. <TeamLabel name={game.away_team_name} color={game.away_team_color} /></h2>
    <GameWhenWhere startTime={game.start_time} rink={game.rink_name} />
    <p>{game.game_type} · <StatusBadge value={game.status} />{game.home_score != null && game.away_score != null && ' · ' + game.home_score + '–' + game.away_score}</p>
    {cancel && isCommissioner(account) && isUpcoming(game, now ?? Date.now()) && <AdminAction label="Cancel game" title="Cancel this game?"
      description={<p>Canceling this game affects its associated substitute requests.</p>} success="Game canceled." action={() => {
        if (!isUpcoming(game)) throw new Error('Only upcoming scheduled games can be canceled.')
        return adminMutation(account, 'cancel_game', { p_game_id: game.game_id })
      }} />}
    <ScoreForm key={[game.game_id, game.status, game.home_score, game.away_score].join(':')} account={account} game={game} />
    {game.status === 'Completed' && <section className="section"><h3>Player statistics</h3>
      {allowed.length > 1 && <SelectField label="Statistics team" value={side} onChange={event => setSelected(event.target.value)}>
        {allowed.map(option => <option key={option} value={option}>{game[option + '_team_name'] ?? option}</option>)}
      </SelectField>}
      <StatisticsEditor key={id} account={account} game={game} teamId={id} />
    </section>}
  </section>
}
