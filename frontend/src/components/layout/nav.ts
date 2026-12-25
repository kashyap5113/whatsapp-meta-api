import { BookUser, CalendarClock, ChartNoAxesColumn, Code, FileText, Image, Inbox, LayoutGrid, LifeBuoy, Megaphone, Settings, Smartphone, Users, UsersRound, Workflow, type LucideIcon } from 'lucide-react'
import type { Permission } from '@/types'

export interface NavItem { to: string; label: string; icon: LucideIcon; need?: Permission }
export const NAV: Array<{ group: string; items: NavItem[] }> = [
  { group: 'Main', items: [
    { to: '/', label: 'Overview', icon: LayoutGrid },
    { to: '/inbox', label: 'Inbox', icon: Inbox, need: 'inbox' },
    { to: '/contacts', label: 'Contacts', icon: Users, need: 'contacts' },
    { to: '/groups', label: 'Groups', icon: BookUser, need: 'contacts' },
    { to: '/campaigns', label: 'Campaigns', icon: Megaphone, need: 'campaigns' },
    { to: '/templates', label: 'Templates', icon: FileText, need: 'templates' },
    { to: '/automations', label: 'Automations', icon: Workflow, need: 'automations' },
    { to: '/scheduled', label: 'Scheduled', icon: CalendarClock, need: 'campaigns' },
  ] },
  { group: 'Management', items: [
    { to: '/analytics', label: 'Analytics', icon: ChartNoAxesColumn, need: 'analytics' },
    { to: '/media', label: 'Media Library', icon: Image },
    { to: '/team', label: 'Team Members', icon: UsersRound },
  ] },
  { group: 'Integrations', items: [
    { to: '/accounts', label: 'WhatsApp Accounts', icon: Smartphone },
    { to: '/developers', label: 'API & Webhooks', icon: Code, need: 'integrations' },
  ] },
  { group: 'System', items: [
    { to: '/settings', label: 'Settings', icon: Settings },
    { to: '/help', label: 'Help & Support', icon: LifeBuoy },
  ] },
]
const items = NAV.flatMap((g) => g.items)
export const isActive = (to: string, path: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`))
export const itemFor = (path: string) => items.find((i) => isActive(i.to, path))
