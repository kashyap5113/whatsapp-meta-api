'use client'
import { useQueryClient } from '@tanstack/react-query'
import { Bell, ChevronsUpDown, LogOut, Menu, Moon, Plus, Settings, Smartphone, Sun } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { EmptyState } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/controls'
import { Dialog, DialogTrigger, SheetContent } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAction } from '@/hooks/use-action'
import { useCan, useConnection, useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { ago } from '@/lib/format'
import { useNotifications } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'
import { GlobalSearch } from './global-search'
import { SidebarNav } from './sidebar'

function AccountMenu() {
  const router = useRouter()
  const can = useCan()
  const { workspace } = useMe()
  const { accounts, current } = useConnection()
  const { run } = useAction()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-9 min-w-0 items-center gap-2 rounded-md px-2 text-[13px] font-medium hover:bg-muted">
        <span className="truncate">{current?.displayName ?? workspace.name}</span><ChevronsUpDown className="size-3.5 shrink-0 text-subtle" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>WhatsApp accounts</DropdownMenuLabel>
        {accounts.length ? accounts.map((a) => (
          <DropdownMenuItem key={a.id} disabled={!can('integrations')} onSelect={() => { if (a.id !== current?.id) void run(() => api.post(`accounts/${a.id}/default`), { refresh: ['accounts'], success: `Now sending from ${a.displayName}` }) }} className={a.id === current?.id ? 'font-medium' : ''}>
            <Smartphone /><span className="min-w-0 truncate">{a.displayName}</span><span className="ml-auto text-xs text-muted-foreground">{a.phone}</span>
          </DropdownMenuItem>
        )) : <p className="px-2.5 pb-2 text-[13px]">None connected</p>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push('/accounts')}><Plus />Connect account</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ConnectionStatus() {
  const { status } = useConnection()
  const [dot, label] = {
    connected: ['bg-brand', 'Connected'], checking: ['bg-chart-delivered animate-pulse', 'Checking'],
    disconnected: ['bg-subtle', 'Not connected'], error: ['bg-chart-failed', 'Connection error'],
  }[status]
  return (
    <Link href="/accounts" aria-label={`WhatsApp: ${label}`} className="flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-subtle/60 hover:text-foreground">
      <span className={cn('size-2 rounded-full', dot)} /><span className="hidden sm:inline">{label}</span>
    </Link>
  )
}

function Notifications() {
  const { data: list = [] } = useNotifications()
  const { run } = useAction()
  const unread = list.filter((n) => !n.read).length
  const read = (id?: string) => void run(() => api.post('notifications/read', id ? { id } : {}), { refresh: ['notifications'] })
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
          <Bell />{unread > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-chart-failed ring-2 ring-background" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <div className="flex h-11 items-center justify-between border-b px-4">
          <p className="text-[13px] font-medium">Notifications</p>
          {unread > 0 && <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => read()}>Mark all read</button>}
        </div>
        {list.length ? (
          <ul className="max-h-80 overflow-y-auto p-1">
            {list.map((n) => (
              <li key={n.id}>
                <PopoverClose asChild>
                  <Link href={n.href} onClick={() => { if (!n.read) read(n.id) }} className="flex items-start gap-2.5 rounded-md px-3 py-2.5 hover:bg-muted">
                    <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} />
                    <span className="min-w-0"><span className="block text-[13px]">{n.title}</span><span className="text-xs text-muted-foreground">{ago(n.createdAt)}</span></span>
                  </Link>
                </PopoverClose>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={Bell} title="All caught up" className="py-10" />}
      </PopoverContent>
    </Popover>
  )
}

function UserMenu() {
  const { user } = useMe()
  const router = useRouter()
  const client = useQueryClient()
  const { theme, setTheme } = useUi()
  const { run } = useAction()
  const signOut = () => run(() => api.post('auth/logout'), { done: () => { client.clear(); router.replace('/login') } })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full" aria-label="User menu"><Avatar name={user.name} /></DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <div className="px-2.5 py-2"><p className="text-[13px] font-medium">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p></div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push('/settings')}><Settings />Settings</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? 'Light mode' : 'Dark mode'}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}><LogOut />Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Header() {
  const [open, setOpen] = useState(false)
  const { workspace } = useMe()
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:px-5">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><Menu /></Button></DialogTrigger>
        <SheetContent side="left" title="Menu" className="w-64"><SidebarNav id="menu" onNavigate={() => setOpen(false)} /></SheetContent>
      </Dialog>
      <AccountMenu />
      <ConnectionStatus />
      {workspace.isDemo && (
        <Popover>
          <PopoverTrigger className="h-7 shrink-0 rounded-full border border-dashed border-subtle/60 px-2.5 text-xs text-muted-foreground hover:text-foreground"><span className="hidden md:inline">Sample data</span><span className="md:hidden">Sample</span></PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-4 text-[13px]">
            <p className="font-medium">You are viewing sample data</p>
            <p className="mt-1 text-muted-foreground">Contacts, results and template statuses are examples. None of it came from Meta.</p>
          </PopoverContent>
        </Popover>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2"><GlobalSearch /><Notifications /><UserMenu /></div>
    </header>
  )
}
