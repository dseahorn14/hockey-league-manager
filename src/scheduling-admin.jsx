import { useCallback, useState } from 'react'
import { adminMutation, loadAdminSchedule, loadGamesInWindow } from './admin-data'
import { isEditableSeason, mountainTimestamp, postseasonPairings, schedulingDateError, schedulingError, schedulingTimeError } from './admin-rules'
import { AdminSeasonPanel, InputField, SelectField, useAdminReport } from './admin-ui'
import { GameEditor } from './game-management'
import { GameWhenWhere } from './game-when-where'
import { gameTime } from './league'
import { nextCalendarDate } from './date-input'
import { ConfirmAction, usePlayerActions } from './player-actions'
import { ReportState, useReport } from './report-ui'

function SchedulingForm({ account, season, data }) {
  const [draft, setDraft] = useState({ date: '', time: '', home: '', away: '', rink: '', type: 'Regular' })
  const [preview, setPreview] = useState(null)
  const [validation, setValidation] = useState(null)
  const { pending, revision, run, now } = usePlayerActions()
  const currentTime = now ?? Date.now()
  const dateIssue = schedulingDateError(draft.date, season, currentTime)
  const timeIssue = schedulingTimeError(draft.time, dateIssue ? null : draft.date, currentTime)
  const nextDay = dateIssue ? null : nextCalendarDate(draft.date)
  const midnight = nextDay ? mountainTimestamp(draft.date, '00:00') : null
  const windowEnd = nextDay ? mountainTimestamp(nextDay, '00:00') : null
  const validWindow = Boolean(midnight && windowEnd)
  const load = useCallback(() => loadGamesInWindow(midnight, windowEnd), [midnight, windowEnd])
  const windowReport = useReport(load, validWindow, revision)
  const teams = data.teams.filter(row => row.active)
  const allGames = [...new Map([...data.games, ...(windowReport.data ?? [])].map(game => [game.game_id, game])).values()]
  const pairs = postseasonPairings(data.games, data.standings.filter(row => teams.some(team => team.team_season_id === row.team_season_id)), teams)
  const teamName = id => teams.find(row => String(row.team_season_id) === id)?.team?.team_name ?? 'Team unavailable'
  function validate(values) {
    const error = schedulingError(values, season, teams, allGames)
    if (error) return error
    if (!windowReport.data) return 'Wait for the booking check before scheduling this game.'
    if (values.type === 'Postseason' && !pairs.some(pair => {
      const ids = pair.map(row => String(row.team_season_id))
      return ids.includes(values.home) && ids.includes(values.away)
    })) return 'Choose a matchup from the final regular-season pairings.'
    return null
  }
  function set(key, value) { setDraft(current => ({ ...current, [key]: value })); setValidation(null) }
  function review(event) {
    event.preventDefault()
    const error = validate(draft)
    if (error) { setValidation(error); return }
    const stamp = mountainTimestamp(draft.date, draft.time)
    if (stamp) setPreview({ ...draft, stamp })
  }
  async function save() {
    const ok = await run(() => {
      const error = validate(preview)
      if (error) throw new Error(error)
      return adminMutation(account, 'schedule_game', {
        p_season_id: season.season_id, p_rink_id: Number(preview.rink),
        p_home_team_season_id: Number(preview.home), p_away_team_season_id: Number(preview.away),
        p_start_time: preview.stamp, p_game_type: preview.type,
      })
    }, 'Game scheduled.')
    if (ok) setPreview(null)
  }
  return <form className="card panel" onSubmit={review}>
    <h2>Schedule a game</h2>
    <p>Enter Saturday games between 10:30 AM and 11:00 PM Mountain Time. Each slot lasts one hour.</p>
    <fieldset className="admin-fields" disabled={pending || preview != null}>
      <InputField label="Game date" type="date" required min={season.start_date} max={season.end_date}
        value={draft.date} error={dateIssue} onChange={event => set('date', event.target.value)} />
      <InputField label="Mountain Time start" type="time" required min="10:30" max="23:00"
        value={draft.time} error={timeIssue} onChange={event => set('time', event.target.value)} />
      {['home', 'away'].map(side => <SelectField key={side} label={side === 'home' ? 'Home team' : 'Away team'} required
        value={draft[side]} onChange={event => set(side, event.target.value)}>
        <option value="">Choose an active team</option>{teams.map(row => <option key={row.team_season_id} value={row.team_season_id}>
          {row.team?.team_name ?? row.team_season_id}</option>)}
      </SelectField>)}
      <SelectField label="Rink" required value={draft.rink} onChange={event => set('rink', event.target.value)}>
        <option value="">Choose a rink</option>{data.rinks.map(row => <option key={row.rink_id} value={row.rink_id}>{row.name}</option>)}
      </SelectField>
      <SelectField label="Game type" value={draft.type} onChange={event => set('type', event.target.value)}>
        <option>Regular</option><option>Postseason</option>
      </SelectField>
    </fieldset>
    {validWindow && <section className="section"><h3>Games on the selected date</h3>
      <ReportState result={windowReport} subject="rink and team bookings">
        {windowReport.data?.length ? <ul className="records">{windowReport.data.map(game => <li key={game.game_id}>
          <strong>{game.home_team_name} vs. {game.away_team_name}</strong><span>{gameTime(game.start_time)} · {game.rink_name} · {game.status}</span>
        </li>)}</ul> : <p>No games are visible on that date.</p>}
      </ReportState>
    </section>}
    <details className="report-legend"><summary>Final standings and postseason pairings</summary>
      {!pairs.length ? <p>Pairings become available once exactly 10 active teams have completed 45 regular-season games, with each team playing every other team once, and official standings contain ranks 1 through 10. Canceled games do not count.</p>
        : <ul className="records">{pairs.map(([home, away]) => {
          const scheduled = data.games.some(game => game.game_type === 'Postseason' && game.status !== 'Canceled' &&
            [game.home_team_season_id, game.away_team_season_id].some(id => id === home.team_season_id || id === away.team_season_id))
          return <li key={home.team_season_id}><span>{home.standing_rank}. {home.team_name} vs. {away.standing_rank}. {away.team_name}</span>
            {scheduled ? <span>Already has a postseason game</span> : <button type="button" className="secondary" disabled={pending || preview != null}
              onClick={() => setDraft({ ...draft, home: String(home.team_season_id), away: String(away.team_season_id), type: 'Postseason' })}>Use pairing</button>}
          </li>
        })}</ul>}
    </details>
    {validation && <p className="error" role="alert">{validation}</p>}
    <div className="actions"><button type="submit" className="primary" disabled={pending || preview != null || Boolean(dateIssue || timeIssue) || !windowReport.data}>Review game</button></div>
    {preview && <ConfirmAction title="Schedule this game?" label="Schedule game" pending={pending}
      onConfirm={save} onClose={() => setPreview(null)}>
      <p>{teamName(preview.home)} vs. {teamName(preview.away)} · {preview.type}</p>
      <GameWhenWhere startTime={preview.stamp} rink={data.rinks.find(row => String(row.rink_id) === preview.rink)?.name} />
    </ConfirmAction>}
  </form>
}

