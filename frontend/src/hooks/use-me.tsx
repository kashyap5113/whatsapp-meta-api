'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import { useAccounts } from '@/lib/queries'
import type { Me, Permission } from '@/types'

const Context = createContext<Me | null>(null)
export const MeProvider = Context.Provider
export function useMe() {
  const me = useContext(Context)
  if (!me) throw new Error('useMe needs a signed-in page')
  return me
}
export const useCan = () => {
  const { permissions } = useMe()
  return (p: Permission) => permissions.includes(p)
}

/** The account messages are sent from. Connected only when Meta still accepts it. */
export function useConnection() {
  const { data = [], isPending, isError, error, refetch } = useAccounts()
  const current = data.find((a) => a.isDefault) ?? data[0]
  const status = isPending ? 'checking' : isError || current?.error ? 'error' : current ? 'connected' : 'disconnected'
  return { accounts: data, current, status, error: current?.error || error?.message, refetch } as const
}

export function useDebounced<T>(value: T, ms = 250) {
  const [slow, setSlow] = useState(value)
  useEffect(() => { const t = setTimeout(() => setSlow(value), ms); return () => clearTimeout(t) }, [value, ms])
  return slow
}
