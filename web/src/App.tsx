import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronRight,
  ExternalLink,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sun,
  Wallet,
} from 'lucide-react'
import {
  SHAPE_META,
  describeStreamTiming,
  formatGnot,
  formatShortAddr,
  liveVestedFloat,
  type CurveShape,
  type StreamRecord,
  type VaultOverview,
} from './lib/curves'
import {
  DEFAULT_CHAIN_ID,
  DEFAULT_REALM_PATH,
  DEFAULT_RPC_URL,
  fetchChainStatus,
  fetchUgnotBalance,
  fetchVaultState,
  gnowebRealmUrl,
} from './lib/gnoRpc'
import { connectAdena, getSilentAccount, isAdenaInstalled, type AdenaAccount } from './lib/adena'
import { buildPreviewData } from './lib/demoData'
import { CurveSparkline } from './components/CurveSparkline'
import { CurveStudio } from './components/CurveStudio'
import { CompareCurves } from './components/CompareCurves'
import { StreamDrawer } from './components/StreamDrawer'

type ActiveTab = 'streams' | 'create' | 'lab'
type RoleFilter = 'all' | 'incoming' | 'outgoing'

function BrandMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 2.5H16L10 9.5L4 2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M4 17.5H16L10 10.5L4 17.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M7.5 15.5H12.5L10 12.5L7.5 15.5Z" fill="var(--hg-accent)" />
    </svg>
  )
}

