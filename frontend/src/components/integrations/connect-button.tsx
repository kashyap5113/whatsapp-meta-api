'use client'
import { Check, CircleDashed, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { useAction } from '@/hooks/use-action'
import { useCan, useMe } from '@/hooks/use-me'
import { connectAccount } from '@/lib/signup'

/** Opens Meta Embedded Signup, or explains what is missing. Never fakes a connection. */
export function ConnectButton({ label = 'Connect WhatsApp Account' }: { label?: string }) {
  const [setup, setSetup] = useState(false)
  const { meta } = useMe()
  const allowed = useCan()('integrations')
  const { pending, run } = useAction()
  const needs = [['META_APP_ID', 'Meta app ID', meta.appId], ['META_CONFIG_ID', 'Embedded Signup configuration ID', meta.configId], ['META_GRAPH_VERSION', 'Graph API version', meta.graphVersion]] as const
  const connect = () => {
    if (needs.some(([, , value]) => !value)) return setSetup(true)
    void run(() => connectAccount(meta), { refresh: ['accounts', 'templates'], done: (a) => (a ? toast.success(`${a.displayName} connected`) : toast.message('Sign-up was closed before it finished')) })
  }
  if (!allowed) return <p className="text-[13px] text-muted-foreground">Ask an admin to connect an account.</p>
  return (
    <>
      <Button variant="brand" loading={pending} onClick={connect}>{!pending && <Plus />}{label}</Button>
      <Dialog open={setup} onOpenChange={setSetup}>
        <DialogContent>
          <DialogHeader title="Finish setup to connect" description="Meta Embedded Signup needs these values on the server. Add them to backend/.env and restart it." />
          <DialogBody>
            <ul className="divide-y rounded-lg border">
              {needs.map(([key, name, value]) => (
                <li key={key} className="flex items-center gap-3 px-3.5 py-2.5 text-[13px]">
                  {value ? <Check className="size-4 text-success-foreground" aria-label="Set" /> : <CircleDashed className="size-4 text-subtle" aria-label="Missing" />}
                  <span className="min-w-0"><span className="block">{name}</span><code className="text-xs text-muted-foreground">{key}</code></span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-muted-foreground">Set META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN too. Your Meta app must also meet Meta&apos;s Tech Provider requirements.</p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" asChild><a href="https://developers.facebook.com/docs/whatsapp/embedded-signup" target="_blank" rel="noreferrer">Read Meta&apos;s guide</a></Button>
            <Button onClick={() => setSetup(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
