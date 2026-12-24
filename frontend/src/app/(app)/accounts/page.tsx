'use client'
import { AccountsPanel } from '@/components/integrations/accounts-panel'
import { ConnectButton } from '@/components/integrations/connect-button'
import { PageHeader } from '@/components/shared/page'
import { useAccounts } from '@/lib/queries'

export default function Accounts() {
  return <><PageHeader title="WhatsApp accounts">{!!useAccounts().data?.length && <ConnectButton />}</PageHeader><AccountsPanel /></>
}
