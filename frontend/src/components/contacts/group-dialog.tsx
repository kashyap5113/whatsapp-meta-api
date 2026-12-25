'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { Field } from '@/components/shared/field'
import { Loaded } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { showErrors, useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { useGroup } from '@/lib/queries'
import type { Group } from '@/types'
import { ContactPicker } from './contact-picker'

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80, 'Use up to 80 characters'),
  description: z.string().max(300, 'Use up to 300 characters'),
  contactIds: z.array(z.string()),
})
type Values = z.infer<typeof schema>

/** Creates a group, or edits the one with this id. */
export function GroupDialog({ open, onOpenChange, id }: { open: boolean; onOpenChange: (o: boolean) => void; id?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">{open && (id ? <EditGroup id={id} onDone={() => onOpenChange(false)} /> : <GroupForm onDone={() => onOpenChange(false)} />)}</DialogContent>
    </Dialog>
  )
}

/** Only asks for a name. The caller adds the members. */
export function NameGroupDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (group: Group) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open && <GroupForm pick={false} onDone={(g) => { onOpenChange(false); onCreated(g) }} />}</DialogContent>
    </Dialog>
  )
}

function EditGroup({ id, onDone }: { id: string; onDone: () => void }) {
  const group = useGroup(id)
  return <Loaded query={group} skeleton={<DialogHeader title="Edit group" description="Loading" />}>{(g) => <GroupForm group={g} onDone={onDone} />}</Loaded>
}

function GroupForm({ group, pick = true, onDone }: { group?: Group; pick?: boolean; onDone: (group: Group) => void }) {
  const { pending, run } = useAction()
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: group?.name ?? '', description: group?.description ?? '', contactIds: group?.contactIds ?? [] } })
  const { register, control, formState: { errors } } = form
  const submit = form.handleSubmit((v) => run(() => (group ? api.patch<Group>(`groups/${group.id}`, v) : api.post<Group>('groups', v)), {
    refresh: ['groups', 'contacts'], success: group ? 'Group saved' : pick ? 'Group created' : undefined, done: onDone, failed: (e) => showErrors(form, e),
  }))
  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
      <DialogHeader title={group ? 'Edit group' : 'New group'} />
      <DialogBody className="grid gap-4">
        <Field label="Group name" error={errors.name?.message}><Input autoFocus autoComplete="off" {...register('name')} /></Field>
        {pick && <>
          <Field label="Description" optional error={errors.description?.message}><Input {...register('description')} /></Field>
          <div className="grid min-w-0 gap-2">
            <p className="text-[13px] font-medium">Members</p>
            <Controller control={control} name="contactIds" render={({ field }) => <ContactPicker selected={field.value} onChange={field.onChange} />} />
          </div>
        </>}
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
        <Button type="submit" loading={pending}>{group ? 'Save changes' : 'Create group'}</Button>
      </DialogFooter>
    </form>
  )
}