function SeasonScheduleAdmin({ account, season, initialGame }) {
  const result = useAdminReport(loadAdminSchedule, season.season_id)
  const [selected, setSelected] = useState(String(initialGame?.game_id ?? ''))
  const data = result.data ?? result.previousData
  const available = data?.games ?? []
  const game = available.find(row => String(row.game_id) === selected)
  return <>
    <ReportState result={result} subject="game schedule" />
    {data && <>
      {isEditableSeason(season) ? <SchedulingForm account={account} season={season} data={data} />
        : <p>New games require a current or future season.</p>}
      <div className="commissioner-season"><SelectField label="Manage an existing game" value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">Choose a game</option>{available.map(row => <option key={row.game_id} value={row.game_id}>
          {gameTime(row.start_time)} · {row.home_team_name} vs. {row.away_team_name} · {row.status}
        </option>)}
      </SelectField></div>
      {game && <GameEditor key={game.game_id} account={account} game={game} cancel />}
    </>}
  </>
}

export function SchedulingAdmin({ account, initialGame }) {
  return <AdminSeasonPanel account={account} initialSeasonId={initialGame?.season_id}>{season => <SeasonScheduleAdmin key={season.season_id} account={account} season={season} initialGame={initialGame} />}</AdminSeasonPanel>
}
