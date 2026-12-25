'use client'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { motion } from 'motion/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/controls'
import { useCan } from '@/hooks/use-me'
import { useUnread } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'
import { isActive, NAV } from './nav'

export const Logo = ({ className }: { className?: string }) => <img src="/favicon.svg" alt="" className={cn('size-7 rounded-lg dark:ring-1 dark:ring-white/15', className)} />

export function SidebarNav({ collapsed = false, onNavigate, id = 'side' }: { collapsed?: boolean; onNavigate?: () => void; id?: string }) {
  const can = useCan()
  const path = usePathname()
  const unread = useUnread(can('inbox')).data?.count ?? 0
  return (
    <>
      <div className={cn('flex h-14 shrink-0 items-center gap-2.5 px-4', collapsed && 'justify-center px-0')}>
        <Logo />{!collapsed && <span className="text-[15px] font-medium tracking-[-0.01em]">SkyERP</span>}
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2.5 pb-4">
        {NAV.map(({ group, items }) => {
          const shown = items.filter((i) => !i.need || can(i.need))
          return shown.length > 0 && (
            <div key={group} className="mt-4 first:mt-1">
              {collapsed ? <div className="mx-2 mb-2 h-px bg-border" /> : <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{group}</p>}
              {shown.map(({ to, label, icon: Icon }) => {
                const active = isActive(to, path)
                return (
                  <Tooltip key={to} label={label} side="right" disabled={!collapsed}>
                    <Link href={to} onClick={onNavigate} aria-label={collapsed ? label : undefined} aria-current={active ? 'page' : undefined}
                      className={cn('relative mb-0.5 flex h-9.5 items-center gap-2.5 rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground', active ? 'font-medium text-white hover:text-white' : 'hover:bg-muted', collapsed && 'justify-center px-0')}>
                      {active && <motion.span layoutId={`${id}-active`} className="absolute inset-0 rounded-lg bg-linear-to-r from-[#0f7a3d] to-[#0c6b5f] shadow-sm" />}
                      <span className={cn('relative flex size-6.5 shrink-0 items-center justify-center rounded-md', active ? 'bg-white/15 text-white' : 'bg-muted text-subtle')}><Icon className="size-3.5" strokeWidth={2} /></span>
                      {!collapsed && <span className="relative truncate">{label}</span>}
                      {!collapsed && to === '/inbox' && unread > 0 && (
                        <span className="relative ml-auto rounded-full bg-brand px-1.5 text-[11px] leading-4.5 font-medium text-brand-foreground tabular-nums">{unread}<span className="sr-only"> unread</span></span>
                      )}
                    </Link>
                  </Tooltip>
                )
              })}
            </div>
          )
        })}
      </nav>
    </>
  )
}

export function Sidebar() {
  const { collapsed, toggleSidebar } = useUi()
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose
  return (
    <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-card transition-[width] duration-200 lg:flex', collapsed ? 'w-16' : 'w-58')}>
      <SidebarNav collapsed={collapsed} />
      <div className={cn('border-t p-2.5', collapsed && 'flex justify-center')}>
        <Button variant="ghost" size={collapsed ? 'icon' : 'default'} className={collapsed ? '' : 'w-full justify-start px-2.5 font-normal'} onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : undefined}>
          <Icon strokeWidth={1.75} />{!collapsed && 'Collapse'}
        </Button>
      </div>
    </aside>
  )
}
