'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Field } from '@/components/shared/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { showErrors, useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { useSession } from '@/lib/queries'
import type { Me } from '@/types'

const FIELDS = {
  name: { label: 'Your name', type: 'text', auto: 'name', rule: z.string().trim().min(1, 'Enter your name') },
  businessName: { label: 'Business name', type: 'text', auto: 'organization', rule: z.string().trim().min(1, 'Enter your business name') },
  email: { label: 'Email', type: 'email', auto: 'username', rule: z.email('Enter a valid email') },
  login: { label: 'Email or username', type: 'text', auto: 'username', rule: z.string().trim().min(1, 'Enter your email or username') },
  password: { label: 'Password', type: 'password', auto: 'current-password', rule: z.string().min(1, 'Enter your password') },
  newPassword: { label: 'New password', type: 'password', auto: 'new-password', rule: z.string().min(10, 'Use at least 10 characters') },
} as const
type Name = keyof typeof FIELDS

/** Only paths inside this app, so a crafted link cannot send people elsewhere. */
const safeNext = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : '/')

interface Props { title: string; hint?: string; path: string; fields: Name[]; submit: string; extra?: Record<string, string>; footer?: ReactNode; onDone?: () => void }

/** Every sign-in form: the same fields, errors and redirect. `newPassword` is sent as `password`. */
export function AuthForm({ title, hint, path, fields, submit, extra, footer, onDone }: Props) {
  const router = useRouter()
  const params = useSearchParams()
  const client = useQueryClient()
  const session = useSession() // also sets the CSRF cookie
  const { pending, run } = useAction()
  const schema = z.object(Object.fromEntries(fields.map((f) => [f, FIELDS[f].rule])))
  const form = useForm<Record<string, string>>({ resolver: zodResolver(schema) as never, defaultValues: Object.fromEntries(fields.map((f) => [f, ''])) })
  const next = safeNext(params.get('next'))
  const signedIn = !!session.data?.user
  useEffect(() => { if (signedIn && !onDone && !extra) router.replace(next) }, [signedIn, onDone, extra, next, router])

  const send = form.handleSubmit(({ newPassword, ...values }) => run(
    () => api.post<Me | undefined>(path, { ...values, ...extra, ...(newPassword !== undefined && { password: newPassword }) }),
    {
      done: (me) => { if (me) { client.clear(); client.setQueryData(['session'], me); router.replace(next) } else onDone?.() },
      failed: (e) => showErrors(form, e, fields.includes('newPassword') ? { password: 'newPassword' } : {}),
    },
  ))
  return (
    <form onSubmit={send} noValidate className="grid gap-4">
      <div><h1 className="text-base font-medium">{title}</h1>{hint && <p className="mt-1 text-[13px] text-muted-foreground">{hint}</p>}</div>
      {fields.map((f, i) => (
        <Field key={f} label={FIELDS[f].label} error={form.formState.errors[f]?.message as string | undefined} hint={f === 'newPassword' ? 'At least 10 characters' : undefined}>
          <Input autoFocus={i === 0} type={FIELDS[f].type} autoComplete={FIELDS[f].auto} {...form.register(f)} />
        </Field>
      ))}
      <Button type="submit" loading={pending} className="mt-1 w-full">{submit}</Button>
      {footer && <div className="text-center text-[13px] text-muted-foreground">{footer}</div>}
    </form>
  )
}
