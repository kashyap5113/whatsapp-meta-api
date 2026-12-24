'use client'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Field } from '@/components/shared/field'
import { SimpleSelect } from '@/components/shared/filters'
import { Notice } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/controls'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { useAction } from '@/hooks/use-action'
import { api, firstMessage } from '@/lib/api'
import { downloadCsv } from '@/lib/csv'
import { num } from '@/lib/format'
import { cn } from '@/lib/utils'

type Columns = Record<'phone' | 'name' | 'email' | 'tags' | 'optIn', number>
interface Preview { head: string[]; columns: Columns; new: number; duplicates: number; invalid: number; matched: number; ids?: string[] }
const people = (n: number) => `${num(n)} contact${n === 1 ? '' : 's'}`
const FIELDS: Array<[keyof Columns, string]> = [['phone', 'Phone number'], ['name', 'Name'], ['email', 'Email'], ['tags', 'Tags'], ['optIn', 'Marketing consent']]

/** `onImported` receives the ids of new contacts and of rows that matched an existing contact. */
export function ImportDialog({ open, onOpenChange, onImported }: { open: boolean; onOpenChange: (o: boolean) => void; onImported?: (ids: string[]) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">{open && <ImportFlow onDone={() => onOpenChange(false)} onImported={onImported} />}</DialogContent>
    </Dialog>
  )
}

function ImportFlow({ onDone, onImported }: { onDone: () => void; onImported?: (ids: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [data, setData] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const [allOptedIn, setAllOptedIn] = useState(false)
  const { pending, run } = useAction()

  const send = (f: File, extra: Record<string, string>) => {
    const body = new FormData()
    body.set('file', f)
    for (const [k, v] of Object.entries(extra)) body.set(k, v)
    return api.post<Preview>('contacts/import', body)
  }
  // The server reads the file, so what you see here is exactly what will be saved.
  const preview = (f: File, columns?: Columns) => {
    setError('')
    return run(() => send(f, columns ? { columns: JSON.stringify(columns) } : {}), { done: (d) => { setFile(f); setData(d) }, failed: (e) => { setError(firstMessage(e.fields) ?? e.message); return true } })
  }
  const usable = data ? data.new + (onImported ? data.matched : 0) : 0
  const finish = () => run(() => send(file!, { columns: JSON.stringify(data!.columns), commit: '1', ...(allOptedIn && { allOptedIn: '1' }) }), {
    refresh: ['contacts'], success: `${people(data!.new)} imported`, done: (d) => { onImported?.(d.ids ?? []); onDone() },
  })

  return (
    <>
      <DialogHeader title="Import contacts" description={file?.name} />
      <DialogBody className="grid gap-4">
        {!file || !data ? (
          <>
            <button
              type="button" disabled={pending} onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void preview(f) }}
              className={cn('flex flex-col items-center rounded-lg border border-dashed border-input px-6 py-10 transition-colors hover:bg-muted/60', over && 'border-brand bg-success')}
            >
              <Upload className="mb-3 size-5 text-subtle" />
              <span className="font-medium">{pending ? 'Reading file' : 'Choose a file or drop it here'}</span>
              <span className="mt-0.5 text-[13px] text-muted-foreground">CSV or Excel (.xlsx)</span>
            </button>
            <input ref={input} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void preview(f); e.target.value = '' }} />
            {error && <Notice tone="danger">{error}</Notice>}
            <Button variant="link" className="justify-self-start text-[13px]" onClick={() => downloadCsv('contacts-example.csv', ['Name', 'Phone', 'Email', 'Tags', 'Opt-in'], [['Sam Reid', '447700900999', 'sam@example.com', 'Retail; VIP', 'yes']])}><FileSpreadsheet />Download example file</Button>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {FIELDS.map(([key, label]) => (
                <Field key={key} label={label} optional={key !== 'phone'}>
                  <SimpleSelect value={String(data.columns[key])} onChange={(v) => void preview(file, { ...data.columns, [key]: Number(v) })} options={[{ value: '-1', label: 'Not in file' }, ...data.head.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` }))]} />
                </Field>
              ))}
            </div>
            <label className="flex items-start gap-2.5 text-[13px]">
              <Checkbox className="mt-0.5" checked={allOptedIn} onCheckedChange={(v) => setAllOptedIn(v === true)} />
              <span>Everyone in this file agreed to marketing messages<span className="block text-muted-foreground">Anyone marked as opted out stays opted out.</span></span>
            </label>
            {error && <Notice tone="danger">{error}</Notice>}
            {data.columns.phone >= 0 ? (
              <dl className={cn('grid grid-cols-3 rounded-lg bg-muted py-3 text-center transition-opacity', pending && 'opacity-50')}>
                {([['New', data.new], ['Repeated or saved', data.duplicates], ['Invalid number', data.invalid]] as const).map(([k, v]) => <div key={k}><dd className="text-lg font-medium">{num(v)}</dd><dt className="text-xs text-muted-foreground">{k}</dt></div>)}
              </dl>
            ) : <Notice tone="warning">Choose the column with phone numbers.</Notice>}
          </>
        )}
      </DialogBody>
      <DialogFooter>
        {data && <Button variant="outline" onClick={() => { setFile(null); setData(null) }}>Choose another file</Button>}
        {data && <Button loading={pending} disabled={!usable} onClick={() => void finish()}>{onImported ? `Use ${people(usable)}` : `Import ${people(usable)}`}</Button>}
      </DialogFooter>
    </>
  )
}
