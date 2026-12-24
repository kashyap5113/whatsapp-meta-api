'use client'
import { MessageSquare } from 'lucide-react'
import Link from 'next/link'
import { EmptyState } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { useConnection } from '@/hooks/use-me'

export default function Inbox() {
  const { status } = useConnection()
  const off = status === 'disconnected'
  return <div className="hidden flex-1 items-center justify-center md:flex"><EmptyState icon={MessageSquare} title="Choose a conversation" hint={off ? 'New messages arrive here once WhatsApp is connected.' : undefined} action={off && <Button asChild><Link href="/accounts">Connect WhatsApp</Link></Button>} /></div>
}
