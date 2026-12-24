'use client'
import { Link2Off } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AuthForm } from '@/components/auth/auth-form'
import { EmptyState } from '@/components/shared/page'
import { Button } from '@/components/ui/button'

/** Used by both invites and password resets. */
export default function SetPassword() {
  const params = useSearchParams()
  const uid = params.get('uid'), token = params.get('token')
  if (!uid || !token) return <EmptyState icon={Link2Off} title="This link is not complete" hint="Open the link from your email again." className="p-2" action={<Button asChild><Link href="/forgot-password">Get a new link</Link></Button>} />
  return <AuthForm title="Choose a password" path="auth/set-password" fields={['newPassword']} submit="Save and sign in" extra={{ uid, token }} />
}
