import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

export const uid = (prefix = 'id') => `${prefix}_${crypto.randomUUID().slice(0, 8)}`

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')

export const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0)

/** Returns an E.164 number, or null when the input cannot be one. */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, '').replace(/^00/, '+')
  const e164 = digits.startsWith('+') ? digits : `+${digits}`
  return /^\+[1-9]\d{7,14}$/.test(e164) ? e164 : null
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
