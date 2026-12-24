'use client'
import { Checkbox } from '@/components/ui/controls'
import { useAction } from '@/hooks/use-action'
import { useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import type { Permission, Role } from '@/types'

export const ROLES: Role[] = ['Super Admin', 'Admin', 'Campaign Manager', 'Support Agent', 'Viewer']
const PERMISSIONS: Array<[Permission, string]> = [
  ['inbox', 'Reply in Inbox'], ['contacts', 'Manage contacts'], ['campaigns', 'Manage campaigns'], ['templates', 'Manage templates'],
  ['automations', 'Manage automations'], ['analytics', 'View analytics'], ['team', 'Manage team'], ['integrations', 'Manage integrations'],
]

export function PermissionsMatrix() {
  const { user, workspace: { permissions } } = useMe()
  const { pending, run } = useAction()
  const toggle = (role: Role, p: Permission) => {
    const now = permissions[role]
    void run(() => api.put('permissions', { role, permissions: now.includes(p) ? now.filter((x) => x !== p) : [...now, p] }), { refresh: ['session'], success: `${role} updated` })
  }
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead><tr className="border-b text-xs text-muted-foreground"><th className="px-5 py-3 text-left font-medium">Permission</th>{ROLES.map((r) => <th key={r} className="px-3 py-3 font-medium whitespace-nowrap">{r}</th>)}</tr></thead>
        <tbody>
          {PERMISSIONS.map(([p, label]) => (
            <tr key={p} className="border-b last:border-0">
              <th scope="row" className="px-5 py-3 text-left font-normal whitespace-nowrap">{label}</th>
              {ROLES.map((r) => <td key={r} className="px-3 py-3 text-center"><Checkbox aria-label={`${r}: ${label}`} disabled={pending || r === 'Super Admin' || user.role !== 'Super Admin'} checked={r === 'Super Admin' || !!permissions[r]?.includes(p)} onCheckedChange={() => toggle(r, p)} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
