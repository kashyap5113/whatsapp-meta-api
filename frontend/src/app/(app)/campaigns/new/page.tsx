'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Check, FileText, Upload } from 'lucide-react'
import { addDays, format } from 'date-fns'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { AnimatePresence, motion } from 'motion/react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { z } from 'zod'
import { audienceLabel } from '@/components/campaigns/audience'
import { ContactPicker } from '@/components/contacts/contact-picker'
import { RecipientList, type Recipient } from '@/components/campaigns/recipient-list'
import { ImportDialog } from '@/components/contacts/import-dialog'
import { SampleBadge, StatusBadge } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { Field } from '@/components/shared/field'
import { SimpleSelect } from '@/components/shared/filters'
import { DetailRow, EmptyState, Loaded, Notice, PageHeader } from '@/components/shared/page'
import { WhatsAppPreview } from '@/components/whatsapp/preview'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox, RadioCard, RadioCards } from '@/components/ui/controls'
import { Input, Textarea } from '@/components/ui/input'
import { touchInvalid } from '@/lib/form'
import { money, num } from '@/lib/format'
import { CATEGORY_LABEL, variableCount } from '@/lib/templates'
import { fromZoned, timezoneOptions, zonedLabel } from '@/lib/timezone'
import { useAction } from '@/hooks/use-action'
import { useConnection, useDebounced, useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { useContactSummary, useGroups, useMedia, useTemplates } from '@/lib/queries'
import { cn } from '@/lib/utils'
import type { Audience, Campaign } from '@/types'

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name'),
  description: z.string(),
  audience: z.enum(['all', 'groups', 'people', 'tags', 'filter', 'csv']),
  tags: z.array(z.string()),
  activeWithin: z.string(),
  addedWithin: z.string(),
  csvIds: z.array(z.string()),
  groups: z.array(z.string()),
  people: z.array(z.string()),
  templateId: z.string().min(1, 'Choose a template'),
  mediaId: z.string(),
  variables: z.array(z.object({ source: z.enum(['first_name', 'full_name', 'text']), value: z.string() })),
  when: z.enum(['now', 'later']),
  date: z.string(),
  time: z.string(),
  timezone: z.string(),
}).superRefine((v, ctx) => {
  if (v.audience === 'tags' && !v.tags.length) ctx.addIssue({ code: 'custom', path: ['tags'], message: 'Choose at least one tag' })
  if (v.audience === 'groups' && !v.groups.length) ctx.addIssue({ code: 'custom', path: ['groups'], message: 'Choose at least one group' })
  if (v.audience === 'people' && !v.people.length) ctx.addIssue({ code: 'custom', path: ['people'], message: 'Choose at least one person' })
  if (v.audience === 'csv' && !v.csvIds.length) ctx.addIssue({ code: 'custom', path: ['csvIds'], message: 'Import a file' })
  v.variables.forEach((x, i) => { if (x.source === 'text' && !x.value.trim()) ctx.addIssue({ code: 'custom', path: ['variables', i, 'value'], message: 'Enter text' }) })
  if (v.when === 'later') {
    if (!v.date || !v.time) ctx.addIssue({ code: 'custom', path: ['date'], message: 'Choose a date and time' })
    else if (Date.parse(fromZoned(v.date, v.time, v.timezone)) < Date.now() + 60_000) ctx.addIssue({ code: 'custom', path: ['date'], message: 'Choose a time in the future' })
  }
})
type Values = z.infer<typeof schema>

