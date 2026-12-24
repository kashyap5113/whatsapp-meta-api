'use client'
import { MailCheck } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { AuthForm } from '@/components/auth/auth-form'
import { EmptyState } from '@/components/shared/page'
import { Button } from '@/components/ui/button'

export default function ForgotPassword() {
  const [sent, setSent] = useState(false)
  if (sent) return <EmptyState icon={MailCheck} title="Check your email" hint="If that address has an account, a reset link is on its way." className="p-2" action={<Button variant="outline" asChild><Link href="/login">Back to sign in</Link></Button>} />
  return <AuthForm title="Reset your password" hint="We will email you a link." path="auth/forgot-password" fields={['email']} submit="Send link" onDone={() => setSent(true)} footer={<Link className="underline underline-offset-4" href="/login">Back to sign in</Link>} />
}
