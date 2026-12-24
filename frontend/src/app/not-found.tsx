'use client'
import { Compass } from 'lucide-react'
import Link from 'next/link'
import { EmptyState } from '@/components/shared/page'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return <EmptyState icon={Compass} title="Page not found" className="min-h-[70vh]" action={<Button asChild><Link href="/">Go to Overview</Link></Button>} />
}
