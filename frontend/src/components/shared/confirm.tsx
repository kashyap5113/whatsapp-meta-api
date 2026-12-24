import { AlertDialog as A } from 'radix-ui'
import { create } from 'zustand'
import { Button } from '@/components/ui/button'

interface Request {
  title: string
  description?: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
}
const useConfirm = create<{ request: Request | null; open: boolean; resolve: (ok: boolean) => void }>(() => ({ request: null, open: false, resolve: () => {} }))

/** `if (await confirm({...}))` from any event handler. */
export const confirm = (request: Request) =>
  new Promise<boolean>((resolve) => useConfirm.setState({ request, open: true, resolve }))

export function ConfirmDialog() {
  const { request, open, resolve } = useConfirm()
  const done = (ok: boolean) => { resolve(ok); useConfirm.setState({ open: false }) }
  return (
    <A.Root open={open} onOpenChange={(o) => !o && done(false)}>
      <A.Portal>
        <A.Overlay className="fixed inset-0 z-60 bg-[#0d1016]/45 animate-in fade-in-0" />
        <A.Content className="fixed top-1/2 left-1/2 z-60 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-popover p-5 shadow-2xl animate-in fade-in-0 zoom-in-98">
          <A.Title className="text-base font-medium">{request?.title}</A.Title>
          <A.Description className={request?.description ? 'mt-1.5 text-[13px] text-pretty text-muted-foreground' : 'sr-only'}>{request?.description ?? request?.title}</A.Description>
          <div className="mt-5 flex justify-end gap-2">
            <A.Cancel asChild><Button variant="outline">{request?.cancelLabel ?? 'Cancel'}</Button></A.Cancel>
            <Button variant={request?.destructive ? 'destructive' : 'default'} onClick={() => done(true)}>{request?.confirmLabel}</Button>
          </div>
        </A.Content>
      </A.Portal>
    </A.Root>
  )
}
