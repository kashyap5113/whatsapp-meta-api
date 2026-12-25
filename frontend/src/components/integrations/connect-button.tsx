'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Field } from '@/components/shared/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { showErrors, useAction } from '@/hooks/use-action'
import { useCan, useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { connectAccount } from '@/lib/signup'
import type { WhatsAppAccount } from '@/types'

const digits = (message: string) => z.string().trim().regex(/^\d+$/, message)
const schema = z.object({
  wabaId: digits('Enter the account ID, digits only'),
  phoneNumberId: digits('Enter the Phone Number ID, digits only'),
  token: z.string().trim().min(1, 'Enter the access token'),
  pin: z.string().trim().regex(/^(\d{6})?$/, 'Enter 6 digits'),
})
const EMPTY = { wabaId: '', phoneNumberId: '', token: '', pin: '' }
const REFRESH = ['accounts', 'templates', 'api-logs']

/** Connects your own number with a Meta access token, or through Meta sign-in when that is set up. Never fakes a connection. */
export function ConnectButton({ label = 'Connect WhatsApp Account' }: { label?: string }) {
  const [open, setOpen] = useState(false)
  const { meta } = useMe()
  const allowed = useCan()('integrations')
  const { pending, run } = useAction()
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: EMPTY })
  const { errors } = form.formState
  const change = (next: boolean) => { setOpen(next); if (!next) form.reset(EMPTY) }
  const done = (a: WhatsAppAccount | null) => {
    if (!a) return void toast.message('Sign-up was closed before it finished')
    toast.success(`${a.displayName} connected`)
    change(false)
  }
  const save = form.handleSubmit((values) => run(() => api.post<WhatsAppAccount>('accounts/token', values), { refresh: REFRESH, done, failed: (e) => showErrors(form, e) }))
  if (!allowed) return <p className="text-[13px] text-muted-foreground">Ask an admin to connect an account.</p>
  return (
    <>
      <Button variant="brand" onClick={() => setOpen(true)}><Plus />{label}</Button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent>
          {meta.graphVersion ? (
            <form onSubmit={save} noValidate className="contents">
              <DialogHeader title="Connect WhatsApp Account" description="Copy these from your Meta app. The token is encrypted and never shown again." />
              <DialogBody>
                <div className="grid gap-4">
                  <Field label="WhatsApp Business account ID" error={errors.wabaId?.message}><Input autoFocus inputMode="numeric" autoComplete="off" {...form.register('wabaId')} /></Field>
                  <Field label="Phone Number ID" hint="The ID under the number, not the number itself" error={errors.phoneNumberId?.message}><Input inputMode="numeric" autoComplete="off" {...form.register('phoneNumberId')} /></Field>
                  <Field label="Access token" error={errors.token?.message}><Input type="password" autoComplete="new-password" {...form.register('token')} /></Field>
                  <Field label="Two-step PIN" optional hint="Only if this number already has one" error={errors.pin?.message}><Input inputMode="numeric" autoComplete="off" maxLength={6} {...form.register('pin')} /></Field>
                </div>
              </DialogBody>
              <DialogFooter>
                {meta.appId && meta.configId
                  ? <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => connectAccount(meta), { refresh: REFRESH, done })}>Sign in with Meta instead</Button>
                  : <Button type="button" variant="outline" onClick={() => change(false)}>Cancel</Button>}
                <Button type="submit" loading={pending}>Connect</Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              <DialogHeader title="Set the Graph API version first" description="Set META_GRAPH_VERSION in backend/.env, for example v27.0, then restart the backend." />
              <DialogFooter><Button onClick={() => change(false)}>Done</Button></DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
