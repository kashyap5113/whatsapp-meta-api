import type { Audience } from '@/types'

export function audienceLabel(a: Audience) {
  if (a.type === 'all') return 'All opted-in contacts'
  if (a.type === 'tags') return `Tagged ${a.tags.join(' or ')}`
  if (a.type === 'contacts') return 'Imported file'
  const parts = [a.activeWithin && `messaged in the last ${a.activeWithin} days`, a.addedWithin && `added in the last ${a.addedWithin} days`].filter(Boolean)
  return parts.length ? `Contacts ${parts.join(' and ')}` : 'All opted-in contacts'
}
