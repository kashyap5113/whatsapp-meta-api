'use client'
import { ChevronDown, ExternalLink, LifeBuoy } from 'lucide-react'
import { useState } from 'react'
import { SearchInput } from '@/components/shared/filters'
import { EmptyState, PageHeader } from '@/components/shared/page'
import { Card, CardHeader } from '@/components/ui/card'

const FAQ: Array<[string, string]> = [
  ['How do I connect my WhatsApp number?', 'Open WhatsApp Accounts and choose Connect WhatsApp Account. Enter the account ID, Phone Number ID and access token from your Meta app.'],
  ['Why can I only send a template?', 'WhatsApp allows free-form replies for 24 hours after a customer’s last message. After that, start again with an approved template.'],
  ['Why was my template rejected?', 'Open the template to see the reason from Meta. Edit the text, then submit it again.'],
  ['Why are some contacts left out of my campaign?', 'Campaigns only go to contacts who opted in and are not blocked. You can record consent on the contact.'],
  ['Why did a message fail?', 'Open the chat and point at the red icon to see the reason from Meta. API logs, under API & Webhooks, show every request.'],
  ['How much does a message cost?', 'Meta sets the price by country and template category. Add your rates in Settings, under Message Preferences, to see estimates.'],
]
const LINKS: Array<[string, string]> = [
  ['WhatsApp Cloud API', 'https://developers.facebook.com/docs/whatsapp/cloud-api'], ['Embedded Signup', 'https://developers.facebook.com/docs/whatsapp/embedded-signup'],
  ['Message pricing', 'https://developers.facebook.com/docs/whatsapp/pricing'], ['Meta platform status', 'https://metastatus.com'],
]

export default function Help() {
  const [query, setQuery] = useState('')
  const list = FAQ.filter((f) => f.join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <PageHeader title="Help & support"><SearchInput value={query} onChange={setQuery} placeholder="Search help" /></PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {list.length ? list.map(([q, a]) => (
            <details key={q} className="group border-b px-5 last:border-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[13px] font-medium [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="size-4 shrink-0 text-subtle transition-transform group-open:rotate-180" /></summary>
              <p className="max-w-[65ch] pb-4 text-[13px] leading-relaxed text-muted-foreground">{a}</p>
            </details>
          )) : <EmptyState icon={LifeBuoy} title="No matching answers" />}
        </Card>
        <Card><CardHeader title="Meta resources" /><ul className="px-2.5 pb-3">{LINKS.map(([label, href]) => <li key={href}><a href={href} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] hover:bg-muted">{label}<ExternalLink className="size-3.5 text-subtle" /></a></li>)}</ul></Card>
      </div>
    </>
  )
}
