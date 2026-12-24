'use client'
import Link from 'next/link'
import { AuthForm } from '@/components/auth/auth-form'
import { useSession } from '@/lib/queries'

export default function Login() {
  const { data } = useSession()
  const link = 'text-foreground underline decoration-input underline-offset-4 hover:decoration-foreground'
  return <AuthForm title="Sign in" path="auth/login" fields={['email', 'password']} submit="Sign in" footer={
    <span className="flex flex-wrap justify-center gap-x-4 gap-y-1"><Link className={link} href="/forgot-password">Forgot password?</Link>{data?.user === null && data.allowSignup && <Link className={link} href="/register">Create an account</Link>}</span>
  } />
}
