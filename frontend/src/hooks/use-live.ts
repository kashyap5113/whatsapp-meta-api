import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

/** Listens for changes and refreshes what is on screen. The server only sends topic names and ids. */
export function useLive() {
  const client = useQueryClient()
  useEffect(() => {
    let socket: WebSocket, retry: ReturnType<typeof setTimeout>, flush: ReturnType<typeof setTimeout> | null = null
    let wait = 1000, closed = false, dropped = false
    const changed = new Set<string>()

    const mark = (key: string) => {
      changed.add(key)
      // A campaign can change thousands of rows a minute, so updates are grouped.
      flush ??= setTimeout(() => {
        flush = null
        for (const k of changed) void client.invalidateQueries({ queryKey: k.split('/') })
        changed.clear()
      }, 500)
    }
    const open = () => {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/`)
      socket.onopen = () => {
        wait = 1000
        if (dropped) void client.invalidateQueries() // catch up on what was missed
        dropped = false
      }
      socket.onmessage = (e) => {
        const { topics, conversation } = JSON.parse(e.data) as { topics: string[]; conversation?: string }
        topics.forEach((t) => mark(t === 'messages' && conversation ? `messages/${conversation}` : t))
      }
      socket.onclose = () => {
        if (closed) return
        dropped = true
        retry = setTimeout(open, wait)
        wait = Math.min(wait * 2, 30_000)
      }
    }
    open()
    return () => { closed = true; clearTimeout(retry); if (flush) clearTimeout(flush); socket.close() }
  }, [client])
}
