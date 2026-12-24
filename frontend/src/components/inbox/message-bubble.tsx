'use client'
import { Check, CheckCheck, CircleAlert, Clock, FileText } from 'lucide-react'
import { Tooltip } from '@/components/ui/controls'
import { RichText } from '@/components/whatsapp/rich-text'
import { fileSize, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Message } from '@/types'

export function Ticks({ message: { status, error } }: { message: Message }) {
  if (status === 'failed') return (
    <Tooltip label={error || 'Not delivered'}><span tabIndex={0} className="inline-flex items-center gap-1 text-danger-foreground"><CircleAlert className="size-3.5" />Failed</span></Tooltip>
  )
  if (status === 'queued' || status === 'sending') return <Clock className="size-3" aria-label="Sending" />
  const Icon = status === 'sent' ? Check : CheckCheck
  return <Icon className={cn('size-3.5', status === 'read' && 'text-[#1c8fd1] dark:text-[#53bdeb]')} aria-label={status[0]!.toUpperCase() + status.slice(1)} />
}

export function MessageBubble({ message: m }: { message: Message }) {
  const out = m.direction === 'out', file = m.media
  return (
    <div className={cn('flex', out && 'justify-end')}>
      <div className={cn('max-w-[min(85%,28rem)] rounded-lg p-1 text-[13.5px] leading-snug text-chat-ink shadow-sm', out ? 'rounded-tr-none bg-chat-out' : 'rounded-tl-none bg-chat-in')}>
        {file?.kind === 'image' && <a href={file.url} target="_blank" rel="noreferrer"><img src={file.url} alt={file.name} className="h-44 w-64 max-w-full rounded-md object-cover" /></a>}
        {file?.kind === 'video' && <video src={file.url} controls preload="metadata" className="max-h-60 w-64 max-w-full rounded-md bg-black" />}
        {file?.kind === 'audio' && <audio src={file.url} controls preload="metadata" className="w-64 max-w-full" />}
        {file?.kind === 'document' && (
          <a href={`${file.url}?download=1`} download={file.name} className="flex w-60 max-w-full items-center gap-3 rounded-md bg-black/5 p-2.5 dark:bg-white/8">
            <FileText className="size-6 shrink-0 opacity-60" strokeWidth={1.5} />
            <span className="min-w-0"><span className="block truncate">{file.name}</span><span className="text-xs text-chat-meta">{fileSize(file.size)}</span></span>
          </a>
        )}
        {!file && ['image', 'video', 'audio', 'document'].includes(m.type) && <p className="px-2 pt-1 text-chat-meta">Loading {m.type}</p>}
        <div className="px-2 pt-0.5 pb-0.5">
          {m.text && <RichText text={m.text} />}
          <span className="float-right mt-1 ml-3 flex items-center gap-1 text-[11px] text-chat-meta">{time(m.createdAt)}{out && <Ticks message={m} />}</span>
        </div>
      </div>
    </div>
  )
}
