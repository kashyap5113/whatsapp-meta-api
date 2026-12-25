import { confirm } from '@/components/shared/confirm'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import type { Campaign } from '@/types'

export const can = {
  pause: (c: Campaign) => ['running', 'scheduled'].includes(c.status),
  resume: (c: Campaign) => c.status === 'paused',
  cancel: (c: Campaign) => ['running', 'scheduled', 'paused'].includes(c.status),
  remove: (c: Campaign) => ['completed', 'cancelled', 'failed'].includes(c.status),
}

type Target = Pick<Campaign, 'id' | 'name'>

export function useCampaignActions(onDeleted?: () => void) {
  const { pending, run } = useAction()
  const refresh = ['campaigns', 'analytics']
  const post = (c: Target, action: string, success: string) => run(() => api.post(`campaigns/${c.id}/${action}`), { refresh, success })
  return {
    pending,
    pause: (c: Target) => post(c, 'pause', 'Campaign paused'),
    resume: (c: Target) => post(c, 'resume', 'Campaign resumed'),
    cancel: async (c: Target) => {
      if (await confirm({ title: `Cancel ${c.name}?`, description: 'Messages that have not been sent will not go out. This cannot be undone.', confirmLabel: 'Cancel campaign', cancelLabel: 'Keep campaign', destructive: true })) await post(c, 'cancel', 'Campaign cancelled')
    },
    remove: async (c: Target) => {
      if (await confirm({ title: `Delete ${c.name}?`, description: 'The messages it sent stay in Inbox and Analytics.', confirmLabel: 'Delete', destructive: true })) await run(() => api.del(`campaigns/${c.id}`), { refresh, success: 'Campaign deleted', done: onDeleted })
    },
  }
}
