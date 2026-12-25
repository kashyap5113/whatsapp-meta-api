export type OptIn = 'opted_in' | 'no_record' | 'opted_out'
export type Page<T> = { count: number; results: T[] }

export interface Contact {
  id: string
  name: string
  phone: string
  email: string
  tags: string[]
  optIn: OptIn
  status: 'active' | 'blocked'
  customFields: Record<string, string>
  lastMessageAt: string | null
  createdAt: string
}

export type TemplateCategory = 'marketing' | 'utility' | 'authentication'
export type HeaderType = 'none' | 'text' | 'image' | 'video' | 'document'
export interface TemplateButton { type: 'quick_reply' | 'url' | 'phone'; text: string; value: string }
export interface Template {
  id: string
  name: string
  category: TemplateCategory
  language: string
  status: 'draft' | 'pending' | 'approved' | 'rejected' | 'paused'
  headerType: HeaderType
  headerText: string
  headerMedia: string | null
  body: string
  footer: string
  buttons: TemplateButton[]
  /** Example values for {{1}}, {{2}}... Meta asks for these at review. */
  examples: string[]
  /** Where the status came from. Only 'meta' is a real approval. */
  source: 'sample' | 'local' | 'meta'
  rejectionReason: string
  updatedAt: string
}

export interface DeliveryStats { sent: number; delivered: number; read: number; failed: number }
export interface VariableSource { source: 'first_name' | 'full_name' | 'text'; value: string }
export type Audience =
  | { type: 'all' }
  | { type: 'tags'; tags: string[] }
  | { type: 'filter'; activeWithin: number | null; addedWithin: number | null }
  | { type: 'contacts'; ids?: string[]; picked?: boolean }
  | { type: 'groups'; groups: string[] }

export interface Campaign {
  id: string
  name: string
  description: string
  template: string
  media: string | null
  audience: Audience
  variables: VariableSource[]
  status: 'scheduled' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed'
  scheduledAt: string | null
  timezone: string
  recipientCount: number
  stats: DeliveryStats
  error: string
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

/** One campaign, with what happened to its recipients. */
export interface CampaignDetail extends Campaign { results: { replied: number; waiting: number; skipped: number } }
export interface CampaignRecipient {
  id: string
  name: string
  phone: string
  status: 'waiting' | 'skipped' | 'sent' | 'delivered' | 'read' | 'failed'
  error: string
  statusAt: string | null
  /** The chat it was sent in. */
  conversation: string | null
  replied: boolean
}

export interface Group {
  id: string
  name: string
  description: string
  contactCount: number
  /** Members who opted in and are not blocked. */
  reachableCount: number
  createdAt: string
  /** Only on a single group. */
  contactIds?: string[]
}

export interface MediaItem {
  id: string
  name: string
  kind: 'image' | 'video' | 'audio' | 'document'
  mime: string
  size: number
  url: string
  createdAt: string
}

export interface Message {
  id: string
  direction: 'in' | 'out'
  type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'template'
  text: string
  media: MediaItem | null
  status: 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'received'
  error: string
  createdAt: string
}

export interface Conversation {
  id: string
  contact: Contact
  assignedTo: string | null
  unread: number
  preview: string
  lastMessageAt: string | null
  /** WhatsApp allows free-form replies for 24 hours after the customer's last message. */
  windowOpen: boolean
  /** Only on a single conversation. */
  messageCount?: number
  firstMessageAt?: string | null
}

export type TriggerKind = 'keyword' | 'welcome' | 'business_hours' | 'faq' | 'fallback'
export type ConditionKind = 'in_hours' | 'out_of_hours' | 'has_tag'
export type ActionKind = 'reply' | 'assign' | 'tag'
export type FlowData =
  | { type: 'trigger'; data: { kind: TriggerKind; keywords: string[]; match: 'exact' | 'contains' } }
  | { type: 'condition'; data: { kind: ConditionKind; value: string } }
  | { type: 'action'; data: { kind: ActionKind; value: string } }
export type FlowNode = { id: string; position: { x: number; y: number } } & FlowData
export interface FlowEdge { id: string; source: string; target: string; sourceHandle: 'yes' | 'no' | null }
export interface Automation {
  id: string
  name: string
  nodes: FlowNode[]
  edges: FlowEdge[]
  active: boolean
  runs: number
  updatedAt: string
}

export type Role = 'Super Admin' | 'Admin' | 'Campaign Manager' | 'Support Agent' | 'Viewer'
export type Permission = 'inbox' | 'contacts' | 'campaigns' | 'templates' | 'automations' | 'analytics' | 'team' | 'integrations'
export interface TeamMember {
  id: string
  name: string
  email: string
  role: Role
  team: string
  status: 'active' | 'inactive' | 'invited'
  lastLogin: string | null
}

export interface WorkspaceSettings {
  profile: { category: string; email: string; website: string; about: string }
  notifications: { newMessage: boolean; campaignDone: boolean; templateStatus: boolean; connection: boolean }
  messages: {
    timezone: string
    opensAt: string
    closesAt: string
    openDays: number[]
    currency: string
    rates: Record<TemplateCategory, number>
    optOutKeyword: string
  }
  security: { sessionTimeout: number }
}

export interface Me {
  user: TeamMember
  permissions: Permission[]
  workspace: { id: string; name: string; isDemo: boolean; settings: WorkspaceSettings; permissions: Record<Role, Permission[]> }
  meta: { appId: string; configId: string; graphVersion: string }
}
export type Session = Me | { user: null; allowSignup: boolean }

export interface WhatsAppAccount {
  id: string
  businessName: string
  displayName: string
  phone: string
  wabaId: string
  phoneNumberId: string
  quality: 'high' | 'medium' | 'low' | ''
  messagingLimit: string
  isDefault: boolean
  error: string
}

export interface Activity { id: string; type: 'template' | 'campaign' | 'contact' | 'message' | 'account'; title: string; href: string; createdAt: string }
export interface AppNotification { id: string; title: string; href: string; read: boolean; createdAt: string }
export interface WebhookLog { id: string; field: string; summary: string; error: string; createdAt: string }
export interface ApiLog { id: string; method: string; endpoint: string; status: number | null; error: string; createdAt: string }
export interface ApiKey { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; key?: string }

export type Daily = { date: string } & DeliveryStats
export interface Report {
  totals: DeliveryStats
  received: number
  daily: Daily[]
  campaigns: Array<{ id: string; name: string } & DeliveryStats>
  templates: Array<{ id: string; name: string } & DeliveryStats>
  growth: Array<{ date: string; contacts: number }>
}
export interface OverviewData {
  contacts: { now: number; before: number; week: number }
  totals: DeliveryStats
  previous: DeliveryStats
  daily: Array<Daily & { received: number }>
  growth: Array<{ date: string; contacts: number }>
  campaigns: number
  bots: number
  active: { running: number; scheduled: number }
}
export interface Plan { id: string; name: string; description: string; amount: number; currency: string; period: string; interval: number }
export interface Billing {
  configured: boolean
  keyId: string
  plans: Plan[]
  subscription: { planId: string; planName: string; status: string; currentEnd: string | null; cancelAtEnd: boolean } | null
}
