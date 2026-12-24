import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import type { z } from 'zod'

/**
 * Marks failing fields as touched so their errors clear while typing, not on blur.
 * Clearing on blur shifts the layout between mouse down and mouse up, which drops
 * the click on "Continue".
 */
export function touchInvalid<T extends FieldValues>(form: UseFormReturn<T>, schema: z.ZodType) {
  const result = schema.safeParse(form.getValues())
  if (result.success) return
  for (const issue of result.error.issues) {
    const path = issue.path.join('.') as Path<T>
    form.setValue(path, form.getValues(path), { shouldTouch: true })
  }
}
