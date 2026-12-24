'use client'
import Link from 'next/link'
import { AuthForm } from '@/components/auth/auth-form'

export default function Register() {
  return <AuthForm title="Create your account" path="auth/register" fields={['name', 'businessName', 'email', 'newPassword']} submit="Create account" footer={<>Have an account? <Link className="text-foreground underline decoration-input underline-offset-4" href="/login">Sign in</Link></>} />
}
