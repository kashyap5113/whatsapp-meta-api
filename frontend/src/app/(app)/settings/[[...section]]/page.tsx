'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { Bell, Building2, Code, CreditCard, MessageSquare, ShieldCheck, Smartphone, UsersRound, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, useParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { AccountsPanel } from '@/components/integrations/accounts-panel'
import { ApiConfigPanel } from '@/components/integrations/api-config-panel'
import { BillingPanel } from '@/components/integrations/billing-panel'
import { Field, SettingRow } from '@/components/shared/field'
import { SimpleSelect } from '@/components/shared/filters'
import { Notice, PageHeader } from '@/components/shared/page'
import { PermissionsMatrix } from '@/components/team/permissions-matrix'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Switch } from '@/components/ui/controls'
import { Input, Textarea } from '@/components/ui/input'
import { showErrors, useAction } from '@/hooks/use-action'
import { useCan, useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { CATEGORY_LABEL } from '@/lib/templates'
import { timezoneOptions } from '@/lib/timezone'
import { cn } from '@/lib/utils'
import type { Permission, TemplateCategory, WorkspaceSettings } from '@/types'

const profileSchema = z.object({
  businessName: z.string().trim().min(1, 'Enter your business name'), category: z.string(), email: z.union([z.literal(''), z.email('Enter a valid email')]),
  website: z.union([z.literal(''), z.url('Enter a full link, like https://example.com')]), about: z.string().max(139, 'Keep it under 139 characters'),
})

function Profile() {
  const { workspace } = useMe()
  const { pending, run } = useAction()
  const form = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), defaultValues: { businessName: workspace.name, ...workspace.settings.profile } })
  const { register, control, formState: { errors, isDirty } } = form
  const save = form.handleSubmit(({ businessName, ...profile }) => run(() => api.patch('settings', { name: businessName, profile }), { refresh: ['session'], success: 'Profile saved', done: () => form.reset({ businessName, ...profile }), failed: (e) => showErrors(form, e, { name: 'businessName' }) }))
  return (
    <Card><CardHeader title="Business profile" /><CardBody>
      <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={save}>
        <Field label="Business name" error={errors.businessName?.message}><Input {...register('businessName')} /></Field>
        <Controller control={control} name="category" render={({ field }) => <Field label="Category"><SimpleSelect value={field.value} onChange={field.onChange} options={['Retail', 'Food and drink', 'Health', 'Education', 'Travel', 'Finance', 'Professional services', 'Other']} /></Field>} />
        <Field label="Email" error={errors.email?.message}><Input type="email" {...register('email')} /></Field>
        <Field label="Website" error={errors.website?.message}><Input type="url" {...register('website')} /></Field>
        <div className="sm:col-span-2"><Field label="About" error={errors.about?.message}><Textarea {...register('about')} /></Field></div>
        <Button type="submit" className="justify-self-start" loading={pending} disabled={!isDirty}>Save changes</Button>
      </form>
    </CardBody></Card>
  )
}

const NOTIFY: Array<[keyof WorkspaceSettings['notifications'], string]> = [['newMessage', 'New messages'], ['campaignDone', 'Campaign finished'], ['templateStatus', 'Template approved or rejected'], ['connection', 'Connection problems']]
function Notifications() {
  const n = useMe().workspace.settings.notifications
  const { pending, run } = useAction()
  return (
    <Card><CardHeader title="Notifications" hint="For everyone in this workspace" /><CardBody className="divide-y">
      {NOTIFY.map(([k, label]) => <SettingRow key={k} title={label}><Switch aria-label={label} disabled={pending} checked={n[k]} onCheckedChange={(v) => void run(() => api.patch('settings', { notifications: { ...n, [k]: v } }), { refresh: ['session'] })} /></SettingRow>)}
    </CardBody></Card>
  )
}