export default function App() {
  const [dark, setDark] = useState(false)
  const [tab, setTab] = useState<ActiveTab>('streams')
  const [realmPath, setRealmPath] = useState(DEFAULT_REALM_PATH)
  const [realmInput, setRealmInput] = useState(DEFAULT_REALM_PATH)
  const [showRealmConfig, setShowRealmConfig] = useState(false)

  const [dataMode, setDataMode] = useState<'live' | 'preview'>('live')
  const [rpcError, setRpcError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [chainHeight, setChainHeight] = useState<number>(0)

  const [overview, setOverview] = useState<VaultOverview | null>(null)
  const [streams, setStreams] = useState<StreamRecord[]>([])
  const [fetchedAtMs, setFetchedAtMs] = useState(() => Date.now())
  const [selectedStreamId, setSelectedStreamId] = useState<number | null>(null)

  const [shapeFilter, setShapeFilter] = useState<'all' | CurveShape>('all')
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [account, setAccount] = useState<AdenaAccount | null>(null)
  const [walletBalanceUgnot, setWalletBalanceUgnot] = useState<number | null>(null)
  const [walletError, setWalletError] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 250)
    return () => clearInterval(id)
  }, [])

  const chainNowSec = useMemo(() => {
    const elapsedSinceFetch = Math.max(0, (nowMs - fetchedAtMs) / 1000)
    if (overview?.now) {
      return overview.now + elapsedSinceFetch
    }
    return nowMs / 1000
  }, [overview, nowMs, fetchedAtMs])

  const refreshWalletBalance = useCallback(async (addr: string) => {
    try {
      const bal = await fetchUgnotBalance(DEFAULT_RPC_URL, addr)
      setWalletBalanceUgnot(bal)
    } catch {
      // Ignore transient RPC error
    }
  }, [])

  // Restore existing Adena connection silently and listen for account changes
  useEffect(() => {
    let active = true
    getSilentAccount().then((acct) => {
      if (active && acct) {
        setAccount(acct)
        refreshWalletBalance(acct.address)
      }
    })
    if (window.adena?.On) {
      window.adena.On('changedAccount', (newAddr) => {
        if (!active) return
        if (newAddr) {
          setAccount({ address: newAddr, coins: '', status: 'ACTIVE' })
          refreshWalletBalance(newAddr)
        } else {
          setAccount(null)
          setWalletBalanceUgnot(null)
        }
      })
    }
    return () => {
      active = false
    }
  }, [refreshWalletBalance])

  const loadVault = useCallback(
    async (targetRealm: string, preferPreview = false, silent = false) => {
      if (!silent) setLoading(true)
      setRpcError(null)
      let latestHeight = chainHeight
      try {
        const st = await fetchChainStatus(DEFAULT_RPC_URL)
        latestHeight = st.height
        setChainHeight(st.height)
      } catch {
        // Ignore status error
      }

      if (preferPreview) {
        const demo = buildPreviewData(targetRealm, latestHeight)
        setOverview(demo.overview)
        setStreams(demo.streams)
        setFetchedAtMs(Date.now())
        setDataMode('preview')
        if (!silent) setLoading(false)
        return
      }

      try {
        const res = await fetchVaultState(DEFAULT_RPC_URL, targetRealm)
        setOverview(res.overview)
        setStreams(res.streams)
        setFetchedAtMs(res.fetchedAtMs)
        setDataMode('live')
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to query onyx-1 realm'
        setRpcError(msg)
        const demo = buildPreviewData(targetRealm, latestHeight)
        setOverview(demo.overview)
        setStreams(demo.streams)
        setFetchedAtMs(Date.now())
        setDataMode('preview')
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [chainHeight],
  )

  useEffect(() => {
    loadVault(realmPath)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realmPath])

  useEffect(() => {
    if (dataMode !== 'live') return
    const id = setInterval(() => {
      loadVault(realmPath, false, true)
      if (account?.address) refreshWalletBalance(account.address)
    }, 10_000)
    return () => clearInterval(id)
  }, [dataMode, realmPath, account, loadVault, refreshWalletBalance])

  async function handleConnectWallet() {
    setWalletError(null)
    try {
      const acct = await connectAdena()
      setAccount(acct)
      refreshWalletBalance(acct.address)
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Adena connection failed')
    }
  }

  const filteredStreams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return streams.filter((s) => {
      if (shapeFilter !== 'all' && s.shape !== shapeFilter) return false
      if (account?.address) {
        if (roleFilter === 'incoming' && s.recipient !== account.address) return false
        if (roleFilter === 'outgoing' && s.sender !== account.address) return false
      }
      if (!q) return true
      return (
        s.label.toLowerCase().includes(q) ||
        s.sender.toLowerCase().includes(q) ||
        s.recipient.toLowerCase().includes(q) ||
        `#${s.id}`.includes(q)
      )
    })
  }, [streams, shapeFilter, roleFilter, account, searchQuery])

  const liveTotalClaimable = useMemo(() => {
    return streams.reduce((sum, s) => {
      const v = liveVestedFloat(s, chainNowSec)
      return sum + Math.max(0, v - s.withdrawn)
    }, 0)
  }, [streams, chainNowSec])

  const selectedStream = useMemo(
    () => streams.find((s) => s.id === selectedStreamId) || null,
    [streams, selectedStreamId],
  )

  return (
    <div className="min-h-screen bg-canvas pb-16 text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex h-full items-center gap-6">
            <div className="flex items-center gap-2">
              <BrandMark />
              <span className="text-sm font-semibold tracking-tight text-ink">Hourglass</span>
              <span className="hidden rounded border border-line bg-subtle px-1.5 py-0.5 text-xs font-medium text-ink-muted sm:inline-block">
                {DEFAULT_CHAIN_ID}
              </span>
            </div>

            <nav className="flex h-full items-center gap-1">
              {(
                [
                  { id: 'streams', label: 'Streams' },
                  { id: 'create', label: 'Create' },
                  { id: 'lab', label: 'Curves' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative flex h-full items-center px-3 text-xs font-medium transition-colors ${
                    tab === item.id ? 'text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                  {tab === item.id && (
                    <span className="absolute inset-x-2 bottom-0 h-0.5 bg-ink" />
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-xs tabular-nums text-ink-muted md:inline-block">
              {dataMode === 'live'
                ? `#${(chainHeight || overview?.height || 0).toLocaleString()}`
                : 'Preview'}
            </span>

            <button
              type="button"
              onClick={() => setDark(!dark)}
              aria-label="Toggle theme"
              className="rounded border border-line bg-subtle p-1.5 text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setShowRealmConfig(!showRealmConfig)}
              aria-label="Realm settings"
              className={`rounded border p-1.5 transition-colors ${
                showRealmConfig
                  ? 'border-ink bg-subtle text-ink'
                  : 'border-line bg-subtle text-ink-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>

            <a
              href={gnowebRealmUrl(realmPath)}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded border border-line bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink sm:inline-flex"
            >
              gnoweb
              <ExternalLink className="h-3 w-3" />
            </a>

            <button
              type="button"
              onClick={handleConnectWallet}
              className={`inline-flex items-center gap-2 rounded px-3 py-1.5 text-xs font-medium transition-opacity ${
                account
                  ? 'border border-line bg-subtle text-ink hover:border-line-strong'
                  : 'bg-ink text-surface hover:opacity-90'
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              {account ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-mono text-xs">{formatShortAddr(account.address)}</span>
                  {walletBalanceUgnot !== null && (
                    <span className="tabular-nums text-ink-muted">
                      {formatGnot(walletBalanceUgnot, 1)} GNOT
                    </span>
                  )}
                </span>
              ) : isAdenaInstalled() ? (
                'Connect Adena'
              ) : (
                'Install Adena'
              )}
            </button>
          </div>
        </div>

        {showRealmConfig && (
          <div className="border-t border-line bg-subtle">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const cleaned = realmInput.trim()
                if (cleaned) {
                  setRealmPath(cleaned)
                  loadVault(cleaned, false)
                  setShowRealmConfig(false)
                }
              }}
              className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs sm:px-6"
            >
              <div className="flex flex-1 items-center gap-2">
                <span className="shrink-0 font-mono text-xs text-ink-muted">Realm</span>
                <input
                  type="text"
                  value={realmInput}
                  onChange={(e) => setRealmInput(e.target.value)}
                  className="w-full max-w-lg rounded border border-line bg-surface px-2.5 py-1 font-mono text-xs text-ink outline-none focus:border-line-strong"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded bg-ink px-2.5 py-1 text-xs font-medium text-surface"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => loadVault(realmPath, dataMode === 'live')}
                  className="rounded border border-line bg-surface px-2.5 py-1 text-xs text-ink-muted hover:text-ink"
                >
                  {dataMode === 'live' ? 'Preview' : 'Live RPC'}
                </button>
              </div>
            </form>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        {walletError && (
          <div className="mb-4 rounded border border-danger/30 bg-danger/10 px-3.5 py-2 text-xs text-danger">
            {walletError}
          </div>
        )}

        {rpcError && dataMode === 'preview' && (
          <div className="mb-4 rounded border border-accent/30 bg-accent/10 px-3.5 py-2 text-xs text-accent">
            RPC unreachable ({rpcError}). Displaying preview dataset.
          </div>
        )}

        {tab === 'streams' && (
          <div className="space-y-5">
            {/* Hairline Metrics Strip */}
            <section className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-md border border-line bg-surface lg:grid-cols-4 lg:divide-y-0">
              <div className="p-4">
                <div className="text-xs font-medium text-ink-muted">Locked TVL</div>
                <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-ink">
                  {formatGnot(overview?.trackedLiability || 0, 2)}
                  <span className="ml-1.5 text-xs font-medium tracking-normal text-ink-muted">GNOT</span>
                </div>
                <div className="mt-1 text-xs tabular-nums text-ink-faint">
                  {(overview?.trackedLiability || 0).toLocaleString()} ugnot
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs font-medium text-ink-muted">Claimable Now</div>
                <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-positive">
                  {formatGnot(liveTotalClaimable, 5)}
                  <span className="ml-1.5 text-xs font-medium tracking-normal text-ink-muted">GNOT</span>
                </div>
                <div className="mt-1 text-xs tabular-nums text-ink-faint">
                  Withdrawn: {formatGnot(overview?.totalWithdrawn || 0, 2)} GNOT
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs font-medium text-ink-muted">Streams</div>
                <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-ink">
                  {overview?.activeStreams || 0}
                  <span className="mx-1 font-normal text-ink-faint">/</span>
                  <span className="text-ink-muted">{overview?.totalStreams || 0}</span>
                </div>
                <div className="mt-1 text-xs tabular-nums text-ink-faint">
                  Deposited: {formatGnot(overview?.totalDeposited || 0, 2)} GNOT
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs font-medium text-ink-muted">Vault Solvency</div>
                <div
                  className={`mt-1.5 text-lg font-semibold tracking-tight ${
                    overview?.solvent ? 'text-positive' : 'text-danger'
                  }`}
                >
                  {overview?.solvent ? 'Solvent' : 'Mismatch'}
                </div>
                <div className="mt-2 text-xs tabular-nums text-ink-faint">
                  {formatGnot(overview?.vaultBalance || 0, 2)} /{' '}
                  {formatGnot(overview?.trackedLiability || 0, 2)} GNOT
                </div>
              </div>
            </section>

            {/* Filter Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded border border-line bg-subtle p-0.5 text-xs">
                  {(['all', 'linear', 'stepped', 'backloaded', 'frontloaded'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setShapeFilter(s)}
                      className={`rounded px-2.5 py-1 font-medium capitalize transition-colors ${
                        shapeFilter === s
                          ? 'bg-surface text-ink shadow-2xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {s === 'all' ? 'All' : SHAPE_META[s].short}
                    </button>
                  ))}
                </div>

                {account && (
                  <div className="inline-flex rounded border border-line bg-subtle p-0.5 text-xs">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'incoming', label: 'Incoming' },
                        { id: 'outgoing', label: 'Outgoing' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRoleFilter(r.id)}
                        className={`rounded px-2.5 py-1 font-medium transition-colors ${
                          roleFilter === r.id
                            ? 'bg-surface text-ink shadow-2xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter…"
                    className="w-44 rounded border border-line bg-surface py-1.5 pr-3 pl-8 text-xs text-ink placeholder-ink-faint outline-none focus:border-line-strong"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => loadVault(realmPath, dataMode === 'preview')}
                  disabled={loading}
                  aria-label="Refresh"
                  className="rounded border border-line bg-surface p-1.5 text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTab('create')
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                  className="inline-flex items-center gap-1 rounded bg-ink px-3 py-1.5 text-xs font-medium text-surface transition-opacity hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Stream
                </button>
              </div>
            </div>

            {/* Stream Ledger Table */}
            <div className="overflow-x-auto rounded-md border border-line bg-surface">
              {filteredStreams.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-ink-muted">
                  No streams match the current filter.
                </div>
              ) : (
                <table className="w-full min-w-3xl text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-subtle/60 text-ink-muted">
                      <th className="w-12 px-4 py-2.5 font-medium">ID</th>
                      <th className="px-4 py-2.5 font-medium">Stream</th>
                      <th className="px-4 py-2.5 font-medium">Curve</th>
                      <th className="px-4 py-2.5 font-medium">Rate / Next</th>
                      <th className="w-36 px-4 py-2.5 font-medium">Progress</th>
                      <th className="px-4 py-2.5 text-right font-medium">Claimable</th>
                      <th className="w-8 px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredStreams.map((s) => {
                      const meta = SHAPE_META[s.shape]
                      const liveVested = liveVestedFloat(s, chainNowSec)
                      const liveClaimable = Math.max(0, liveVested - s.withdrawn)
                      const pct = s.total > 0 ? Math.min(100, (liveVested / s.total) * 100) : 0
                      const elapsedRatio =
                        s.end > s.start
                          ? Math.min(1, Math.max(0, (chainNowSec - s.start) / (s.end - s.start)))
                          : 1
                      const timing = describeStreamTiming(s, chainNowSec)
                      const isRecip = !!account && account.address === s.recipient
                      const isSend = !!account && account.address === s.sender

                      return (
                        <tr
                          key={s.id}
                          onClick={() => setSelectedStreamId(s.id)}
                          className="group cursor-pointer transition-colors hover:bg-subtle/70"
                        >
                          <td className="px-4 py-3.5 text-xs tabular-nums text-ink-faint">#{s.id}</td>

                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium tracking-tight text-ink">{s.label}</span>
                              {isRecip && (
                                <span className="rounded border border-positive/30 bg-positive/10 px-1.5 py-0.5 text-xs font-medium text-positive">
                                  Recipient
                                </span>
                              )}
                              {isSend && (
                                <span className="rounded border border-line bg-subtle px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                                  Sender
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 font-mono text-xs text-ink-faint">
                              {formatShortAddr(s.sender)} → {formatShortAddr(s.recipient)}
                              {!s.cancelable && <span className="ml-2 font-sans">· irrevocable</span>}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <CurveSparkline
                                shape={s.shape}
                                steps={s.steps}
                                progress={
                                  s.canceled
                                    ? (s.canceledAt - s.start) / Math.max(1, s.end - s.start)
                                    : elapsedRatio
                                }
                              />
                              <div>
                                <div className="font-medium text-ink">{meta.name}</div>
                                <div className="text-xs text-ink-faint">
                                  {s.shape === 'stepped' ? `${s.steps} tranches` : meta.formula}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="text-xs font-medium tabular-nums text-ink">{timing.primary}</div>
                            <div className="mt-0.5 text-xs tabular-nums text-ink-faint">{timing.secondary}</div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-between text-xs tabular-nums">
                              <span className="font-medium text-ink">
                                {formatGnot(s.total, 2)}
                              </span>
                              <span className="text-ink-muted">{pct.toFixed(1)}%</span>
                            </div>
                            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-subtle">
                              <div
                                className="h-full transition-[width] duration-200"
                                style={{
                                  width: `${Math.max(pct > 0 ? 1.5 : 0, pct)}%`,
                                  backgroundColor: meta.color,
                                }}
                              />
                            </div>
                          </td>

                          <td className="px-4 py-3.5 text-right">
                            <div
                              className={`text-sm font-semibold tracking-tight tabular-nums ${
                                liveClaimable > 0 ? 'text-positive' : 'text-ink-faint'
                              }`}
                            >
                              {formatGnot(liveClaimable, 5)}
                            </div>
                            <div className="text-xs text-ink-faint">GNOT</div>
                          </td>

                          <td className="px-3 py-3.5 text-right text-ink-faint group-hover:text-ink">
                            <ChevronRight className="h-4 w-4" />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-faint">
              <span className="font-mono">{realmPath}</span>
              <a
                href={gnowebRealmUrl(realmPath, 'curves')}
                target="_blank"
                rel="noreferrer"
                className="hover:text-ink"
              >
                On-Chain SVG Gallery ↗
              </a>
            </footer>
          </div>
        )}

        {tab === 'create' && (
          <CurveStudio
            realmPath={realmPath}
            walletAddress={account?.address || null}
            onConnectWallet={handleConnectWallet}
            onStreamCreated={() => {
              setTab('streams')
              setTimeout(() => {
                loadVault(realmPath, false)
                if (account?.address) refreshWalletBalance(account.address)
              }, 1500)
            }}
          />
        )}

        {tab === 'lab' && <CompareCurves />}
      </main>

      {selectedStream && (
        <StreamDrawer
          stream={selectedStream}
          chainNowSec={chainNowSec}
          realmPath={realmPath}
          dataMode={dataMode}
          walletAddress={account?.address || null}
          onConnectWallet={handleConnectWallet}
          onClose={() => setSelectedStreamId(null)}
          onActionSuccess={() => {
            setTimeout(() => {
              loadVault(realmPath, false)
              if (account?.address) refreshWalletBalance(account.address)
            }, 1500)
          }}
        />
      )}
    </div>
  )
}
