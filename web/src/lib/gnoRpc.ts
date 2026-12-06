import type { StreamRecord, VaultOverview } from './curves'

export const DEFAULT_RPC_URL =
  import.meta.env.VITE_RPC_URL || 'https://rpc.onyx.testnets.gno.land'
export const DEFAULT_GNOWEB_URL =
  import.meta.env.VITE_GNOWEB_URL || 'https://onyx.testnets.gno.land'
export const DEFAULT_CHAIN_ID = import.meta.env.VITE_CHAIN_ID || 'onyx-1'
export const DEFAULT_REALM_PATH =
  import.meta.env.VITE_REALM_PATH ||
  'gno.land/r/g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7/hourglass'

function utf8ToHex(str: string): string {
  const bytes = new TextEncoder().encode(str)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}

function parseGnoStringEval(raw: string): string {
  const trimmed = raw.trim()
  const match = trimmed.match(/^\((".*")\s+string\)$/s)
  if (!match) {
    throw new Error(`Unexpected qeval payload: ${trimmed.slice(0, 120)}`)
  }
  return JSON.parse(match[1]) as string
}

async function abciQuery(rpcUrl: string, path: string, dataStr = ''): Promise<string> {
  const base = rpcUrl.replace(/\/$/, '')
  const hex = dataStr ? `&data=0x${utf8ToHex(dataStr)}` : ''
  const url = `${base}/abci_query?path=%22${encodeURIComponent(path)}%22${hex}`
  const res = await fetch(url, { method: 'GET' })
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}`)
  }
  const json = await res.json()
  const resp = json?.result?.response
  const errObj = resp?.ResponseBase?.Error
  if (errObj) {
    throw new Error(typeof errObj === 'string' ? errObj : JSON.stringify(errObj))
  }
  const dataB64 = resp?.ResponseBase?.Data || resp?.Data
  if (!dataB64) {
    return ''
  }
  return base64ToUtf8(dataB64)
}

async function abciEval(
  rpcUrl: string,
  realmPath: string,
  expr: string,
): Promise<string> {
  const decoded = await abciQuery(rpcUrl, 'vm/qeval', `${realmPath}.${expr}`)
  if (!decoded) {
    throw new Error('Empty ABCI response — realm not found on this RPC')
  }
  return parseGnoStringEval(decoded)
}

export async function fetchChainStatus(rpcUrl: string): Promise<{
  network: string
  height: number
  time: string
}> {
  const res = await fetch(`${rpcUrl.replace(/\/$/, '')}/status`)
  if (!res.ok) throw new Error(`RPC status HTTP ${res.status}`)
  const json = await res.json()
  return {
    network: json?.result?.node_info?.network || DEFAULT_CHAIN_ID,
    height: Number(json?.result?.sync_info?.latest_block_height || 0),
    time: json?.result?.sync_info?.latest_block_time || '',
  }
}

export async function fetchVaultState(
  rpcUrl: string,
  realmPath: string,
): Promise<{ overview: VaultOverview; streams: StreamRecord[]; fetchedAtMs: number }> {
  const [overviewRaw, streamsRaw] = await Promise.all([
    abciEval(rpcUrl, realmPath, 'GetOverviewJSON()'),
    abciEval(rpcUrl, realmPath, 'ListStreamsJSON(0, 50)'),
  ])

  const overview = JSON.parse(overviewRaw) as VaultOverview
  const streams = JSON.parse(streamsRaw) as StreamRecord[]
  return { overview, streams, fetchedAtMs: Date.now() }
}

/**
 * Fetches live ugnot balance for any Gno address directly from onyx-1 bank keeper.
 */
export async function fetchUgnotBalance(rpcUrl: string, addr: string): Promise<number> {
  const raw = await abciQuery(rpcUrl, `bank/balances/${addr}`)
  const match = raw.match(/(\d+)ugnot/)
  return match ? Number(match[1]) : 0
}

/**
 * Fetches the exact on-chain SVG data URI emitted by gno.land/p/nt/svg/v0
 * via vm/qrender for stream/<id>.
 */
export async function fetchOnChainStreamSvg(
  rpcUrl: string,
  realmPath: string,
  streamId: number,
): Promise<string | null> {
  const md = await abciQuery(rpcUrl, 'vm/qrender', `${realmPath}:stream/${streamId}`)
  const match = md.match(/data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+/)
  return match ? match[0] : null
}

export function gnowebRealmUrl(realmPath: string, subpath = ''): string {
  const rel = realmPath.replace(/^gno\.land/, '')
  const base = `${DEFAULT_GNOWEB_URL.replace(/\/$/, '')}${rel}`
  return subpath ? `${base}:${subpath}` : base
}
