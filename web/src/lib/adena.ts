import { DEFAULT_CHAIN_ID, DEFAULT_RPC_URL } from './gnoRpc'

export interface AdenaAccount {
  address: string
  coins: string
  status: string
}

interface AdenaResponse<T = unknown> {
  code: number
  status: 'success' | 'failure' | string
  type: string
  message: string
  data: T
}

interface BroadcastResult {
  hash?: string
  height?: string | number
  deliver_tx?: {
    ResponseBase?: {
      Error?: unknown
      Log?: string
    }
  }
}

interface AdenaWindowApi {
  version?: string
  AddEstablish: (siteName: string, chainIds?: string[]) => Promise<AdenaResponse>
  GetAccount: () => Promise<AdenaResponse<AdenaAccount>>
  GetNetwork?: () => Promise<AdenaResponse<{ chainId?: string; rpcUrl?: string }>>
  SwitchNetwork?: (chainId: string) => Promise<AdenaResponse<{ chainId?: string }>>
  AddNetwork?: (params: {
    chainId: string
    chainName: string
    rpcUrl: string
  }) => Promise<AdenaResponse>
  DoContract: (params: {
    messages: Array<{
      type: string
      value: Record<string, unknown>
    }>
    gasFee: number
    gasWanted: number
    memo?: string
    networkInfo?: {
      chainId: string
      rpcUrl: string
    }
  }) => Promise<AdenaResponse<BroadcastResult>>
  On?: (event: 'changedAccount' | 'changedNetwork', cb: (data: string) => void) => void
}

declare global {
  interface Window {
    adena?: AdenaWindowApi
  }
}

export function isAdenaInstalled(): boolean {
  return typeof window !== 'undefined' && typeof window.adena !== 'undefined'
}

export async function getSilentAccount(): Promise<AdenaAccount | null> {
  if (!isAdenaInstalled() || !window.adena) return null
  try {
    const acct = await window.adena.GetAccount()
    if (acct?.status?.toLowerCase() === 'success' && acct.data?.address) {
      return acct.data
    }
  } catch {
    // Wallet locked or not connected yet
  }
  return null
}

async function ensureOnyxNetwork(): Promise<void> {
  if (!window.adena) return
  try {
    if (window.adena.GetNetwork) {
      const current = await window.adena.GetNetwork()
      if (current?.data?.chainId === DEFAULT_CHAIN_ID) {
        return
      }
    }
    if (window.adena.SwitchNetwork) {
      const sw = await window.adena.SwitchNetwork(DEFAULT_CHAIN_ID)
      if (sw?.type === 'UNADDED_NETWORK' && window.adena.AddNetwork) {
        await window.adena.AddNetwork({
          chainId: DEFAULT_CHAIN_ID,
          chainName: 'Gno.land Onyx Testnet',
          rpcUrl: DEFAULT_RPC_URL,
        })
        await window.adena.SwitchNetwork(DEFAULT_CHAIN_ID)
      }
    }
  } catch {
    // Do not block connection if user declines network switch; networkInfo is also pinned per tx
  }
}

export async function connectAdena(): Promise<AdenaAccount> {
  if (!window.adena) {
    window.open('https://adena.app/', '_blank', 'noopener,noreferrer')
    throw new Error('Adena Wallet extension not detected — opened adena.app.')
  }

  const est = await window.adena.AddEstablish('Hourglass', [DEFAULT_CHAIN_ID])
  const established =
    est?.status?.toLowerCase() === 'success' ||
    est?.type === 'CONNECTION_SUCCESS' ||
    est?.type === 'ALREADY_CONNECTED'
  if (!established && est?.type === 'CONNECTION_REJECTED') {
    throw new Error('Connection rejected in Adena Wallet.')
  }

  await ensureOnyxNetwork()

  const acct = await window.adena.GetAccount()
  if (!acct?.data?.address) {
    throw new Error(acct?.message || 'Unlock Adena Wallet and select an account.')
  }
  return acct.data
}

export async function executeRealmCall(params: {
  caller: string
  realmPath: string
  func: string
  args: string[]
  send?: string
  maxDeposit?: string
  memo?: string
}): Promise<{ hash?: string; message?: string }> {
  if (!window.adena) {
    window.open('https://adena.app/', '_blank', 'noopener,noreferrer')
    throw new Error('Adena Wallet extension not installed.')
  }

  await ensureOnyxNetwork()

  const res = await window.adena.DoContract({
    messages: [
      {
        type: '/vm.m_call',
        value: {
          caller: params.caller,
          send: params.send || '',
          max_deposit: params.maxDeposit ?? '',
          pkg_path: params.realmPath,
          func: params.func,
          args: params.args,
        },
      },
    ],
    gasFee: 1_000_000,
    gasWanted: 15_000_000,
    memo: params.memo || 'Hourglass',
    networkInfo: {
      chainId: DEFAULT_CHAIN_ID,
      rpcUrl: DEFAULT_RPC_URL,
    },
  })

  const statusOk =
    res?.status?.toLowerCase() === 'success' ||
    res?.type === 'TRANSACTION_SENT' ||
    res?.code === 0

  if (!statusOk) {
    throw new Error(res?.message || res?.type || 'Transaction rejected by Adena Wallet')
  }

  // Surface any on-chain VM execution error inside deliver_tx
  const deliverErr = res?.data?.deliver_tx?.ResponseBase?.Error
  if (deliverErr) {
    const log = res?.data?.deliver_tx?.ResponseBase?.Log
    throw new Error(log || (typeof deliverErr === 'string' ? deliverErr : JSON.stringify(deliverErr)))
  }

  return { hash: res?.data?.hash, message: res?.message }
}

export function buildGnokeyCallCommand(params: {
  realmPath: string
  func: string
  args: string[]
  send?: string
  maxDeposit?: string
  keyName?: string
}): string {
  const key = params.keyName || '<YOUR_KEY>'
  const parts = [
    'gnokey maketx call',
    `-pkgpath "${params.realmPath}"`,
    `-func "${params.func}"`,
    ...params.args.map((a) => `-args "${a.replace(/"/g, '\\"')}"`),
  ]
  if (params.send) {
    parts.push(`-send "${params.send}"`)
  }
  if (params.maxDeposit) {
    parts.push(`-max-deposit "${params.maxDeposit}"`)
  }
  parts.push(
    '-gas-fee 1000000ugnot',
    '-gas-wanted 15000000',
    `-chainid ${DEFAULT_CHAIN_ID}`,
    `-remote ${DEFAULT_RPC_URL}:443`,
    `-broadcast ${key}`,
  )
  return parts.join(' \\\n  ')
}
