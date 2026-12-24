'use client'
import { AudioLines, Download, FileText, Image as ImageIcon, Trash2, Upload, Video } from 'lucide-react'
import { useRef, useState } from 'react'
import { confirm } from '@/components/shared/confirm'
import { SearchInput } from '@/components/shared/filters'
import { DetailRow, EmptyState, Loaded, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ACCEPT_ALL, useUpload } from '@/components/shared/upload'
import { useAction } from '@/hooks/use-action'
import { useCan } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { date, fileSize } from '@/lib/format'
import { useMedia } from '@/lib/queries'
import type { MediaItem } from '@/types'

const ICON = { image: ImageIcon, video: Video, audio: AudioLines, document: FileText }

function Thumb({ item, className }: { item: MediaItem; className: string }) {
  const Icon = ICON[item.kind]
  return item.kind === 'image' ? <img src={item.url} alt="" className={`${className} object-cover`} /> : <span className={`${className} flex items-center justify-center bg-muted`}><Icon className="size-7 text-subtle" strokeWidth={1.5} /></span>
}

export default function Media() {
  const query_ = useMedia()
  const media = query_.data ?? []
  const canEdit = useCan()('templates')
  const { pending, upload } = useUpload()
  const { run } = useAction()
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const open = media.find((m) => m.id === openId)
  const list = media.filter((m) => m.name.toLowerCase().includes(query.trim().toLowerCase()) && (kind === 'all' || m.kind === kind))

  const del = async (m: MediaItem) => {
    if (!(await confirm({ title: `Delete ${m.name}?`, description: 'This cannot be undone.', confirmLabel: 'Delete', destructive: true }))) return
    await run(() => api.del(`media/${m.id}`), { refresh: ['media'], success: 'File deleted', done: () => setOpenId(null) })
  }
  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (canEdit) void upload([...e.dataTransfer.files]) }}>
      <PageHeader title="Media library">{canEdit && <Button variant="brand" loading={pending} onClick={() => input.current?.click()}>{!pending && <Upload />}Upload</Button>}</PageHeader>
      <input ref={input} type="file" multiple accept={ACCEPT_ALL} className="hidden" onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = '' }} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={kind} onValueChange={setKind}><TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="image">Images</TabsTrigger><TabsTrigger value="video">Videos</TabsTrigger><TabsTrigger value="document">Documents</TabsTrigger></TabsList></Tabs>
        <SearchInput value={query} onChange={setQuery} placeholder="Search files" />
      </div>
      <Loaded query={query_}>{() => list.length ? (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {list.map((m) => (
            <li key={m.id}>
              <button onClick={() => setOpenId(m.id)} className="w-full overflow-hidden rounded-xl border bg-card text-left shadow-card transition-colors hover:border-subtle/60">
                <Thumb item={m} className="aspect-[4/3] w-full" />
                <span className="block border-t px-3.5 py-2.5"><span className="block truncate text-[13px] font-medium">{m.name}</span><span className="text-xs text-muted-foreground">{fileSize(m.size)}</span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <Card><EmptyState icon={ImageIcon} title={media.length ? 'No matching files' : 'No files yet'} hint={media.length ? undefined : 'Add images, videos and documents to use in messages.'} action={media.length ? <Button variant="outline" onClick={() => { setQuery(''); setKind('all') }}>Clear filters</Button> : canEdit && <Button onClick={() => input.current?.click()}>Upload</Button>} /></Card>}</Loaded>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent className="max-w-lg">
          {open && <>
            <DialogHeader title={<span className="break-all">{open.name}</span>} />
            <DialogBody>
              {open.kind === 'video' ? <video src={open.url} controls className="max-h-80 w-full rounded-lg bg-black" /> : open.kind === 'audio' ? <audio src={open.url} controls className="w-full" /> : <Thumb item={open} className="aspect-[3/2] w-full rounded-lg" />}
              <dl className="mt-2 divide-y"><DetailRow label="Size">{fileSize(open.size)}</DetailRow><DetailRow label="Added">{date(open.createdAt)}</DetailRow></dl>
            </DialogBody>
            <DialogFooter>
              {canEdit && <Button variant="outline" className="text-danger-foreground" onClick={() => void del(open)}><Trash2 />Delete</Button>}
              <Button asChild><a href={`${open.url}?download=1`} download={open.name}><Download />Download</a></Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  )
}
