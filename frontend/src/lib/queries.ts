import { keepPreviousData, QueryClient, useQuery } from '@tanstack/react-query'
import type {
  Activity, ApiKey, ApiLog, AppNotification, Automation, Billing, Campaign, CampaignDetail, CampaignRecipient, Contact, Conversation, Group, MediaItem, Message, OverviewData, Page, Report, Session, TeamMember,
  Template, WebhookLog, WhatsAppAccount,
} from '@/types'
import { api, ApiError } from './api'

export const makeClient = () => new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
    },
  },
})

/** The first part of each key matches the topic name the server sends over the WebSocket. */
const list = <T,>(key: string, path: string) => (enabled = true) => useQuery({ queryKey: [key], queryFn: () => api.get<T[]>(path), enabled })

export const useSession = () => useQuery({ queryKey: ['session'], queryFn: () => api.get<Session>('auth/session'), staleTime: 60_000 })
export const useAccounts = list<WhatsAppAccount>('accounts', 'accounts')
export const useTemplates = list<Template>('templates', 'templates')
export const useAutomations = list<Automation>('automations', 'automations')
export const useMedia = list<MediaItem>('media', 'media')
export const useTeam = list<TeamMember>('team', 'team')
export const useActivity = list<Activity>('activity', 'activity')
export const useNotifications = list<AppNotification>('notifications', 'notifications')
export const useApiKeys = list<ApiKey>('api-keys', 'api-keys')
export const useWebhookLogs = list<WebhookLog>('webhooks', 'webhook-logs')
export const useApiLogs = () => useQuery({ queryKey: ['api-logs'], queryFn: () => api.get<ApiLog[]>('api-logs'), staleTime: 0 })
export const useCampaigns = (enabled = true) =>
  useQuery({ queryKey: ['campaigns'], queryFn: () => api.get<Campaign[]>('campaigns'), enabled, refetchInterval: (q) => (q.state.data?.some((c) => c.status === 'running') ? 5000 : false) })

/** Delivery updates arrive one message at a time, so this checks every few seconds instead. */
const LIVE = 5000
export const useCampaign = (id: string) => useQuery({ queryKey: ['campaigns', id], queryFn: () => api.get<CampaignDetail>(`campaigns/${id}`), refetchInterval: LIVE })
export const useCampaignRecipients = (id: string, params: { q?: string; status?: string; page: number; pageSize: number }) =>
  useQuery({ queryKey: ['campaigns', id, 'recipients', params], queryFn: () => api.get<Page<CampaignRecipient>>(`campaigns/${id}/recipients`, params), placeholderData: keepPreviousData, refetchInterval: LIVE })
export const useGroups = list<Group>('groups', 'groups')
export const useGroup = (id?: string) => useQuery({ queryKey: ['groups', id], queryFn: () => api.get<Group>(`groups/${id}`), enabled: !!id, staleTime: 0, gcTime: 0 })

export interface ContactFilters { q?: string; tag?: string; group?: string; optIn?: string; status?: string }
export const useContacts = (params: ContactFilters & { sort?: string; page?: number; pageSize?: number }, enabled = true) =>
  useQuery({ queryKey: ['contacts', 'list', params], queryFn: () => api.get<Page<Contact>>('contacts', { ...params }), placeholderData: keepPreviousData, enabled })
export const useContactSummary = (enabled = true) =>
  useQuery({ queryKey: ['contacts', 'summary'], queryFn: () => api.get<{ total: number; optedIn: number; tags: string[] }>('contacts/summary'), enabled })

export const useConversations = (params: { q?: string; unread?: string; agent?: string; pageSize: number }, enabled = true) =>
  useQuery({ queryKey: ['conversations', 'list', params], queryFn: () => api.get<Page<Conversation>>('conversations', params), placeholderData: keepPreviousData, enabled })
export const useConversation = (id?: string) => useQuery({ queryKey: ['conversations', 'one', id], queryFn: () => api.get<Conversation>(`conversations/${id}`), enabled: !!id })
export const useUnread = (enabled = true) => useQuery({ queryKey: ['conversations', 'unread'], queryFn: () => api.get<{ count: number }>('conversations/unread'), enabled })
export type MessagePage = { hasMore: boolean; results: Message[] }

export const useOverview = () => useQuery({ queryKey: ['analytics', 'overview'], queryFn: () => api.get<OverviewData>('overview') })
export const useReport = (from: string, to: string, campaign: string) =>
  useQuery({ queryKey: ['analytics', from, to, campaign], queryFn: () => api.get<Report>('analytics', { from, to, campaign }), placeholderData: keepPreviousData })
export const useBilling = (enabled = true) => useQuery({ queryKey: ['billing'], queryFn: () => api.get<Billing>('billing'), enabled })
