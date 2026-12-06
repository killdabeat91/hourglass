import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, ExternalLink, X } from 'lucide-react'
import {
  SHAPE_META,
  describeStreamTiming,
  formatDuration,
  formatGnot,
  formatShortAddr,
  formatShortDate,
  liveVestedFloat,
  type StreamRecord,
} from '../lib/curves'
import { buildGnokeyCallCommand, executeRealmCall } from '../lib/adena'
import {
  DEFAULT_RPC_URL,
  fetchOnChainStreamSvg,
  gnowebRealmUrl,
} from '../lib/gnoRpc'
import { VestingChart } from './VestingChart'

interface Props {
  stream: StreamRecord
  chainNowSec: number
  realmPath: string
  dataMode: 'live' | 'preview'
  walletAddress: string | null
  onConnectWallet: () => void
  onClose: () => void
  onActionSuccess: () => void
}

type ActionTab = 'withdraw' | 'topup' | 'transfer' | 'cancel' | 'cli'

export function StreamDrawer({
  stream,
  chainNowSec,
  realmPath,
  dataMode,
  walletAddress,
  onConnectWallet,
  onClose,
  onActionSuccess,
}: Props) {
  const isRecipient = !!walletAddress && walletAddress === stream.recipient
  const isSender = !!walletAddress && walletAddress === stream.sender

  const [chartMode, setChartMode] = useState<'interactive' | 'onchain'>('interactive')
  const [onChainSvg, setOnChainSvg] = useState<string | null>(null)
  const [svgLoading, setSvgLoading] = useState(false)

  const [actionTab, setActionTab] = useState<ActionTab>(isSender && !isRecipient ? 'topup' : 'withdraw')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const [topUpGnot, setTopUpGnot] = useState('1')
  const [transferTo, setTransferTo] = useState('')
  const [cliFunc, setCliFunc] = useState<'Withdraw' | 'TopUp' | 'TransferRecipient' | 'Cancel'>('Withdraw')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (chartMode !== 'onchain' || dataMode !== 'live') return
    let active = true
    setSvgLoading(true)
    fetchOnChainStreamSvg(DEFAULT_RPC_URL, realmPath, stream.id)
      .then((uri) => {
        if (active) setOnChainSvg(uri)
      })
      .catch(() => {
        if (active) setOnChainSvg(null)
      })
      .finally(() => {
        if (active) setSvgLoading(false)
      })
    return () => {
      active = false
    }
  }, [chartMode, dataMode, realmPath, stream.id])

  const meta = SHAPE_META[stream.shape]
  const liveVested = liveVestedFloat(stream, chainNowSec)
  const liveClaimable = Math.max(0, liveVested - stream.withdrawn)
  const effectiveNow = stream.canceled ? stream.canceledAt : Math.floor(chainNowSec)
  const pct = stream.total > 0 ? Math.min(100, (liveVested / stream.total) * 100) : 0
  const timing = describeStreamTiming(stream, chainNowSec)

  const schedule = useMemo(
    () => ({
      total: BigInt(stream.total),
      start: stream.start,
      cliff: stream.cliff,
      end: stream.end,
      shape: stream.shape,
      steps: stream.steps,
    }),
    [stream],
  )

  const cliCmd = useMemo(() => {
    const idStr = String(stream.id)
    if (cliFunc === 'Withdraw') {
      return buildGnokeyCallCommand({ realmPath, func: 'Withdraw', args: [idStr] })
    }
    if (cliFunc === 'Cancel') {
      return buildGnokeyCallCommand({ realmPath, func: 'Cancel', args: [idStr] })
    }
    if (cliFunc === 'TopUp') {
      const ug = Math.max(1, Math.round((parseFloat(topUpGnot) || 1) * 1_000_000))
      return buildGnokeyCallCommand({ realmPath, func: 'TopUp', args: [idStr], send: `${ug}ugnot` })
    }
    return buildGnokeyCallCommand({
      realmPath,
      func: 'TransferRecipient',
      args: [idStr, transferTo.trim() || 'g1new_recipient_address'],
    })
  }, [cliFunc, realmPath, stream.id, topUpGnot, transferTo])

  async function execute(
    func: 'Withdraw' | 'Cancel' | 'TopUp' | 'TransferRecipient',
    args: string[],
    send?: string,
  ) {
    setFeedback(null)
    if (!walletAddress) {
      onConnectWallet()
      return
    }
    setBusy(true)
    try {
      const res = await executeRealmCall({
        caller: walletAddress,
        realmPath,
        func,
        args,
        send,
        maxDeposit: func === 'TopUp' || func === 'TransferRecipient' ? '2000000ugnot' : '',
        memo: `Hourglass ${func} #${stream.id}`,
      })
      setFeedback({
        kind: 'ok',
        text: `${func} confirmed${res.hash ? ` (${res.hash.slice(0, 12)}…)` : ''}.`,
      })
      onActionSuccess()
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : `${func} failed`,
      })
    } finally {
      setBusy(false)
    }
  }

  function copyCli() {
    navigator.clipboard.writeText(cliCmd)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-2xl flex-col border-l border-line bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="tabular-nums">#{stream.id}</span>
              <span className="text-line-strong">/</span>
              <span className="font-medium text-ink">
                {meta.name}
                {stream.shape === 'stepped' ? ` (${stream.steps})` : ''}
              </span>
              <span className="text-line-strong">/</span>
              <span>{stream.cancelable ? 'Cancelable' : 'Irrevocable'}</span>
              {isRecipient && (
                <span className="rounded border border-positive/30 bg-positive/10 px-1.5 py-0.5 text-xs font-medium text-positive">
                  Recipient
                </span>
              )}
              {isSender && (
                <span className="rounded border border-line bg-subtle px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                  Sender
                </span>
              )}
            </div>
            <h2 className="mt-1 truncate text-base font-semibold tracking-tight text-ink">
              {stream.label}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href={gnowebRealmUrl(realmPath, `stream/${stream.id}`)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded border border-line bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              gnoweb
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded border border-line bg-subtle p-1.5 text-ink-muted transition-colors hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* 4-cell summary */}
          <div className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-md border border-line bg-canvas sm:grid-cols-4 sm:divide-y-0">
            <div className="p-3">
              <div className="text-xs text-ink-faint">Claimable</div>
              <div className="mt-1 text-base font-semibold tracking-tight tabular-nums text-positive">
                {formatGnot(liveClaimable, 5)}
              </div>
              <div className="text-xs text-ink-faint">GNOT</div>
            </div>

            <div className="p-3">
              <div className="text-xs text-ink-faint">Vested ({pct.toFixed(1)}%)</div>
              <div className="mt-1 text-base font-semibold tracking-tight tabular-nums text-ink">
                {formatGnot(liveVested, 4)}
              </div>
              <div className="text-xs tabular-nums text-ink-faint">
                of {formatGnot(stream.total, 2)}
              </div>
            </div>

            <div className="p-3">
              <div className="text-xs text-ink-faint">Withdrawn</div>
              <div className="mt-1 text-base font-semibold tracking-tight tabular-nums text-ink">
                {formatGnot(stream.withdrawn, 4)}
              </div>
              <div className="text-xs text-ink-faint">GNOT</div>
            </div>

            <div className="p-3">
              <div className="text-xs text-ink-faint">Schedule</div>
              <div className="mt-1 text-xs font-semibold tabular-nums text-ink">{timing.primary}</div>
              <div className="truncate text-xs text-ink-faint">{timing.secondary}</div>
            </div>
          </div>

          {/* Chart / On-chain SVG switcher */}
          <div className="rounded-md border border-line bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-ink-muted">{meta.formula}</span>
              <div className="inline-flex rounded border border-line bg-subtle p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setChartMode('interactive')}
                  className={`rounded px-2.5 py-1 font-medium transition-colors ${
                    chartMode === 'interactive'
                      ? 'bg-surface text-ink shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Interactive
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('onchain')}
                  className={`rounded px-2.5 py-1 font-medium transition-colors ${
                    chartMode === 'onchain'
                      ? 'bg-surface text-ink shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  On-Chain SVG
                </button>
              </div>
            </div>

            {chartMode === 'interactive' ? (
              <VestingChart
                schedule={schedule}
                effectiveNow={effectiveNow}
                withdrawnUgnot={stream.withdrawn}
                height={240}
              />
            ) : (
              <div className="flex min-h-60 flex-col items-center justify-center rounded border border-line bg-canvas p-3">
                {svgLoading ? (
                  <span className="font-mono text-xs text-ink-muted">Querying vm/qrender…</span>
                ) : onChainSvg ? (
                  <>
                    <img
                      src={onChainSvg}
                      alt={`On-chain SVG curve for stream #${stream.id}`}
                      className="w-full rounded"
                    />
                    <span className="mt-2 font-mono text-xs text-ink-faint">
                      gno.land/p/nt/svg/v0
                    </span>
                  </>
                ) : (
                  <span className="font-mono text-xs text-ink-muted">
                    Available when connected to a live onyx-1 realm.
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Tabbed Actions */}
          <div className="rounded-md border border-line bg-surface">
            <div className="flex items-center border-b border-line px-2 pt-2 text-xs">
              {(
                [
                  { id: 'withdraw', label: 'Withdraw' },
                  { id: 'topup', label: 'Top Up' },
                  { id: 'transfer', label: 'Transfer' },
                  { id: 'cancel', label: 'Cancel' },
                  { id: 'cli', label: 'CLI' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActionTab(t.id)
                    setFeedback(null)
                  }}
                  className={`border-b-2 px-3 pb-2.5 pt-1 font-medium transition-colors ${
                    actionTab === t.id
                      ? 'border-ink text-ink'
                      : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-4">
              {feedback && (
                <div
                  className={`mb-3 rounded border px-3 py-2 text-xs ${
                    feedback.kind === 'ok'
                      ? 'border-positive/30 bg-positive/10 text-positive'
                      : 'border-danger/30 bg-danger/10 text-danger'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {actionTab === 'withdraw' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted">Claimable balance</span>
                    <span className="font-mono font-semibold tabular-nums text-ink">
                      {formatGnot(liveClaimable, 6)} GNOT
                    </span>
                  </div>
                  {walletAddress && !isRecipient && (
                    <p className="text-xs text-ink-muted">
                      Requires recipient wallet ({formatShortAddr(stream.recipient)}).
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={busy || liveClaimable < 1 || (!!walletAddress && !isRecipient)}
                    onClick={() => execute('Withdraw', [String(stream.id)])}
                    className="w-full rounded bg-ink px-4 py-2 text-xs font-medium text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {busy
                      ? 'Broadcasting…'
                      : !walletAddress
                        ? 'Connect Adena'
                        : liveClaimable < 1
                          ? 'Nothing claimable'
                          : `Withdraw ${formatGnot(liveClaimable, 4)} GNOT`}
                  </button>
                </div>
              )}

              {actionTab === 'topup' && (
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={topUpGnot}
                    onChange={(e) => setTopUpGnot(e.target.value)}
                    className="w-28 rounded border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink outline-none focus:border-line-strong"
                  />
                  <button
                    type="button"
                    disabled={busy || stream.canceled || stream.settled || (!!walletAddress && !isSender)}
                    onClick={() => {
                      const ug = Math.max(1, Math.round((parseFloat(topUpGnot) || 1) * 1_000_000))
                      execute('TopUp', [String(stream.id)], `${ug}ugnot`)
                    }}
                    className="flex-1 rounded bg-ink px-4 py-2 text-xs font-medium text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {walletAddress && !isSender ? 'Sender only' : `Deposit +${topUpGnot} GNOT`}
                  </button>
                </div>
              )}

              {actionTab === 'transfer' && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={transferTo}
                    onChange={(e) => setTransferTo(e.target.value)}
                    placeholder="New recipient g1…"
                    className="flex-1 rounded border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder-ink-faint outline-none focus:border-line-strong"
                  />
                  <button
                    type="button"
                    disabled={
                      busy ||
                      stream.settled ||
                      !transferTo.trim().startsWith('g1') ||
                      (!!walletAddress && !isRecipient)
                    }
                    onClick={() => execute('TransferRecipient', [String(stream.id), transferTo.trim()])}
                    className="rounded bg-ink px-4 py-2 text-xs font-medium text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {walletAddress && !isRecipient ? 'Recipient only' : 'Transfer'}
                  </button>
                </div>
              )}

              {actionTab === 'cancel' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded border border-line bg-canvas px-3 py-2 text-xs">
                    <span className="text-ink-muted">Unvested refund to sender</span>
                    <span className="font-mono font-medium text-ink">
                      {formatGnot(Math.max(0, stream.total - liveVested), 4)} GNOT
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !stream.cancelable ||
                      stream.canceled ||
                      stream.settled ||
                      (!!walletAddress && !isSender)
                    }
                    onClick={() => execute('Cancel', [String(stream.id)])}
                    className="w-full rounded border border-danger/40 bg-danger/10 px-4 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger/15 disabled:cursor-not-allowed disabled:border-line disabled:bg-subtle disabled:text-ink-faint"
                  >
                    {!stream.cancelable
                      ? 'Irrevocable grant'
                      : stream.canceled
                        ? 'Already canceled'
                        : walletAddress && !isSender
                          ? 'Sender only'
                          : 'Cancel Stream & Refund Unvested'}
                  </button>
                </div>
              )}

              {actionTab === 'cli' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-1">
                      {(['Withdraw', 'TopUp', 'TransferRecipient', 'Cancel'] as const).map((fn) => (
                        <button
                          key={fn}
                          type="button"
                          onClick={() => setCliFunc(fn)}
                          className={`rounded px-2 py-1 font-mono text-xs ${
                            cliFunc === fn ? 'bg-subtle font-medium text-ink' : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {fn}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={copyCli}
                      className="inline-flex items-center gap-1 rounded border border-line bg-subtle px-2 py-1 text-xs text-ink-muted hover:text-ink"
                    >
                      {copied ? <Check className="h-3 w-3 text-positive" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded border border-line bg-canvas p-3 font-mono text-xs leading-relaxed text-ink">
                    {cliCmd}
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Parameters */}
          <div className="rounded-md border border-line bg-surface text-xs">
            <div className="border-b border-line px-4 py-2.5 font-medium text-ink-muted">
              On-Chain Parameters
            </div>
            <dl className="divide-y divide-line">
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <dt className="text-ink-muted">Sender</dt>
                <dd className="font-mono text-ink">{stream.sender}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <dt className="text-ink-muted">Recipient</dt>
                <dd className="font-mono text-ink">{stream.recipient}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <dt className="text-ink-muted">Start</dt>
                <dd className="font-mono text-ink">{formatShortDate(stream.start)}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <dt className="text-ink-muted">Cliff</dt>
                <dd className="font-mono text-ink">
                  {stream.cliff > stream.start ? formatShortDate(stream.cliff) : 'None'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <dt className="text-ink-muted">Maturity</dt>
                <dd className="font-mono text-ink">
                  {formatShortDate(stream.end)} ({formatDuration(stream.end - stream.start)})
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <dt className="text-ink-muted">Deposit</dt>
                <dd className="font-mono text-ink">{stream.total.toLocaleString()} ugnot</dd>
              </div>
            </dl>
          </div>
        </div>
      </aside>
    </div>
  )
}
