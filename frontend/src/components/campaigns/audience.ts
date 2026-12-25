import type { Audience, Group } from '@/types'

export function audienceLabel(a: Audience, groups: Group[] = []) {
  if (a.type === 'all') return 'All opted-in contacts'
  if (a.type === 'tags') return `Tagged ${a.tags.join(' or ')}`
  if (a.type === 'contacts') return a.picked ? 'Chosen contacts' : 'Imported file'
  if (a.type === 'groups') return `Group: ${a.groups.map((id) => groups.find((g) => g.id === id)?.name ?? 'deleted group').join(', ')}`
  const parts = [a.activeWithin && `messaged in the last ${a.activeWithin} days`, a.addedWithin && `added in the last ${a.addedWithin} days`].filter(Boolean)
  return parts.length ? `Contacts ${parts.join(' and ')}` : 'All opted-in contacts'
}
