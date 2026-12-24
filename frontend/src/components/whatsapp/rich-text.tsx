import { Fragment } from 'react'

const TOKEN = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|\{\{\d+\}\})/g

/** WhatsApp formatting: *bold*, _italic_, ~strike~ and {{1}} placeholders. */
export const RichText = ({ text }: { text: string }) => (
  <span className="break-words whitespace-pre-wrap">
    {text.split(TOKEN).map((part, i) => {
      if (/^\*[^*]+\*$/.test(part)) return <strong key={i} className="font-semibold">{part.slice(1, -1)}</strong>
      if (/^_[^_]+_$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>
      if (/^~[^~]+~$/.test(part)) return <s key={i}>{part.slice(1, -1)}</s>
      if (/^\{\{\d+\}\}$/.test(part)) return <span key={i} className="rounded bg-black/8 px-1 dark:bg-white/12">{part}</span>
      return <Fragment key={i}>{part}</Fragment>
    })}
  </span>
)
