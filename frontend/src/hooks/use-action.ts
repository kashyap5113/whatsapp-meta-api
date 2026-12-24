import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError, firstMessage } from '@/lib/api'

interface Options<T> {
  /** Query keys to refresh. */
  refresh?: string[]
  success?: string
  done?: (result: T) => void
  /** Handle the error yourself: return true if you did. */
  failed?: (e: ApiError) => boolean | void
}

/** Runs a change on the server with a pending state, and reports failures plainly. */
export function useAction() {
  const client = useQueryClient()
  const router = useRouter()
  const { isPending, mutateAsync } = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn() })
  const run = async <T,>(fn: () => Promise<T>, { refresh = [], success, done, failed }: Options<T> = {}): Promise<boolean> => {
    try {
      const result = (await mutateAsync(fn)) as T
      refresh.forEach((key) => void client.invalidateQueries({ queryKey: [key] }))
      if (success) toast.success(success)
      done?.(result)
      return true
    } catch (e) {
      if (e instanceof ApiError) {
        if (failed?.(e)) return false
        if (e.status === 401) void client.invalidateQueries({ queryKey: ['session'] })
        if (e.code === 'not_connected') toast.error('No WhatsApp account connected', { description: 'Nothing was sent.', action: { label: 'Connect', onClick: () => router.push('/accounts') } })
        else toast.error(firstMessage(e.fields) ?? e.message)
      } else toast.error(e instanceof Error ? e.message : 'Something went wrong')
      return false
    }
  }
  return { pending: isPending, run }
}

/** Shows server-side field errors on the form. Returns true if every error found a field. */
export function showErrors<T extends FieldValues>(form: UseFormReturn<T>, e: ApiError, names: Record<string, string> = {}) {
  const known = form.getValues()
  let all = true, any = false
  for (const [key, value] of Object.entries(e.fields)) {
    const name = names[key] ?? key
    if (!(name in known)) { all = false; continue }
    form.setError(name as Path<T>, { message: firstMessage(value) ?? e.message })
    any = true
  }
  return any && all
}
