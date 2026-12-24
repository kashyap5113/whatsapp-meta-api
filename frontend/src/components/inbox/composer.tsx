'use client'
import { Clock, FileText, Paperclip, SendHorizontal, Smile } from 'lucide-react'
import { useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { EmptyState } from '@/components/shared/page'
import { WhatsAppPreview } from '@/components/whatsapp/preview'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAction } from '@/hooks/use-action'
import { ACCEPT_ALL } from '@/components/shared/upload'
import { SearchInput, SimpleSelect } from '@/components/shared/filters'
import { Field } from '@/components/shared/field'
import { api } from '@/lib/api'
import { useMedia, useTemplates } from '@/lib/queries'
import { variableCount } from '@/lib/templates'
import { cn } from '@/lib/utils'
import type { Message, Template } from '@/types'

const EMOJI = [...'😀😄😊😍😎🤔😅😢🙏👍👏🙌👋💪🎉✨🔥💚✅❌⏰📦🚚🛒💳📍📞📄🎁⭐']

function TemplatePicker({ open, onOpenChange, firstName, onSend }: { open: boolean; onOpenChange: (o: boolean) => void; firstName: string; onSend: (body: { templateId: string; values: string[]; mediaId: string | null }) => Promise<boolean> }) {
  const templates = (useTemplates(open).data ?? []).filter((t) => t.status === 'approved' && t.category !== 'authentication')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Template | null>(null)
  const [values, setValues] = useState<string[]>([])
  const [mediaId, setMediaId] = useState('')
  const [sending, setSending] = useState(false)
  const kind = picked && picked.headerType !== 'none' && picked.headerType !== 'text' ? picked.headerType : null
  const files = (useMedia(open && !!kind).data ?? []).filter((m) => m.kind === kind)
  const list = templates.filter((t) => t.name.includes(query.trim().toLowerCase().replace(/\s+/g, '_')))
  const count = picked ? variableCount(picked.body) : 0
  const pick = (t: Template) => { setPicked(t); setMediaId(''); setValues(Array.from({ length: variableCount(t.body) }, (_, i) => (i === 0 ? firstName : ''))) }
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setPicked(null); setQuery('') } }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg">
        <DialogHeader title={picked ? picked.name : 'Send a template'} />
        <DialogBody className="min-h-64">
          {picked ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-3">
                {kind && <Field label={`Header ${kind}`} hint={files.length ? undefined : `Add a ${kind} in Media Library first.`}><SimpleSelect value={mediaId} onChange={setMediaId} placeholder="Choose a file" options={files.map((m) => ({ value: m.id, label: m.name }))} /></Field>}
                {values.map((v, i) => (
                  <label key={i} className="grid gap-1.5 text-[13px] font-medium">{`Variable {{${i + 1}}}`}
                    <Input value={v} placeholder={picked.examples[i]} onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value : x)))} />
                  </label>
                ))}
                {!count && !kind && <p className="text-[13px] text-muted-foreground">This template has no variables.</p>}
              </div>
              <WhatsAppPreview template={picked} values={values} />
            </div>
          ) : (
            <>
              <SearchInput value={query} onChange={setQuery} placeholder="Search templates" className="sm:w-full" />
              <ul className="mt-2">
                {list.map((t) => (
                  <li key={t.id}><button className="w-full rounded-md px-3 py-2.5 text-left hover:bg-muted" onClick={() => pick(t)}>
                    <span className="block text-[13px] font-medium">{t.name}</span><span className="line-clamp-1 text-[13px] text-muted-foreground">{t.body}</span>
                  </button></li>
                ))}
              </ul>
              {!list.length && <EmptyState icon={FileText} title="No approved templates" hint="Create one in Templates, or sync from Meta." className="py-8" />}
            </>
          )}
        </DialogBody>
        {picked && (
          <DialogFooter>
            <Button variant="outline" onClick={() => setPicked(null)}>Back</Button>
            <Button variant="brand" loading={sending} disabled={values.some((v) => !v.trim()) || (!!kind && !mediaId)} onClick={() => { setSending(true); void onSend({ templateId: picked.id, values, mediaId: mediaId || null }).then((ok) => { setSending(false); if (ok) close(false) }) }}>Send template</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function Composer({ conversationId, firstName, windowOpen, isNew, blocked }: { conversationId: string; firstName: string; windowOpen: boolean; isNew: boolean; blocked: boolean }) {
  const { pending, run } = useAction()
  const [text, setText] = useState('')
  const [picker, setPicker] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  const post = (body: unknown, done?: () => void) => run(() => api.post<Message>(`conversations/${conversationId}/messages`, body), { refresh: ['messages', 'conversations'], done })
  // The text stays in the box until the server has it, so a failure loses nothing.
  const send = () => { if (text.trim() && !pending) void post({ text: text.trim() }, () => { setText(''); area.current?.focus() }) }
  const attach = (f?: File) => {
    if (!f) return
    const body = new FormData()
    body.set('file', f)
    body.set('text', text.trim())
    void post(body, () => setText(''))
  }
  const insert = (emoji: string) => {
    const at = area.current?.selectionStart ?? text.length
    setText(text.slice(0, at) + emoji + text.slice(at))
  }

  if (blocked) return <p className="border-t bg-card px-4 py-4 text-center text-[13px] text-muted-foreground">This contact is blocked.</p>

  return (
    <div className="border-t bg-card p-2.5">
      {windowOpen ? (
        <form className="flex items-end gap-1" onSubmit={(e) => { e.preventDefault(); send() }}>
          <Popover>
            <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Emoji"><Smile /></Button></PopoverTrigger>
            <PopoverContent align="start" side="top" className="grid w-64 grid-cols-6 gap-0.5 p-2">
              {EMOJI.map((e) => <button key={e} type="button" className="rounded-md py-1 text-xl hover:bg-muted" onClick={() => insert(e)}>{e}</button>)}
            </PopoverContent>
          </Popover>
          <Button variant="ghost" size="icon" aria-label="Attach file" onClick={() => file.current?.click()}><Paperclip /></Button>
          <Button variant="ghost" size="icon" aria-label="Send a template" onClick={() => setPicker(true)}><FileText /></Button>
          <input ref={file} type="file" accept={ACCEPT_ALL} className="hidden" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = '' }} />
          <textarea
            ref={area}
            rows={1}
            aria-label="Message"
            placeholder="Type a message"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}
            className={cn('field-sizing-content max-h-32 min-h-9 min-w-0 flex-1 resize-none rounded-md bg-muted px-3 py-2 text-sm leading-5 focus-visible:outline-offset-0')}
          />
          <Button type="submit" variant="brand" size="icon" aria-label="Send" loading={pending} disabled={!text.trim()}>{!pending && <SendHorizontal />}</Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-1">
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><Clock className="size-4" />{isNew ? 'Start the chat with a template. They can reply freely after that.' : 'More than 24 hours since their last message. Only templates can be sent.'}</p>
          <Button variant="brand" onClick={() => setPicker(true)}>Choose template</Button>
        </div>
      )}
      <TemplatePicker open={picker} onOpenChange={setPicker} firstName={firstName} onSend={(t) => post(t)} />
    </div>
  )
}
