import { zone } from './league'

const date = new Intl.DateTimeFormat('en-US', {
  timeZone: zone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
})
const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
})

export const formatGameDate = value => date.format(new Date(value))

export function GameWhenWhere({ startTime, rink, pending = false }) {
  return <div className="game-when-where">
    {pending ? <><span>Date TBD</span><span>Time TBD</span></> : <time dateTime={startTime}>
      <span>{formatGameDate(startTime)}</span>
      <span className="game-clock">{clock.format(new Date(startTime))}</span>
    </time>}
    <span>{pending ? 'Rink TBD' : rink ?? 'Rink unavailable'}</span>
  </div>
}
