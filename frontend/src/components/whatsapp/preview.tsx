import { ExternalLink, FileText, Image, Phone, Reply, Video } from 'lucide-react'
import { fillVariables } from '@/lib/templates'
import { cn } from '@/lib/utils'
import type { Template } from '@/types'
import { RichText } from './rich-text'

const MEDIA = { image: Image, video: Video, document: FileText }
const BUTTON = { url: ExternalLink, phone: Phone, quick_reply: Reply }

export type PreviewTemplate = Pick<Template, 'headerType' | 'headerText' | 'body' | 'footer' | 'buttons' | 'examples'>

export function WhatsAppPreview({ template: t, values, className }: { template: PreviewTemplate; values?: string[]; className?: string }) {
  const Media = t.headerType !== 'none' && t.headerType !== 'text' ? MEDIA[t.headerType] : null
  return (
    <div className={cn('rounded-xl bg-chat-bg p-4 text-chat-ink', className)} aria-label="WhatsApp message preview">
      <div className="max-w-72 overflow-hidden rounded-lg rounded-tl-none bg-chat-in text-[13.5px] leading-snug shadow-sm">
        {Media && (
          <div className="m-1 flex h-32 items-center justify-center rounded-md bg-black/6 dark:bg-white/8">
            <Media className="size-7 opacity-45" strokeWidth={1.5} />
          </div>
        )}
        <div className="px-3 pt-2 pb-1.5">
          {t.headerType === 'text' && t.headerText && <p className="mb-1 font-semibold break-words">{t.headerText}</p>}
          {t.body ? <RichText text={fillVariables(t.body, values ?? t.examples)} /> : <span className="opacity-50">Your message appears here</span>}
          {t.footer && <p className="mt-1.5 text-xs break-words text-chat-meta">{t.footer}</p>}
          <p className="mt-0.5 text-right text-[11px] text-chat-meta">09:41</p>
        </div>
        {t.buttons.filter((b) => b.text).map((b, i) => {
          const Icon = BUTTON[b.type]
          return (
            <div key={i} className="flex items-center justify-center gap-2 border-t border-black/8 px-3 py-2 text-[13px] font-medium text-[#0070a8] dark:border-white/10 dark:text-[#6cc5f0]">
              <Icon className="size-3.5" />{b.text}
            </div>
          )
        })}
      </div>
    </div>
  )
}
