'use client'
import { useParams } from 'next/navigation'
import { TemplateBuilder } from '@/components/templates/builder'

export default function EditTemplate() { return <TemplateBuilder id={useParams<{ id: string }>().id} /> }
