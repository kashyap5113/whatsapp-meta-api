export const TIMEZONES = [
  'UTC', 'Europe/London', 'Europe/Berlin', 'Africa/Lagos', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Karachi',
  'Asia/Kolkata', 'Asia/Dhaka', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'America/Sao_Paulo',
  'America/New_York', 'America/Chicago', 'America/Los_Angeles',
]

/** Some browsers still report the old name for India's timezone. */
export const localTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone.replace('Asia/Calcutta', 'Asia/Kolkata')

export const timezoneOptions = () => {
  const local = localTimezone()
  return TIMEZONES.includes(local) ? TIMEZONES : [local, ...TIMEZONES]
}

function wallClock(utc: Date, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(utc).map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** ISO instant -> { date: 'yyyy-MM-dd', time: 'HH:mm' } as seen in `tz`. */
export const toZoned = (iso: string, tz: string) => wallClock(new Date(iso), tz)

/** Wall-clock date and time in `tz` -> ISO instant. */
export function fromZoned(date: string, time: string, tz: string): string {
  const target = Date.parse(`${date}T${time}:00Z`)
  let guess = target
  // Two passes settle offsets that change across a daylight-saving boundary.
  for (let i = 0; i < 2; i++) {
    const seen = wallClock(new Date(guess), tz)
    guess += target - Date.parse(`${seen.date}T${seen.time}:00Z`)
  }
  return new Date(guess).toISOString()
}

export const zonedLabel = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso))
