import { format, formatDistanceToNowStrict, isToday, isYesterday } from 'date-fns'

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const whole = new Intl.NumberFormat('en')

export const num = (n: number) => whole.format(n)
export const short = (n: number) => (n < 10_000 ? whole.format(n) : compact.format(n))
export const percent = (n: number, digits = 1) => `${n.toFixed(digits)}%`
export const money = (n: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).format(n)

export const date = (iso: string) => format(new Date(iso), 'd MMM yyyy')
export const dateTime = (iso: string) => format(new Date(iso), 'd MMM yyyy, HH:mm')
export const time = (iso: string) => format(new Date(iso), 'HH:mm')
export const ago = (iso: string) => {
  const ms = Date.now() - new Date(iso).getTime()
  return Math.abs(ms) < 60_000 ? 'Just now' : formatDistanceToNowStrict(new Date(iso), { addSuffix: true })
}

/** WhatsApp-style list stamp: time today, "Yesterday", then date. */
export const chatStamp = (iso: string) => {
  const d = new Date(iso)
  return isToday(d) ? format(d, 'HH:mm') : isYesterday(d) ? 'Yesterday' : format(d, 'd MMM')
}
export const dayLabel = (iso: string) => {
  const d = new Date(iso)
  return isToday(d) ? 'Today' : isYesterday(d) ? 'Yesterday' : format(d, 'd MMMM yyyy')
}

export const fileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
