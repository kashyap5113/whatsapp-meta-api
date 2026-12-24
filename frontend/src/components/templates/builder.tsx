'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Bold, Check, FileQuestion, Italic, Plus, Trash2, Upload, Variable } from 'lucide-react'
import { useRef, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { z } from 'zod'
import { Field } from '@/components/shared/field'
import { SimpleSelect } from '@/components/shared/filters'
import { EmptyState, Loaded, Notice, PageHeader } from '@/components/shared/page'
import { ACCEPT, useUpload } from '@/components/shared/upload'
import { WhatsAppPreview } from '@/components/whatsapp/preview'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { RadioCard, RadioCards } from '@/components/ui/controls'
import { Input, Textarea } from '@/components/ui/input'
import { showErrors, useAction } from '@/hooks/use-action'
import { api, type ApiError } from '@/lib/api'
import { useMedia, useTemplates } from '@/lib/queries'
import { touchInvalid } from '@/lib/form'
import { LANGUAGES, variableCount } from '@/lib/templates'
import { cn } from '@/lib/utils'
import type { Template } from '@/types'

const isMedia = (h: string): h is 'image' | 'video' | 'document' => ['image', 'video', 'document'].includes(h)
/** Meta writes login code messages itself. This is only what the preview shows. */
const LOGIN = { headerType: 'none', headerText: '', headerMedia: '', body: '*{{1}}* is your verification code. For your security, do not share this code.', footer: '', buttons: [], examples: [{ value: '123456' }] } as const

const schema = z.object({
  name: z.string().min(1, 'Enter a name').max(512).regex(/^[a-z0-9_]+$/, 'Use lowercase letters, numbers and underscores'),
  category: z.enum(['marketing', 'utility', 'authentication']),
  language: z.string(),
  headerType: z.enum(['none', 'text', 'image', 'video', 'document']),
  headerText: z.string().max(60, 'Keep the header under 60 characters'),
  headerMedia: z.string(),
  body: z.string().trim().min(1, 'Write a message').max(1024, 'Keep the message under 1,024 characters'),
  footer: z.string().max(60, 'Keep the footer under 60 characters'),
  buttons: z.array(z.object({ type: z.enum(['quick_reply', 'url', 'phone']), text: z.string().trim().min(1, 'Enter button text').max(25, 'Keep it under 25 characters'), value: z.string() })
    .superRefine((b, ctx) => {
      if (b.type === 'url' && !/^https?:\/\/\S+\.\S+/.test(b.value)) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter a full link, like https://example.com' })
      if (b.type === 'phone' && !/^\+[1-9]\d{7,14}$/.test(b.value.replace(/[\s()-]/g, ''))) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter a number with country code' })
    })),
  examples: z.array(z.object({ value: z.string() })),
}).superRefine((t, ctx) => {
  if (t.category === 'authentication') return
  if (t.headerType === 'text' && !t.headerText.trim()) ctx.addIssue({ code: 'custom', path: ['headerText'], message: 'Enter header text' })
  if (isMedia(t.headerType) && !t.headerMedia) ctx.addIssue({ code: 'custom', path: ['headerMedia'], message: `Choose an example ${t.headerType} for Meta to review` })
  const used = [...new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b)
  if (used.some((n, i) => n !== i + 1)) ctx.addIssue({ code: 'custom', path: ['body'], message: 'Number variables in order, starting at {{1}}' })
  used.forEach((n) => { if (!t.examples[n - 1]?.value.trim()) ctx.addIssue({ code: 'custom', path: ['examples', n - 1, 'value'], message: 'Meta needs an example' }) })
})
type Values = z.infer<typeof schema>

const STEPS: Array<{ title: string; fields: Array<keyof Values> }> = [
  { title: 'Basics', fields: ['name', 'category', 'language'] },
  { title: 'Content', fields: ['headerType', 'headerText', 'headerMedia', 'body', 'footer', 'examples'] },
  { title: 'Buttons', fields: ['buttons'] },
]

export function TemplateBuilder({ id }: { id?: string }) {
  const list = useTemplates()
  return (
    <Loaded query={list}>{(templates) => {
      const existing = templates.find((t) => t.id === id)
      if (id && !existing) return <EmptyState icon={FileQuestion} title="Template not found" action={<Button asChild><Link href="/templates">Back to templates</Link></Button>} />
      return <Builder key={id ?? 'new'} existing={existing} />
    }}</Loaded>
  )
}

function Builder({ existing }: { existing?: Template }) {
  const router = useRouter()
  const { pending, run } = useAction()
  const media = useMedia().data ?? []
  const { pending: uploading, upload } = useUpload()
  const picker = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState(0)
  const id = useRef(existing?.id)
  const body = useRef<HTMLTextAreaElement | null>(null)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      name: existing?.name ?? '', category: existing?.category ?? 'marketing', language: existing?.language ?? 'en_GB', headerType: existing?.headerType ?? 'none',
      headerText: existing?.headerText ?? '', headerMedia: existing?.headerMedia ?? '', body: existing?.body ?? '', footer: existing?.footer ?? '', buttons: existing?.buttons ?? [],
      examples: (existing?.examples ?? []).map((value) => ({ value })),
    },
  })
  const { register, control, setValue, getValues, trigger, formState: { errors } } = form
  const v = useWatch({ control }) as Values
  const buttons = useFieldArray({ control, name: 'buttons' })
  const login = v.category === 'authentication'
  const vars = login ? 1 : Math.min(variableCount(v.body ?? ''), 20)

  const wrap = (before: string, after = before) => {
    const el = body.current
    if (!el) return
    const { selectionStart: a, selectionEnd: b } = el
    const text = getValues('body')
    setValue('body', text.slice(0, a) + before + text.slice(a, b) + after + text.slice(b), { shouldDirty: true })
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + before.length, b + before.length) })
  }

  const failed = (e: ApiError) => {
    const ok = showErrors(form, e)
    if (ok) setStep(Math.max(0, STEPS.findIndex((s) => s.fields.some((f) => f in e.fields))))
    return ok
  }
  /** Saves first, so nothing typed is lost if Meta says no. */
  const save = async () => {
    const t = getValues()
    const data = login ? { ...t, ...LOGIN, headerMedia: null, examples: ['123456'] }
      : { ...t, headerText: t.headerType === 'text' ? t.headerText : '', headerMedia: isMedia(t.headerType) ? t.headerMedia || null : null, examples: t.examples.slice(0, vars).map((e) => e?.value ?? '') }
    const saved = await (id.current ? api.patch<Template>(`templates/${id.current}`, data) : api.post<Template>('templates', data))
    id.current = saved.id
    return saved
  }
  const saveDraft = async () => {
    if (!(await trigger('name'))) { setStep(0); return }
    if (!login && !(await trigger('body'))) { setStep(1); return }
    await run(save, { refresh: ['templates'], success: 'Draft saved', done: () => router.push('/templates'), failed })
  }
  const submit = async () => {
    if (!(await trigger(login ? ['name', 'category', 'language'] : undefined))) {
      setStep(Math.max(0, STEPS.findIndex((s) => s.fields.some((f) => form.getFieldState(f).invalid))))
      return touchInvalid(form, schema)
    }
    await run(async () => { const t = await save(); return api.post(`templates/${t.id}/submit`) }, { refresh: ['templates'], success: 'Submitted to Meta for review', done: () => router.push('/templates'), failed })
  }
  const next = async () => {
    if (!(login && step > 0) && !(await trigger(STEPS[step]!.fields))) return touchInvalid(form, schema)
    setStep(step + 1)
  }

  const bodyField = register('body')
  const shown = login ? { ...LOGIN, buttons: [{ type: 'quick_reply' as const, text: 'Copy code', value: '' }], examples: ['123456'] } : { headerType: v.headerType, headerText: v.headerText ?? '', body: v.body ?? '', footer: v.footer ?? '', buttons: v.buttons ?? [], examples: (v.examples ?? []).map((e) => e?.value ?? '') }
  return (
    <>
      <PageHeader title={<span className="flex items-center gap-2"><Button variant="ghost" size="icon-sm" asChild><Link href="/templates" aria-label="Back to templates"><ArrowLeft /></Link></Button>{existing ? 'Edit template' : 'Create template'}</span>}>
        <Button variant="outline" disabled={pending} onClick={() => void saveDraft()}>Save Draft</Button>
        <Button variant="brand" loading={pending} onClick={() => void submit()}>Submit to Meta</Button>
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <ol className="flex gap-1 border-b px-3 py-2.5">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => (i < step ? setStep(i) : i === step + 1 && void next())} className={cn('flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-muted-foreground', i === step && 'bg-muted font-medium text-foreground')}>
                  <span className={cn('flex size-5 items-center justify-center rounded-full border text-[11px]', i < step && 'border-transparent bg-success text-success-foreground')}>{i < step ? <Check className="size-3" strokeWidth={3} /> : i + 1}</span>{s.title}
                </button>
              </li>
            ))}
          </ol>
          <form className="grid gap-5 p-5" onSubmit={(e) => { e.preventDefault(); if (step < 2) void next() }} noValidate>
            {step === 0 && <>
              <Field label="Template name" error={errors.name?.message} hint="For example, spring_offer">
                <Input autoFocus {...register('name', { onChange: (e) => setValue('name', e.target.value.toLowerCase().replace(/[\s-]+/g, '_')) })} />
              </Field>
              <Controller control={control} name="category" render={({ field }) => (
                <div className="grid gap-1.5"><p className="text-[13px] font-medium">Category</p>
                  <RadioCards value={field.value} onValueChange={field.onChange} className="sm:grid-cols-3" aria-label="Category">
                    <RadioCard value="marketing" title="Marketing" hint="Offers and news" />
                    <RadioCard value="utility" title="Utility" hint="Orders and updates" />
                    <RadioCard value="authentication" title="Authentication" hint="Login codes" />
                  </RadioCards>
                </div>
              )} />
              <Controller control={control} name="language" render={({ field }) => <Field label="Language"><SimpleSelect value={field.value} onChange={field.onChange} options={LANGUAGES} /></Field>} />
            </>}
            {step === 1 && login && <Notice>Meta writes the text for login codes, so there is nothing to fill in. Your code goes in the message, with a button to copy it.</Notice>}
            {step === 1 && !login && <>
              <Controller control={control} name="headerType" render={({ field }) => (
                <Field label="Header">
                  <SimpleSelect value={field.value} onChange={(x) => { field.onChange(x); setValue('headerMedia', ''); form.clearErrors('headerMedia') }} options={[{ value: 'none', label: 'None' }, { value: 'text', label: 'Text' }, { value: 'image', label: 'Image' }, { value: 'video', label: 'Video' }, { value: 'document', label: 'Document' }]} />
                </Field>
              )} />
              {v.headerType === 'text' && <Field label="Header text" error={errors.headerText?.message}><Input {...register('headerText')} /></Field>}
              {isMedia(v.headerType) && (
                <Controller control={control} name="headerMedia" render={({ field }) => {
                  const kind = v.headerType as keyof typeof ACCEPT
                  const files = media.filter((m) => m.kind === kind)
                  return (
                    <Field label={`Example ${kind}`} error={errors.headerMedia?.message} hint="For Meta's review. You can choose another file when you send."
                      action={<><Button variant="ghost" size="sm" loading={uploading} onClick={() => picker.current?.click()}>{!uploading && <Upload />}Upload</Button>
                        <input ref={picker} type="file" accept={ACCEPT[kind]} className="hidden" onChange={(e) => { void upload([...(e.target.files ?? [])], (m) => setValue('headerMedia', m.id, { shouldValidate: true })); e.target.value = '' }} /></>}>
                      <SimpleSelect value={field.value} onChange={(x) => { field.onChange(x); form.clearErrors('headerMedia') }} placeholder={files.length ? 'Choose from Media Library' : `Upload ${kind === 'image' ? 'an' : 'a'} ${kind} first`} options={files.map((m) => ({ value: m.id, label: m.name }))} />
                    </Field>
                  )
                }} />
              )}
              <div>
                <Field label="Message" error={errors.body?.message} hint={`${(v.body ?? '').length} / 1,024`} action={
                  <span className="flex">
                    <Button variant="ghost" size="icon-sm" aria-label="Bold" onClick={() => wrap('*')}><Bold /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Italic" onClick={() => wrap('_')}><Italic /></Button>
                    <Button variant="ghost" size="sm" onClick={() => wrap(`{{${vars + 1}}}`, '')}><Variable />Add variable</Button>
                  </span>
                }>
                  <Textarea rows={6} {...bodyField} ref={(el) => { bodyField.ref(el); body.current = el }} />
                </Field>
              </div>
              {vars > 0 && (
                <div className="grid gap-3 rounded-lg bg-muted/60 p-4 sm:grid-cols-2">
                  {Array.from({ length: vars }, (_, i) => <Field key={i} label={`Example for {{${i + 1}}}`} error={errors.examples?.[i]?.value?.message}><Input {...register(`examples.${i}.value`)} /></Field>)}
                </div>
              )}
              <Field label="Footer" optional error={errors.footer?.message}><Input placeholder="Reply STOP to opt out" {...register('footer')} /></Field>
            </>}
            {step === 2 && login && <Notice>Meta adds the “Copy code” button for you.</Notice>}
            {step === 2 && !login && <>
              {buttons.fields.map((f, i) => (
                <div key={f.id} className="grid items-start gap-3 rounded-lg border p-4 sm:grid-cols-[9rem_1fr_1fr_auto]">
                  <Controller control={control} name={`buttons.${i}.type`} render={({ field }) => <Field label="Type"><SimpleSelect value={field.value} onChange={field.onChange} options={[{ value: 'quick_reply', label: 'Quick reply' }, { value: 'url', label: 'Open link' }, { value: 'phone', label: 'Call' }]} /></Field>} />
                  <Field label="Text" error={errors.buttons?.[i]?.text?.message}><Input {...register(`buttons.${i}.text`)} /></Field>
                  {v.buttons?.[i]?.type === 'quick_reply' ? <span className="hidden sm:block" /> : <Field label={v.buttons?.[i]?.type === 'phone' ? 'Phone number' : 'Link'} error={errors.buttons?.[i]?.value?.message}><Input placeholder={v.buttons?.[i]?.type === 'phone' ? '+44 7700 900123' : 'https://'} {...register(`buttons.${i}.value`)} /></Field>}
                  <Button variant="ghost" size="icon" className="sm:mt-6.5" aria-label="Remove button" onClick={() => buttons.remove(i)}><Trash2 /></Button>
                </div>
              ))}
              {!buttons.fields.length && <p className="text-[13px] text-muted-foreground">Buttons are optional. They let customers reply, open a link or call with one tap.</p>}
              <Button variant="outline" className="justify-self-start" disabled={buttons.fields.length >= 10} onClick={() => buttons.append({ type: 'quick_reply', text: '', value: '' })}><Plus />Add button</Button>
            </>}
            <div className="flex justify-between border-t pt-4">
              <Button variant="ghost" className={step === 0 ? 'invisible' : ''} onClick={() => setStep(step - 1)}>Back</Button>
              {step < 2 && <Button type="submit">Continue</Button>}
            </div>
          </form>
        </Card>
        <div className="lg:sticky lg:top-20">
          <p className="mb-2 text-[13px] font-medium">Preview</p>
          <WhatsAppPreview className="min-h-80" template={shown} />
        </div>
      </div>
    </>
  )
}
