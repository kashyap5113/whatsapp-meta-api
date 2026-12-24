'use client'
import { FileQuestion } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { FlowBuilder } from '@/components/automations/builder'
import { EmptyState, Loaded } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { useAutomations } from '@/lib/queries'

export default function EditRule() {
  const { id } = useParams<{ id: string }>()
  return (
    <Loaded query={useAutomations()}>{(all) => {
      const rule = all.find((a) => a.id === id)
      return rule ? <FlowBuilder key={id} existing={rule} /> : <EmptyState icon={FileQuestion} title="Rule not found" action={<Button asChild><Link href="/automations">Back to automations</Link></Button>} />
    }}</Loaded>
  )
}
