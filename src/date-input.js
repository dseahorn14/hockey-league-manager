const dayMs = 24 * 60 * 60 * 1000

export function parseCalendarDate(value) {
  if (typeof value !== 'string' || value.length !== 10) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [, yearText, monthText, dayText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]) return null
  const timestamp = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(timestamp) ? timestamp : null
}

export function calendarDateError(value, { min, max, label = 'date' } = {}) {
  if (!value) return 'Enter the ' + label + '.'
  if (parseCalendarDate(value) == null) return 'Enter a valid ' + label + ' with a four-digit year.'
  if ((min && value < min) || (max && value > max)) {
    if (min && max) return 'Choose a ' + label + ' from ' + min + ' through ' + max + '.'
    return 'Choose a ' + label + (min ? ' on or after ' + min : ' on or before ' + max) + '.'
  }
  return null
}

export function nextCalendarDate(value) {
  const day = parseCalendarDate(value)
  if (day == null || value === '9999-12-31') return null
  return new Date(day + dayMs).toISOString().slice(0, 10)
}

export function parseClockTime(value) {
  if (typeof value !== 'string' || value.length !== 5) return null
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  return match ? (Number(match[1]) * 60 + Number(match[2])) * 60 * 1000 : null
}
