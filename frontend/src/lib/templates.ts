import type { Template, TemplateCategory } from '@/types'

export const CATEGORY_LABEL: Record<TemplateCategory, string> = { marketing: 'Marketing', utility: 'Utility', authentication: 'Authentication' }
export const LANGUAGES = [
  { value: 'en_GB', label: 'English (UK)' }, { value: 'en_US', label: 'English (US)' }, { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' }, { value: 'de', label: 'German' }, { value: 'pt_BR', label: 'Portuguese (Brazil)' },
  { value: 'hi', label: 'Hindi' }, { value: 'ar', label: 'Arabic' }, { value: 'id', label: 'Indonesian' },
]
export const languageLabel = (code: string) => LANGUAGES.find((l) => l.value === code)?.label ?? code

/** Highest {{n}} placeholder in the text. */
export const variableCount = (body: string) =>
  Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))

export const fillVariables = (body: string, values: string[]) =>
  body.replace(/\{\{(\d+)\}\}/g, (match, n) => values[Number(n) - 1] || match)

export const templateText = (t: Template) => fillVariables(t.body, t.examples)
