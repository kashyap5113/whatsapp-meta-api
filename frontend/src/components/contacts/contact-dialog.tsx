'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, X } from 'lucide-react'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import { z } from 'zod'
import { Field } from '@/components/shared/field'
import { SimpleSelect } from '@/components/shared/filters'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { showErrors, useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { normalizePhone } from '@/lib/utils'
import type { Contact } from '@/types'

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name'),
  phone: z.string().refine((v) => normalizePhone(v), 'Enter a number with country code, like +44 7700 900123'),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  tags: z.string(),
  optIn: z.enum(['opted_in', 'no_record', 'opted_out']),
  fields: z.array(z.object({ key: z.string().trim().min(1, 'Name the field'), value: z.string() })),
})
type Values = z.infer<typeof schema>

export const parseTags = (value: string) => [...new Set(value.split(/[,;]/).map((t) => t.trim()).filter(Boolean))]

export function ContactDialog({ open, onOpenChange, contact }: { open: boolean; onOpenChange: (o: boolean) => void; contact?: Contact | null }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open && <ContactForm key={contact?.id ?? 'new'} contact={contact} onDone={() => onOpenChange(false)} />}</DialogContent>
    </Dialog>
  )
}

function ContactForm({ contact, onDone }: { contact?: Contact | null; onDone: () => void }) {
  const { pending, run } = useAction()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: contact?.name ?? '', phone: contact?.phone ?? '', email: contact?.email ?? '', tags: contact?.tags.join(', ') ?? '',
      optIn: contact?.optIn ?? 'no_record', fields: Object.entries(contact?.customFields ?? {}).map(([key, value]) => ({ key, value })),
    },
  })
  const { register, control, formState: { errors } } = form
  const fields = useFieldArray({ control, name: 'fields' })

  const submit = form.handleSubmit(({ fields: custom, ...v }) => {
    const data = { ...v, tags: parseTags(v.tags), customFields: Object.fromEntries(custom.map((f) => [f.key, f.value])) }
    return run(() => (contact ? api.patch(`contacts/${contact.id}`, data) : api.post('contacts', data)), {
      refresh: ['contacts', 'conversations'], success: contact ? 'Contact updated' : 'Contact added', done: onDone, failed: (e) => showErrors(form, e),
    })
  })

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
      <DialogHeader title={contact ? 'Edit contact' : 'Add contact'} />
      <DialogBody className="grid gap-4">
        <Field label="Name" error={errors.name?.message}><Input autoFocus autoComplete="off" {...register('name')} /></Field>
        <Field label="Phone number" error={errors.phone?.message}><Input type="tel" placeholder="+44 7700 900123" {...register('phone')} /></Field>
        <Field label="Email" optional error={errors.email?.message}><Input type="email" {...register('email')} /></Field>
        <Field label="Tags" optional hint="Separate with commas"><Input {...register('tags')} /></Field>
        <Controller control={control} name="optIn" render={({ field }) => (
          <Field label="Marketing consent" hint={field.value === 'opted_in' ? 'Only choose this if the contact agreed to marketing.' : undefined}>
            <SimpleSelect value={field.value} onChange={field.onChange} options={[{ value: 'opted_in', label: 'Opted in' }, { value: 'no_record', label: 'No consent recorded' }, { value: 'opted_out', label: 'Opted out' }]} />
          </Field>
        )} />
        <div className="grid gap-2">
          <p className="text-[13px] font-medium">Custom fields</p>
          {fields.fields.map((f, i) => (
            <div key={f.id}>
              <div className="flex gap-2">
                <Input aria-label="Field name" placeholder="Field" aria-invalid={!!errors.fields?.[i]?.key || undefined} {...register(`fields.${i}.key`)} />
                <Input aria-label="Field value" placeholder="Value" {...register(`fields.${i}.value`)} />
                <Button variant="ghost" size="icon" aria-label="Remove field" onClick={() => fields.remove(i)}><X /></Button>
              </div>
              {errors.fields?.[i]?.key && <p role="alert" className="mt-1 text-xs text-danger-foreground">{errors.fields[i].key.message}</p>}
            </div>
          ))}
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => fields.append({ key: '', value: '' })}><Plus />Add field</Button>
        </div>
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
        <Button type="submit" loading={pending}>{contact ? 'Save changes' : 'Add contact'}</Button>
      </DialogFooter>
    </form>
  )
}
