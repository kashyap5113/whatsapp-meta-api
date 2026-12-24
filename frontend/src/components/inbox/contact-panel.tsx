'use client'
import { Pencil, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { ContactDialog, parseTags } from '@/components/contacts/contact-dialog'
import { OptInBadge } from '@/components/shared/badges'
import { SimpleSelect } from '@/components/shared/filters'
import { DetailRow } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/controls'
import { Input } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { useCan } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { date, num } from '@/lib/format'
import { useTeam } from '@/lib/queries'
import type { Contact, Conversation } from '@/types'

export function ContactPanel({ contact, conversation }: { contact: Contact; conversation: Conversation }) {
  const team = useTeam().data ?? []
  const canEdit = useCan()('contacts')
  const { run } = useAction()
  const setTags = (tags: string[]) => void run(() => api.patch(`contacts/${contact.id}`, { tags }), { refresh: ['contacts', 'conversations'] })
  const [tag, setTag] = useState('')
  const [editing, setEditing] = useState(false)
  const heading = 'mb-2 text-xs text-muted-foreground'
  return (
    <div className="h-full overflow-y-auto px-5 py-6">
      <div className="flex flex-col items-center text-center">
        <Avatar name={contact.name} className="size-14 text-base" />
        <p className="mt-3 font-medium">{contact.name}</p>
        <p className="text-[13px] text-muted-foreground tabular-nums">{contact.phone}</p>
        <div className="mt-2.5"><OptInBadge value={contact.optIn} /></div>
      </div>
      <section className="mt-6">
        <h3 className={heading}>Assigned to</h3>
        <SimpleSelect
          label="Assigned to"
          value={conversation.assignedTo ?? 'none'}
          onChange={(v) => void run(() => api.patch(`conversations/${conversation.id}`, { assignedTo: v === 'none' ? null : v }), { refresh: ['conversations'] })}
          options={[{ value: 'none', label: 'Unassigned' }, ...team.filter((t) => t.status === 'active' || t.id === conversation.assignedTo).map((t) => ({ value: t.id, label: t.name }))]}
        />
      </section>
      <section className="mt-5">
        <h3 className={heading}>Tags</h3>
        <div className="flex flex-wrap gap-1.5">
          {contact.tags.map((t) => (
            <span key={t} className="inline-flex h-7 items-center gap-1 rounded-md border pr-1 pl-2 text-xs">{t}
              {canEdit && <button aria-label={`Remove tag ${t}`} className="rounded p-0.5 text-subtle hover:bg-muted hover:text-foreground" onClick={() => setTags(contact.tags.filter((x) => x !== t))}><X className="size-3" /></button>}
            </span>
          ))}
        </div>
        {canEdit && <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); setTags([...new Set([...contact.tags, ...parseTags(tag)])]); setTag('') }}>
          <Input aria-label="Add tag" placeholder="Add tag" value={tag} onChange={(e) => setTag(e.target.value)} className="h-8 text-[13px]" />
          <Button type="submit" variant="outline" size="icon-sm" aria-label="Add tag" disabled={!tag.trim()}><Plus /></Button>
        </form>}
      </section>
      <section className="mt-6">
        <div className="flex items-center justify-between"><h3 className="text-xs text-muted-foreground">Details</h3>{canEdit && <Button variant="ghost" size="icon-sm" aria-label="Edit contact" onClick={() => setEditing(true)}><Pencil /></Button>}</div>
        <dl className="divide-y">
          {contact.email && <DetailRow label="Email"><span className="break-all">{contact.email}</span></DetailRow>}
          {Object.entries(contact.customFields).map(([k, v]) => <DetailRow key={k} label={k}>{v}</DetailRow>)}
          <DetailRow label="Added">{date(contact.createdAt)}</DetailRow>
        </dl>
      </section>
      <section className="mt-6">
        <h3 className="text-xs text-muted-foreground">Conversation history</h3>
        <dl className="divide-y">
          <DetailRow label="Messages">{num(conversation.messageCount ?? 0)}</DetailRow>
          {conversation.firstMessageAt && <DetailRow label="First message">{date(conversation.firstMessageAt)}</DetailRow>}
          {conversation.lastMessageAt && <DetailRow label="Last message">{date(conversation.lastMessageAt)}</DetailRow>}
        </dl>
      </section>
      <ContactDialog open={editing} onOpenChange={setEditing} contact={contact} />
    </div>
  )
}