const STEPS: Array<{ title: string; fields: Array<keyof Values> }> = [
  { title: 'Details', fields: ['name'] },
  { title: 'Audience', fields: ['tags', 'csvIds', 'groups', 'people'] },
  { title: 'Template', fields: ['templateId', 'variables'] },
  { title: 'Schedule', fields: ['date'] },
  { title: 'Review', fields: [] },
]
const WITHIN = [{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]
const days = (v: string) => (v === 'any' ? null : Number(v))
const toAudience = (v: Pick<Values, 'audience' | 'tags' | 'activeWithin' | 'addedWithin' | 'csvIds' | 'groups' | 'people'>): Audience => {
  if (v.audience === 'groups') return { type: 'groups', groups: v.groups }
  if (v.audience === 'people') return { type: 'contacts', ids: v.people, picked: true }
  if (v.audience === 'tags') return { type: 'tags', tags: v.tags }
  if (v.audience === 'filter') return { type: 'filter', activeWithin: days(v.activeWithin), addedWithin: days(v.addedWithin) }
  return v.audience === 'csv' ? { type: 'contacts', ids: v.csvIds } : { type: 'all' }
}

export default function CampaignNew() {
  const router = useRouter()
  const linkedGroup = useSearchParams().get('group')
  const list = useTemplates()
  const templates = list.data ?? []
  const media = useMedia().data ?? []
  const { workspace: { settings } } = useMe()
  const connected = useConnection().status === 'connected'
  const { pending, run } = useAction()
  const [step, setStep] = useState(0)
  const [importing, setImporting] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const prefs = settings.messages
  const [rates, setRates] = useState(prefs.rates)

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      name: '', description: '', audience: linkedGroup ? 'groups' : 'all', groups: linkedGroup ? [linkedGroup] : [], people: [], tags: [], activeWithin: '30', addedWithin: 'any', csvIds: [], templateId: '', mediaId: '', variables: [],
      when: 'now', date: format(addDays(new Date(), 1), 'yyyy-MM-dd'), time: '10:00', timezone: prefs.timezone,
    },
  })
  const { register, control, setValue, trigger, formState: { errors } } = form
  const v = useWatch({ control }) as Values

  const tags = useContactSummary().data?.tags ?? []
  const groupList = useGroups()
  const groups = groupList.data ?? []
  const audience = toAudience(v)
  const chosen = audience.type === 'groups' ? audience.groups.length > 0 : audience.type === 'tags' ? audience.tags.length > 0 : audience.type === 'contacts' ? !!audience.ids?.length : true
  // The server counts, using the same rules it applies when sending.
  const slow = useDebounced(JSON.stringify(audience), 150)
  const reach = useQuery({ queryKey: ['contacts', 'audience', slow], queryFn: () => api.post<{ recipients: number; excluded: number; sampleName: string | null; people: Recipient[] }>('campaigns/audience', JSON.parse(slow)), enabled: chosen })
  const counting = chosen && (reach.isFetching || slow !== JSON.stringify(audience))
  const recipients = chosen ? (reach.data?.recipients ?? 0) : 0
  const excluded = chosen ? (reach.data?.excluded ?? 0) : 0

  const approved = templates.filter((t) => t.status === 'approved' && t.category !== 'authentication')
  const template = approved.find((t) => t.id === v.templateId)
  const mediaKind = template && template.headerType !== 'none' && template.headerType !== 'text' ? template.headerType : null
  const mediaOptions = media.filter((m) => m.kind === mediaKind)
  const sample = reach.data?.sampleName
  const previewValues = v.variables.map((x) => (x.source === 'text' ? x.value : x.source === 'full_name' ? (sample ?? 'Full name') : (sample?.split(' ')[0] ?? 'First name')))
  const scheduledAt = v.when === 'later' && v.date && v.time ? fromZoned(v.date, v.time, v.timezone) : null
  const rate = template ? rates[template.category] : 0

  const pickTemplate = (id: string) => {
    const t = approved.find((x) => x.id === id)!
    setValue('templateId', id, { shouldValidate: true })
    setValue('mediaId', '')
    setValue('variables', Array.from({ length: variableCount(t.body) }, (_, i) => ({ source: i === 0 ? 'first_name' as const : 'text' as const, value: '' })))
    form.clearErrors()
  }
  const next = async () => {
    const ok = await trigger(STEPS[step]!.fields)
    if (!ok) touchInvalid(form, schema)
    const noMedia = step === 2 && mediaKind && !v.mediaId
    if (noMedia) form.setError('mediaId', { message: `Choose the ${mediaKind} to send` })
    if (!ok || noMedia || (step === 1 && (counting || !recipients))) return
    setStep(step + 1)
  }
  const launch = async () => {
    if (!(await trigger())) {
      setStep(Math.max(0, STEPS.findIndex((s) => s.fields.some((f) => form.getFieldState(f).invalid))))
      return
    }
    const ok = await confirm({
      title: scheduledAt ? 'Schedule this campaign?' : 'Launch this campaign?',
      description: `${num(recipients)} recipients, ${scheduledAt ? zonedLabel(scheduledAt, v.timezone) : 'immediately'}.${connected ? '' : ' Connect a WhatsApp account before then, or it will fail.'}`,
      confirmLabel: scheduledAt ? 'Schedule' : 'Launch',
    })
    if (!ok) return
    await run(() => api.post<Campaign>('campaigns', {
      name: v.name.trim(), description: v.description, template: v.templateId, media: v.mediaId || null, audience, variables: v.variables, scheduledAt, timezone: v.timezone,
    }), { refresh: ['campaigns', 'analytics', 'activity'], success: scheduledAt ? 'Campaign scheduled' : 'Campaign launched', done: (c) => router.push(scheduledAt ? '/campaigns' : `/campaigns/${c.id}`) })
  }

  const saveRates = () => { if (JSON.stringify(rates) !== JSON.stringify(prefs.rates)) void run(() => api.patch('settings', { messages: { ...prefs, rates } }), { refresh: ['session'] }) }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={<span className="flex items-center gap-2"><Button variant="ghost" size="icon-sm" asChild><Link href="/campaigns" aria-label="Back to campaigns"><ArrowLeft /></Link></Button>Create campaign</span>} />
      <ol className="mb-4 flex gap-1.5" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s.title} className="min-w-0 flex-1">
            <button disabled={i > step} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)} className={cn('w-full border-t-2 pt-2 text-left text-[13px] text-muted-foreground', i <= step && 'border-foreground', i === step && 'font-medium text-foreground')}>
              <span className="flex items-center gap-1.5"><span className={cn('truncate', i !== step && 'hidden sm:inline')}>{s.title}</span>{i < step && <Check className="size-3.5 shrink-0" />}</span>
            </button>
          </li>
        ))}
      </ol>
      <Card>
        <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="p-5 sm:p-6">
          {step === 0 && (
            <form id="step" className="grid max-w-lg gap-5" onSubmit={(e) => { e.preventDefault(); void next() }}>
              <Field label="Campaign name" error={errors.name?.message}><Input autoFocus {...register('name')} /></Field>
              <Field label="Description" optional><Textarea {...register('description')} /></Field>
            </form>
          )}
          {step === 1 && (
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_15rem]">
              <div className="grid content-start gap-4">
                <Controller control={control} name="audience" render={({ field }) => (
                  <RadioCards value={field.value} onValueChange={(x) => { field.onChange(x); form.clearErrors() }} className="sm:grid-cols-2" aria-label="Audience">
                    <RadioCard value="all" title="All contacts" /><RadioCard value="groups" title="Groups" />
                    <RadioCard value="people" title="Choose people" /><RadioCard value="tags" title="Selected tags" />
                    <RadioCard value="filter" title="Filtered contacts" /><RadioCard value="csv" title="Import a file" />
                  </RadioCards>
                )} />
                {v.audience === 'groups' && (
                  <div>
                    <Loaded query={groupList}>{() => groups.length ? (
                      <div className="flex flex-wrap gap-2">
                        {groups.map((g) => {
                          const on = v.groups.includes(g.id)
                          return <Button key={g.id} size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} onClick={() => setValue('groups', on ? v.groups.filter((x) => x !== g.id) : [...v.groups, g.id], { shouldValidate: true })}>{on && <Check />}{g.name}<span className="opacity-70">{num(g.contactCount)}</span></Button>
                        })}
                      </div>
                    ) : <p className="text-[13px] text-muted-foreground">No groups yet. <Link href="/groups" className="underline underline-offset-2">Create a group</Link></p>}</Loaded>
                    {errors.groups && <p role="alert" className="mt-2 text-xs text-danger-foreground">{errors.groups.message}</p>}
                  </div>
                )}
                {v.audience === 'people' && (
                  <div>
                    <ContactPicker selected={v.people} onChange={(ids) => setValue('people', ids, { shouldValidate: true })} />
                    {errors.people && <p role="alert" className="mt-2 text-xs text-danger-foreground">{errors.people.message}</p>}
                  </div>
                )}
                {v.audience === 'tags' && (
                  <div>
                    <div className="flex flex-wrap gap-2">
                      {tags.map((t) => {
                        const on = v.tags.includes(t)
                        return <Button key={t} size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} onClick={() => setValue('tags', on ? v.tags.filter((x) => x !== t) : [...v.tags, t], { shouldValidate: true })}>{on && <Check />}{t}</Button>
                      })}
                    </div>
                    {errors.tags && <p role="alert" className="mt-2 text-xs text-danger-foreground">{errors.tags.message}</p>}
                  </div>
                )}
                {v.audience === 'filter' && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Controller control={control} name="activeWithin" render={({ field }) => <Field label="Last message"><SimpleSelect value={field.value} onChange={field.onChange} options={WITHIN} /></Field>} />
                    <Controller control={control} name="addedWithin" render={({ field }) => <Field label="Added"><SimpleSelect value={field.value} onChange={field.onChange} options={WITHIN} /></Field>} />
                  </div>
                )}
                {v.audience === 'csv' && (
                  <div>
                    <Button variant="outline" onClick={() => setImporting(true)}><Upload />{v.csvIds.length ? `${num(v.csvIds.length)} contacts chosen. Choose another file` : 'Choose file'}</Button>
                    {errors.csvIds && <p role="alert" className="mt-2 text-xs text-danger-foreground">{errors.csvIds.message}</p>}
                  </div>
                )}
              </div>
              <div className="self-start rounded-lg bg-muted/70 p-4">
                <p className="text-[13px] text-muted-foreground">Recipients</p>
                <p className="text-[26px] leading-tight font-medium transition-opacity" style={{ opacity: counting ? 0.4 : 1 }}>{num(recipients)}</p>
                {reach.error && chosen && <p role="alert" className="mt-2 text-xs text-danger-foreground">{reach.error.message}</p>}
                {excluded > 0 && <p className="mt-2 text-[13px] text-muted-foreground">{num(excluded)} left out because they have not opted in or are blocked.</p>}
              </div>
              {chosen && reach.data && recipients > 0 && <RecipientList people={reach.data.people} total={recipients} className={cn('transition-opacity md:col-span-2', counting && 'opacity-40')} />}
            </div>
          )}
          {step === 2 && <Loaded query={list}>{() => approved.length ? (
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="grid content-start gap-5">
                <RadioCards value={v.templateId} onValueChange={pickTemplate} aria-label="Template" className="max-h-80 overflow-y-auto p-0.5">
                  {approved.map((t) => <RadioCard key={t.id} value={t.id} title={t.name} hint={`${CATEGORY_LABEL[t.category]}${t.source === 'sample' ? ', sample' : ''}`} />)}
                </RadioCards>
                {errors.templateId && <p role="alert" className="text-xs text-danger-foreground">{errors.templateId.message}</p>}
                {mediaKind && (
                  <Controller control={control} name="mediaId" render={({ field }) => (
                    <Field label={`Header ${mediaKind}`} error={errors.mediaId?.message} hint={mediaOptions.length ? undefined : `Add a ${mediaKind} in Media Library first.`}>
                      <SimpleSelect value={field.value} onChange={(x) => { field.onChange(x); form.clearErrors('mediaId') }} placeholder="Choose from Media Library" options={mediaOptions.map((m) => ({ value: m.id, label: m.name }))} />
                    </Field>
                  )} />
                )}
                {v.variables.map((x, i) => (
                  <div key={i} className="grid gap-3 sm:grid-cols-2">
                    <Controller control={control} name={`variables.${i}.source`} render={({ field }) => (
                      <Field label={`Variable {{${i + 1}}}`}><SimpleSelect value={field.value} onChange={field.onChange} options={[{ value: 'first_name', label: 'First name' }, { value: 'full_name', label: 'Full name' }, { value: 'text', label: 'Same text for everyone' }]} /></Field>
                    )} />
                    {x.source === 'text' && <Field label="Text" error={errors.variables?.[i]?.value?.message}><Input placeholder={template?.examples[i]} {...register(`variables.${i}.value`)} /></Field>}
                  </div>
                ))}
              </div>
              {template ? <WhatsAppPreview template={template} values={previewValues} className="self-start" /> : <div className="hidden rounded-xl bg-chat-bg md:block" />}
            </div>
          ) : <EmptyState icon={FileText} title="No approved templates" hint="Campaigns can only use templates approved by Meta." action={<Button asChild><Link href="/templates/new">Create Template</Link></Button>} />}</Loaded>}
          {step === 3 && (
            <div className="grid max-w-lg gap-5">
              <Controller control={control} name="when" render={({ field }) => (
                <RadioCards value={field.value} onValueChange={(x) => { field.onChange(x); form.clearErrors('date') }} className="sm:grid-cols-2" aria-label="When to send">
                  <RadioCard value="now" title="Send immediately" /><RadioCard value="later" title="Schedule for later" />
                </RadioCards>
              )} />
              {v.when === 'later' && <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Date" error={errors.date?.message}><Input type="date" min={format(new Date(), 'yyyy-MM-dd')} {...register('date')} /></Field>
                  <Field label="Time"><Input type="time" {...register('time')} /></Field>
                </div>
                <Controller control={control} name="timezone" render={({ field }) => <Field label="Timezone"><SimpleSelect value={field.value} onChange={field.onChange} options={timezoneOptions()} /></Field>} />
              </>}
            </div>
          )}
          {step === 4 && template && (
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="grid content-start gap-4">
                {!connected && !scheduledAt && <Notice tone="warning" action={<Button variant="link" asChild className="text-current"><Link href="/accounts">Connect</Link></Button>}>Connect a WhatsApp account to send now, or schedule this campaign for later.</Notice>}
                {!connected && scheduledAt && <Notice tone="warning" action={<Button variant="link" asChild className="text-current"><Link href="/accounts">Connect</Link></Button>}>No WhatsApp account is connected. Connect one before the send time, or the campaign will fail.</Notice>}
                <dl className="divide-y">
                  <DetailRow label="Campaign">{v.name}</DetailRow>
                  <DetailRow label="Audience">{audienceLabel(audience, groups)}</DetailRow>
                  <DetailRow label="Total recipients"><span className="font-medium">{num(recipients)}</span></DetailRow>
                  <DetailRow label="Template"><span className="inline-flex items-center gap-2">{template.name}<StatusBadge status={template.status} />{template.source === 'sample' && <SampleBadge />}</span></DetailRow>
                  <DetailRow label="Send time">{scheduledAt ? `${zonedLabel(scheduledAt, v.timezone)} (${v.timezone})` : 'Immediately'}</DetailRow>
                  <DetailRow label={`Your ${CATEGORY_LABEL[template.category].toLowerCase()} rate (${prefs.currency})`}>
                    <Input type="number" min="0" step="0.0001" aria-label="Rate per message" className="h-8 w-28 text-right" value={rate || ''} placeholder="0.00"
                      onBlur={saveRates} onChange={(e) => setRates({ ...rates, [template.category]: Math.max(0, Number(e.target.value) || 0) })} />
                  </DetailRow>
                  <DetailRow label="Estimated Meta charges"><span className="font-medium">{rate ? money(rate * recipients, prefs.currency) : 'Enter your rate'}</span></DetailRow>
                </dl>
                <p className="text-xs text-muted-foreground">Rates depend on the recipient's country. <a className="underline underline-offset-2" href="https://developers.facebook.com/docs/whatsapp/pricing" target="_blank" rel="noreferrer">See Meta's rates</a></p>
                {reach.data && recipients > 0 && <RecipientList people={reach.data.people} total={recipients} />}
                <label className="flex items-start gap-2.5 text-[13px]"><Checkbox className="mt-0.5" checked={agreed} onCheckedChange={(x) => setAgreed(x === true)} />I checked the message and the recipients</label>
              </div>
              <WhatsAppPreview template={template} values={previewValues} className="self-start" />
            </div>
          )}
        </motion.div>
        </AnimatePresence>
        <div className="flex justify-between border-t px-5 py-4 sm:px-6">
          {step ? <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button> : <Button variant="ghost" asChild><Link href="/campaigns">Cancel</Link></Button>}
          {step < 4 ? <Button disabled={(step === 1 && chosen && (counting || !recipients)) || (step === 2 && !approved.length)} onClick={() => void next()}>Continue</Button>
            : <Button variant="brand" loading={pending} disabled={!agreed || !recipients || (!connected && !scheduledAt)} onClick={() => void launch()}>{scheduledAt ? 'Schedule campaign' : 'Launch campaign'}</Button>}
        </div>
      </Card>
      <ImportDialog open={importing} onOpenChange={setImporting} onImported={(ids) => setValue('csvIds', ids, { shouldValidate: true })} />
    </div>
  )
}
