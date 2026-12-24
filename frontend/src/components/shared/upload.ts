import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import type { MediaItem } from '@/types'

/** What WhatsApp accepts. The server checks the file itself. */
export const ACCEPT = { image: '.jpg,.jpeg,.png', video: '.mp4,.3gp', document: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt', audio: '.mp3,.m4a,.aac,.amr,.ogg' }
export const ACCEPT_ALL = Object.values(ACCEPT).join(',')

export function useUpload() {
  const { pending, run } = useAction()
  const upload = async (files: Iterable<File>, done?: (item: MediaItem) => void) => {
    for (const file of files) {
      const body = new FormData()
      body.set('file', file)
      await run(() => api.post<MediaItem>('media', body), { refresh: ['media'], success: `${file.name} uploaded`, done })
    }
  }
  return { pending, upload }
}
