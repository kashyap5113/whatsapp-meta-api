import { Bot, CircleHelp, Clock, GitBranch, Hand, MessageSquareText, Tag, UserCheck, type LucideIcon } from 'lucide-react'
import type { ActionKind, Automation, ConditionKind, FlowData, FlowEdge, FlowNode, TeamMember, TriggerKind, WorkspaceSettings } from '@/types'

export const TRIGGERS: Record<TriggerKind, { label: string; icon: LucideIcon }> = {
  keyword: { label: 'Keyword', icon: MessageSquareText },
  faq: { label: 'Common question', icon: CircleHelp },
  welcome: { label: 'Welcome message', icon: Hand },
  business_hours: { label: 'Any message', icon: Clock },
  fallback: { label: 'No other match', icon: Bot },
}
export const CONDITIONS: Record<ConditionKind, { label: string; icon: LucideIcon }> = {
  in_hours: { label: 'During business hours', icon: Clock }, out_of_hours: { label: 'Outside business hours', icon: Clock }, has_tag: { label: 'Contact has tag', icon: Tag },
}
export const ACTIONS: Record<ActionKind, { label: string; icon: LucideIcon }> = {
  reply: { label: 'Send reply', icon: MessageSquareText }, assign: { label: 'Assign to', icon: UserCheck }, tag: { label: 'Add tag', icon: Tag },
}
export const TYPE_ICON = { trigger: MessageSquareText, condition: GitBranch, action: Bot }
export const usesKeywords = (kind: TriggerKind) => kind === 'keyword' || kind === 'faq'
export const triggerOf = (nodes: FlowNode[]) => nodes.find((n) => n.type === 'trigger') as Extract<FlowNode, { type: 'trigger' }>

export const blank = (type: FlowData['type']): FlowData => type === 'trigger' ? { type, data: { kind: 'keyword', keywords: [], match: 'exact' } }
  : type === 'condition' ? { type, data: { kind: 'in_hours', value: '' } } : { type, data: { kind: 'reply', value: '' } }

export interface Names { team: TeamMember[]; hours: WorkspaceSettings['messages'] }
/** A step in plain words. An empty `text` means it is not set up yet. */
export function describe(n: FlowData, { team, hours }: Names): { title: string; text: string; icon: LucideIcon } {
  if (n.type === 'trigger') {
    const { kind, keywords, match } = n.data
    const text = usesKeywords(kind) ? (keywords.length ? `Message ${match === 'exact' ? 'is' : 'contains'} ${keywords.map((k) => `“${k}”`).join(' or ')}` : '')
      : { welcome: 'First message from a customer', business_hours: 'Every message', fallback: 'No other rule matches' }[kind as 'welcome' | 'business_hours' | 'fallback']
    return { title: TRIGGERS[kind].label, text, icon: TRIGGERS[kind].icon }
  }
  if (n.type === 'condition') {
    const { kind, value } = n.data
    return { title: CONDITIONS[kind].label, text: kind === 'has_tag' ? value : `${hours.opensAt} to ${hours.closesAt}`, icon: CONDITIONS[kind].icon }
  }
  const { kind, value } = n.data
  return { title: ACTIONS[kind].label, text: kind === 'assign' ? (team.find((m) => m.id === value)?.name ?? '') : value, icon: ACTIONS[kind].icon }
}

/** Steps in the order they run, for the summary on the list page. */
export function steps(a: Pick<Automation, 'nodes' | 'edges'>) {
  const out: Array<FlowNode & { branch: 'yes' | 'no' | null }> = []
  const queue: Array<[string, 'yes' | 'no' | null]> = [[triggerOf(a.nodes).id, null]]
  const seen = new Set<string>()
  while (queue.length) {
    const [id, branch] = queue.shift()!
    const node = a.nodes.find((n) => n.id === id)
    if (!node || seen.has(id)) continue
    seen.add(id)
    out.push({ ...node, branch })
    a.edges.filter((e) => e.source === id).sort((x, y) => (y.sourceHandle ?? '').localeCompare(x.sourceHandle ?? '')).forEach((e) => queue.push([e.target, e.sourceHandle]))
  }
  return out
}

/** What stops this flow from being saved, in words, with the step it is about. */
export function problem(nodes: FlowNode[], edges: FlowEdge[], names: Names): { message: string; id?: string } | null {
  for (const n of nodes) if (!describe(n, names).text) return { message: n.type === 'trigger' ? 'Add at least one keyword' : 'Finish setting up this step', id: n.id }
  const reached = new Set(steps({ nodes, edges }).map((n) => n.id))
  if (!nodes.some((n) => n.type === 'action' && reached.has(n.id))) return { message: 'Connect the trigger to an action' }
  const loose = nodes.find((n) => !reached.has(n.id))
  return loose ? { message: 'Connect this step, or delete it', id: loose.id } : null
}
