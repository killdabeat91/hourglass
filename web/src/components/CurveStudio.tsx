import { useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react'
import {
  SHAPE_META,
  formatDuration,
  formatGnot,
  vestedAtExact,
  type CurveSchedule,
  type CurveShape,
} from '../lib/curves'
import { buildGnokeyCallCommand, executeRealmCall } from '../lib/adena'
import { CurveSparkline } from './CurveSparkline'
import { VestingChart } from './VestingChart'

const SHAPES: CurveShape[] = ['linear', 'stepped', 'backloaded', 'frontloaded']

const DURATION_PRESETS = [
  { label: '60s', sec: 60 },
  { label: '10m', sec: 600 },
  { label: '1h', sec: 3600 },
  { label: '7d', sec: 7 * 86400 },
  { label: '30d', sec: 30 * 86400 },
  { label: '90d', sec: 90 * 86400 },
]

interface Props {
  realmPath: string
  walletAddress: string | null
  onConnectWallet: () => void
  onStreamCreated: () => void
}

export function CurveStudio({
  realmPath,
  walletAddress,
  onConnectWallet,
  onStreamCreated,
}: Props) {
  const [recipient, setRecipient] = useState('')
  const [amountGnot, setAmountGnot] = useState('5')
  const [shape, setShape] = useState<CurveShape>('backloaded')
  const [steps, setSteps] = useState(6)
  const [durationSec, setDurationSec] = useState(3600)
  const [startDelaySec, setStartDelaySec] = useState(0)
  const [cliffPct, setCliffPct] = useState(15)
  const [cancelable, setCancelable] = useState(true)
  const [label, setLabel] = useState('Core Contributor Vesting')

  const [submitting, setSubmitting] = useState(false)
  const [txMsg, setTxMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [showCli, setShowCli] = useState(false)
  const [copiedCli, setCopiedCli] = useState(false)

  const amountUgnot = Math.max(1, Math.round((parseFloat(amountGnot) || 0) * 1_000_000))
  const cliffOffsetSec = Math.floor((durationSec * cliffPct) / 100)
  const previewStart = 1_700_000_000

  const schedule: CurveSchedule = useMemo(
    () => ({
      total: BigInt(amountUgnot),
      start: previewStart,
      cliff: previewStart + cliffOffsetSec,
      end: previewStart + durationSec,
      shape,
      steps: shape === 'stepped' ? steps : 0,
    }),
    [amountUgnot, cliffOffsetSec, durationSec, shape, steps],
  )

  const milestones = useMemo(() => {
    return [25, 50, 75, 100].map((pct) => {
      const ts = previewStart + Math.floor((durationSec * pct) / 100)
      const v = Number(vestedAtExact(schedule, ts))
      return { pct, ugnot: v }
    })
  }, [schedule, durationSec])

  const cliCmd = useMemo(
    () =>
      buildGnokeyCallCommand({
        realmPath,
        func: 'CreateStream',
        args: [
          recipient.trim() || 'g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7',
          String(Math.max(0, Math.floor(startDelaySec))),
          String(cliffOffsetSec),
          String(durationSec),
          shape,
          String(shape === 'stepped' ? steps : 0),
          String(cancelable),
          label.trim() || `${SHAPE_META[shape].name} Stream`,
        ],
        send: `${amountUgnot}ugnot`,
        maxDeposit: '5000000ugnot',
      }),
    [realmPath, recipient, startDelaySec, cliffOffsetSec, durationSec, shape, steps, cancelable, label, amountUgnot],
  )

  function loadQuickDemo() {
    const fallbackRecip =
      walletAddress === 'g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7'
        ? 'g1n2xl2jty2frj2lu9s6x0y9c5zrf3xsdrtw0qtj'
        : 'g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7'
    setRecipient(fallbackRecip)
    setAmountGnot('1')
    setShape('backloaded')
    setStartDelaySec(0)
    setDurationSec(60)
    setCliffPct(0)
    setCancelable(true)
    setLabel('60s Backloaded Demo')
    setTxMsg(null)
  }

  async function handleSubmit() {
    setTxMsg(null)
    if (!walletAddress) {
      onConnectWallet()
      return
    }
    const cleanRecipient = recipient.trim()
    if (!cleanRecipient.startsWith('g1') || cleanRecipient.length < 20) {
      setTxMsg({ kind: 'err', text: 'Enter a valid recipient address starting with g1… (or click "Fill test addr").' })
      return
    }
    if (cleanRecipient === walletAddress) {
      setTxMsg({ kind: 'err', text: 'Recipient must differ from sender.' })
      return
    }
    if (durationSec < 1) {
      setTxMsg({ kind: 'err', text: 'Duration must be at least 1 second.' })
      return
    }

    setSubmitting(true)
    try {
      const res = await executeRealmCall({
        caller: walletAddress,
        realmPath,
        func: 'CreateStream',
        args: [
          cleanRecipient,
          String(Math.max(0, Math.floor(startDelaySec))),
          String(cliffOffsetSec),
          String(durationSec),
          shape,
          String(shape === 'stepped' ? steps : 0),
          String(cancelable),
          label.trim() || `${SHAPE_META[shape].name} Stream`,
        ],
        send: `${amountUgnot}ugnot`,
        maxDeposit: '5000000ugnot',
        memo: 'Hourglass CreateStream',
      })
      setTxMsg({
        kind: 'ok',
        text: `Stream locked on onyx-1${res.hash ? ` (${res.hash.slice(0, 12)}…)` : ''}.`,
      })
      onStreamCreated()
    } catch (err) {
      setTxMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Transaction failed',
      })
    } finally {
      setSubmitting(false)
    }
  }

  function handleCopyCli() {
    navigator.clipboard.writeText(cliCmd)
    setCopiedCli(true)
    setTimeout(() => setCopiedCli(false), 1600)
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rounded-md border border-line bg-surface p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">New Stream</h2>
          <button
            type="button"
            onClick={loadQuickDemo}
            className="rounded border border-line bg-subtle px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            60s Preset
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {SHAPES.map((s) => {
            const meta = SHAPE_META[s]
            const active = shape === s
            return (
              <button
                key={s}
                type="button"
                onClick={() => setShape(s)}
                className={`flex flex-col items-start rounded border p-3 text-left transition-colors ${
                  active
                    ? 'border-ink bg-subtle'
                    : 'border-line bg-surface hover:border-line-strong'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">{meta.name}</span>
                  <CurveSparkline shape={s} steps={steps} progress={0.65} width={40} height={18} />
                </div>
                <span className="mt-1 font-mono text-xs text-ink-faint">{meta.formula}</span>
              </button>
            )
          })}
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <label className="font-medium text-ink-muted">Recipient</label>
              <button
                type="button"
                onClick={() =>
                  setRecipient(
                    walletAddress === 'g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7'
                      ? 'g1n2xl2jty2frj2lu9s6x0y9c5zrf3xsdrtw0qtj'
                      : 'g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7',
                  )
                }
                className="font-mono text-xs text-ink-faint underline decoration-line-strong underline-offset-2 hover:text-ink"
              >
                Fill test addr
              </button>
            </div>
            <input
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7"
              className="w-full rounded border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder-ink-faint outline-none focus:border-line-strong"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">
                Deposit (GNOT)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.000001"
                value={amountGnot}
                onChange={(e) => setAmountGnot(e.target.value)}
                className="w-full rounded border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink outline-none focus:border-line-strong"
              />
              <div className="mt-1 font-mono text-xs text-ink-faint">
                {amountUgnot.toLocaleString()} ugnot
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">Label</label>
              <input
                type="text"
                maxLength={80}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Payroll / Grant"
                className="w-full rounded border border-line bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-line-strong"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-ink-muted">Duration</span>
              <span className="font-mono text-ink">{formatDuration(durationSec)}</span>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {DURATION_PRESETS.map((p) => (
                <button
                  key={p.sec}
                  type="button"
                  onClick={() => setDurationSec(p.sec)}
                  className={`rounded border py-1.5 font-mono text-xs transition-colors ${
                    durationSec === p.sec
                      ? 'border-ink bg-subtle font-medium text-ink'
                      : 'border-line bg-canvas text-ink-muted hover:text-ink'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between gap-2 rounded border border-line bg-canvas px-2.5 py-1.5 text-xs">
                <span className="text-ink-faint">Custom (s)</span>
                <input
                  type="number"
                  min={1}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Math.max(1, Number(e.target.value) || 1))}
                  className="w-24 bg-transparent text-right font-mono text-ink outline-none"
                />
              </label>
              <label className="flex items-center justify-between gap-2 rounded border border-line bg-canvas px-2.5 py-1.5 text-xs">
                <span className="text-ink-faint">Start delay (s)</span>
                <input
                  type="number"
                  min={0}
                  value={startDelaySec}
                  onChange={(e) => setStartDelaySec(Math.max(0, Number(e.target.value) || 0))}
                  className="w-20 bg-transparent text-right font-mono text-ink outline-none"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-ink-muted">Cliff Lock</span>
              <span className="font-mono text-ink">
                {cliffPct === 0 ? 'None' : `${cliffPct}% (${formatDuration(cliffOffsetSec)})`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={60}
              step={5}
              value={cliffPct}
              onChange={(e) => setCliffPct(Number(e.target.value))}
              className="w-full"
            />
          </div>

          {shape === 'stepped' && (
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-ink-muted">Tranches</span>
                <span className="font-mono text-ink">{steps}</span>
              </div>
              <input
                type="range"
                min={2}
                max={24}
                value={steps}
                onChange={(e) => setSteps(Number(e.target.value))}
                className="w-full"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 rounded border border-line bg-subtle p-1 text-xs">
            <button
              type="button"
              onClick={() => setCancelable(true)}
              className={`rounded py-1.5 font-medium transition-colors ${
                cancelable ? 'bg-surface text-ink shadow-2xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Cancelable
            </button>
            <button
              type="button"
              onClick={() => setCancelable(false)}
              className={`rounded py-1.5 font-medium transition-colors ${
                !cancelable ? 'bg-surface text-ink shadow-2xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Irrevocable
            </button>
          </div>

          {txMsg && (
            <div
              className={`rounded border px-3 py-2 text-xs ${
                txMsg.kind === 'ok'
                  ? 'border-positive/30 bg-positive/10 text-positive'
                  : 'border-danger/30 bg-danger/10 text-danger'
              }`}
            >
              {txMsg.text}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="w-full rounded bg-ink px-4 py-2.5 text-xs font-medium text-surface transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {submitting
              ? 'Broadcasting…'
              : walletAddress
                ? `Lock ${formatGnot(amountUgnot, 2)} GNOT via Adena`
                : 'Connect Adena'}
          </button>
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-md border border-line bg-surface p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-4">
            <div>
              <div className="flex items-center gap-2 text-sm">
                <span className="font-semibold text-ink">{SHAPE_META[shape].name}</span>
                <span className="text-line-strong">/</span>
                <code className="font-mono text-xs text-ink-muted">{SHAPE_META[shape].formula}</code>
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">{SHAPE_META[shape].summary}</p>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-lg font-semibold tracking-tight text-ink">
                {formatGnot(amountUgnot, 3)} GNOT
              </div>
              <div className="text-xs text-ink-faint">{formatDuration(durationSec)}</div>
            </div>
          </div>

          <div className="mt-4">
            <VestingChart
              schedule={schedule}
              effectiveNow={previewStart + Math.floor(durationSec * 0.55)}
              height={264}
            />
          </div>

          <div className="mt-4 grid grid-cols-4 divide-x divide-line overflow-hidden rounded border border-line bg-canvas">
            {milestones.map((m) => (
              <div key={m.pct} className="px-3 py-2.5 text-center tabular-nums">
                <div className="text-xs text-ink-faint">{m.pct}%</div>
                <div className="mt-1 text-sm font-semibold tracking-tight text-ink">
                  {formatGnot(m.ugnot, 2)}
                </div>
                <div className="text-xs text-ink-muted">
                  {((m.ugnot / amountUgnot) * 100).toFixed(1)}%
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-md border border-line bg-surface">
          <button
            type="button"
            onClick={() => setShowCli(!showCli)}
            className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <span className="flex items-center gap-1.5">
              {showCli ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              <code className="font-mono">gnokey maketx call</code>
            </span>
            <span
              onClick={(e) => {
                e.stopPropagation()
                handleCopyCli()
              }}
              className="inline-flex items-center gap-1 rounded border border-line bg-subtle px-2 py-0.5 text-xs text-ink-muted hover:text-ink"
            >
              {copiedCli ? <Check className="h-3 w-3 text-positive" /> : <Copy className="h-3 w-3" />}
              {copiedCli ? 'Copied' : 'Copy'}
            </span>
          </button>
          {showCli && (
            <div className="border-t border-line p-4">
              <pre className="overflow-x-auto rounded border border-line bg-canvas p-3 font-mono text-xs leading-relaxed text-ink">
                {cliCmd}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