const DAYS: Array<[number, string]> = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']]
function Messages() {
  const saved = useMe().workspace.settings.messages
  const [m, setM] = useState(saved)
  const { pending, run } = useAction()
  const set = (patch: Partial<typeof m>) => setM({ ...m, ...patch })
  const dirty = JSON.stringify(m) !== JSON.stringify(saved)
  const invalid = m.closesAt <= m.opensAt || !m.optOutKeyword.trim()
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void run(() => api.patch('settings', { messages: m }), { refresh: ['session'], success: 'Preferences saved' }) }}>
      <Card><CardHeader title="Business hours" hint="Used by automations" /><CardBody className="grid gap-4">
        <div className="flex flex-wrap gap-2">{DAYS.map(([d, label]) => { const on = m.openDays.includes(d); return <Button key={d} size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} onClick={() => set({ openDays: on ? m.openDays.filter((x) => x !== d) : [...m.openDays, d] })}>{label}</Button> })}</div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Opens"><Input type="time" value={m.opensAt} onChange={(e) => e.target.value && set({ opensAt: e.target.value })} /></Field>
          <Field label="Closes" error={m.closesAt <= m.opensAt ? 'Close after you open' : undefined}><Input type="time" value={m.closesAt} onChange={(e) => e.target.value && set({ closesAt: e.target.value })} /></Field>
          <Field label="Timezone" hint="Also used for reports"><SimpleSelect value={m.timezone} onChange={(timezone) => set({ timezone })} options={[...new Set([saved.timezone, ...timezoneOptions()])]} /></Field>
        </div>
      </CardBody></Card>
      <Card><CardHeader title="Message rates" hint="Your Meta rate per message, used for campaign estimates" /><CardBody className="grid gap-4 sm:grid-cols-4">
        <Field label="Currency"><SimpleSelect value={m.currency} onChange={(currency) => set({ currency })} options={['INR', 'USD', 'EUR', 'GBP', 'AED', 'BRL', 'AUD', 'IDR']} /></Field>
        {(Object.keys(CATEGORY_LABEL) as TemplateCategory[]).map((c) => <Field key={c} label={CATEGORY_LABEL[c]}><Input type="number" min="0" step="0.0001" placeholder="0.00" value={m.rates[c] || ''} onChange={(e) => set({ rates: { ...m.rates, [c]: Math.max(0, Number(e.target.value) || 0) } })} /></Field>)}
      </CardBody></Card>
      <Card><CardHeader title="Opt-out" /><CardBody className="max-w-xs"><Field label="Opt-out keyword" hint="Contacts who send this stop getting campaigns" error={m.optOutKeyword.trim() ? undefined : 'Customers need a way to opt out'}><Input maxLength={30} value={m.optOutKeyword} onChange={(e) => set({ optOutKeyword: e.target.value.toUpperCase() })} /></Field></CardBody></Card>
      <Button type="submit" className="justify-self-start" loading={pending} disabled={!dirty || invalid}>Save changes</Button>
    </form>
  )
}

function Security() {
  const { user, workspace: { settings: { security: s } } } = useMe()
  const can = useCan()
  const { pending, run } = useAction()
  return (
    <Card><CardHeader title="Security" /><CardBody className="divide-y">
      <SettingRow title="Password" hint={user.email}><Button variant="outline" size="sm" loading={pending} onClick={() => void run(() => api.post('auth/forgot-password', { email: user.email }), { done: () => toast.success('Check your email', { description: 'We sent you a link to change your password.' }) })}>Change password</Button></SettingRow>
      <SettingRow title="Sign out when inactive" hint="For everyone, from their next sign-in">
        <SimpleSelect label="Sign out when inactive" className={cn('w-36', !can('integrations') && 'pointer-events-none opacity-60')} value={String(s.sessionTimeout)} onChange={(v) => void run(() => api.patch('settings', { security: { sessionTimeout: Number(v) } }), { refresh: ['session'], success: 'Saved' })}
          options={[{ value: '15', label: '15 minutes' }, { value: '60', label: '1 hour' }, { value: '480', label: '8 hours' }, { value: '10080', label: '7 days' }]} />
      </SettingRow>
    </CardBody></Card>
  )
}

const TeamPanel = () => <Card><CardHeader title="Role permissions" hint="Super Admin always has full access" action={<Button variant="link" asChild><Link href="/team">Manage team</Link></Button>} /><PermissionsMatrix /></Card>
const SECTIONS: Array<{ id: string; label: string; icon: LucideIcon; need?: Permission; view: () => ReactNode }> = [
  { id: 'profile', label: 'Business Profile', icon: Building2, need: 'integrations', view: Profile },
  { id: 'accounts', label: 'WhatsApp Accounts', icon: Smartphone, view: AccountsPanel },
  { id: 'team', label: 'Team & Permissions', icon: UsersRound, view: TeamPanel },
  { id: 'notifications', label: 'Notifications', icon: Bell, need: 'integrations', view: Notifications },
  { id: 'messages', label: 'Message Preferences', icon: MessageSquare, need: 'campaigns', view: Messages },
  { id: 'api', label: 'API Configuration', icon: Code, need: 'integrations', view: ApiConfigPanel },
  { id: 'billing', label: 'Billing & Subscription', icon: CreditCard, need: 'integrations', view: BillingPanel },
  { id: 'security', label: 'Security', icon: ShieldCheck, view: Security },
]

export default function Settings() {
  const can = useCan()
  const shown = SECTIONS.filter((s) => !s.need || can(s.need))
  const id = useParams<{ section?: string[] }>().section?.[0] ?? shown[0]!.id
  const current = SECTIONS.find((s) => s.id === id)
  if (!current) notFound()
  const View = current.view
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Settings" className="-mx-1 flex gap-0.5 overflow-x-auto px-1 pb-1 lg:flex-col">
          {shown.map(({ id: to, label, icon: Icon }) => (
            <Link key={to} href={`/settings/${to}`} aria-current={to === id ? 'page' : undefined} className={cn('flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-[13px] whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground', to === id && 'bg-muted font-medium text-foreground')}><Icon className="size-4 text-subtle" strokeWidth={1.75} />{label}</Link>
          ))}
        </nav>
        <div className="min-w-0">{shown.includes(current) ? <View /> : <Notice>Your role does not include these settings.</Notice>}</div>
      </div>
    </>
  )
}
