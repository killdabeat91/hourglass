export type CurveShape = 'linear' | 'stepped' | 'backloaded' | 'frontloaded'

export interface CurveSchedule {
  total: bigint // ugnot
  start: number // unix seconds
  cliff: number // unix seconds
  end: number // unix seconds
  shape: CurveShape
  steps: number
}

export interface StreamRecord {
  id: number
  sender: string
  recipient: string
  label: string
  total: number // ugnot
  start: number
  cliff: number
  end: number
  shape: CurveShape
  steps: number
  withdrawn: number
  vested: number
  claimable: number
  remaining: number
  refundable: number
  progressBps: number
  cancelable: boolean
  canceled: boolean
  canceledAt: number
  vestedAtCancel: number
  createdAt: number
  settled: boolean
  status: string
  now: number
}

export interface VaultOverview {
  realmPath: string
  realmAddr: string
  height: number
  now: number
  totalStreams: number
  activeStreams: number
  totalDeposited: number
  totalWithdrawn: number
  totalRefunded: number
  trackedLiability: number
  vaultBalance: number
  solvent: boolean
}

export const SHAPE_META: Record<
  CurveShape,
  {
    name: string
    short: string
    formula: string
    summary: string
    useCase: string
    color: string
  }
> = {
  linear: {
    name: 'Linear',
    short: 'Linear',
    formula: 'f(t) = t',
    summary: 'Constant release rate',
    useCase: 'Contributor payroll',
    color: '#2563eb',
  },
  stepped: {
    name: 'Stepped',
    short: 'Stepped',
    formula: '⌊t·N⌋ / N',
    summary: 'Equal discrete tranches',
    useCase: 'Milestone schedules',
    color: '#0f766e',
  },
  backloaded: {
    name: 'Backloaded',
    short: 'Backloaded',
    formula: 'f(t) = t²',
    summary: 'Accelerates near maturity',
    useCase: 'Team retention',
    color: '#b45309',
  },
  frontloaded: {
    name: 'Frontloaded',
    short: 'Frontloaded',
    formula: '1 − (1−t)²',
    summary: 'Higher upfront unlock',
    useCase: 'Grant kickoffs',
    color: '#15803d',
  },
}

/**
 * Exact BigInt mirror of contracts/p/curves/curves.gno VestedAt().
 * Matches on-chain integer floor down to the exact 1 ugnot.
 */
export function vestedAtExact(s: CurveSchedule, nowSec: number): bigint {
  if (s.total <= 0n || s.end <= s.start) return 0n
  if (nowSec <= s.start) return 0n
  const cliff = s.cliff > 0 ? s.cliff : s.start
  if (cliff > s.start && nowSec < cliff) return 0n
  if (nowSec >= s.end) return s.total

  const e = BigInt(Math.floor(nowSec - s.start))
  const d = BigInt(Math.floor(s.end - s.start))
  const total = s.total

  switch (s.shape) {
    case 'linear':
      return (total * e) / d
    case 'stepped': {
      const steps = BigInt(Math.max(2, Math.min(120, Math.floor(s.steps || 4))))
      const completed = (steps * e) / d
      return (total * completed) / steps
    }
    case 'backloaded':
      return (total * e * e) / (d * d)
    case 'frontloaded': {
      const rem = d - e
      const num = total * rem * rem
      const den = d * d
      const ceilQuot = (num + den - 1n) / den
      if (ceilQuot >= total) return 0n
      return total - ceilQuot
    }
  }
}

/**
 * Smooth chain-synced vested estimate for sub-second display.
 */
export function liveVestedFloat(stream: StreamRecord, chainNowSec: number): number {
  if (stream.canceled) return stream.vestedAtCancel
  if (chainNowSec <= stream.start) return 0
  if (stream.cliff > stream.start && chainNowSec < stream.cliff) return 0
  if (chainNowSec >= stream.end) return stream.total
  if (stream.shape === 'stepped') {
    return Number(
      vestedAtExact(
        {
          total: BigInt(stream.total),
          start: stream.start,
          cliff: stream.cliff,
          end: stream.end,
          shape: stream.shape,
          steps: stream.steps,
        },
        Math.floor(chainNowSec),
      ),
    )
  }
  const t = (chainNowSec - stream.start) / (stream.end - stream.start)
  let ratio = t
  if (stream.shape === 'backloaded') ratio = t * t
  if (stream.shape === 'frontloaded') ratio = 1 - (1 - t) * (1 - t)
  return Math.min(stream.total, Math.max(0, stream.total * ratio))
}

/**
 * Instantaneous derivative flow rate in ugnot per hour at chainNowSec.
 * Returns 0 when locked, stepped-between-tranches, canceled, or completed.
 */
export function instantaneousRatePerHour(
  s: {
    total: number
    start: number
    cliff: number
    end: number
    shape: CurveShape
    canceled?: boolean
  },
  chainNowSec: number,
): number {
  if (s.canceled) return 0
  const duration = s.end - s.start
  if (duration <= 0) return 0
  if (chainNowSec < s.start || chainNowSec >= s.end) return 0
  if (s.cliff > s.start && chainNowSec < s.cliff) return 0
  if (s.shape === 'stepped') return 0

  const basePerSec = s.total / duration
  const t = (chainNowSec - s.start) / duration
  let multiplier = 1
  if (s.shape === 'backloaded') multiplier = 2 * t
  if (s.shape === 'frontloaded') multiplier = 2 * (1 - t)
  return basePerSec * multiplier * 3600
}

export interface StreamTimingCue {
  kind: 'cliff' | 'tranche' | 'rate' | 'scheduled' | 'done' | 'canceled'
  primary: string
  secondary: string
}

export function describeStreamTiming(stream: StreamRecord, chainNowSec: number): StreamTimingCue {
  if (stream.canceled) {
    return {
      kind: 'canceled',
      primary: 'Frozen',
      secondary: stream.withdrawn >= stream.vestedAtCancel ? 'Fully settled' : 'Vested claimable',
    }
  }
  if (stream.settled || chainNowSec >= stream.end) {
    return {
      kind: 'done',
      primary: stream.settled ? 'Settled' : '100% unlocked',
      secondary: `Ended ${formatShortDate(stream.end)}`,
    }
  }
  if (chainNowSec < stream.start) {
    return {
      kind: 'scheduled',
      primary: `Starts in ${formatCountdown(stream.start - chainNowSec)}`,
      secondary: formatDuration(stream.end - stream.start),
    }
  }
  if (stream.cliff > stream.start && chainNowSec < stream.cliff) {
    return {
      kind: 'cliff',
      primary: `Cliff in ${formatCountdown(stream.cliff - chainNowSec)}`,
      secondary: `Ends in ${formatDuration(stream.end - chainNowSec)}`,
    }
  }
  if (stream.shape === 'stepped') {
    const steps = Math.max(2, stream.steps || 4)
    const duration = Math.max(1, stream.end - stream.start)
    const elapsed = chainNowSec - stream.start
    const completed = Math.floor((steps * elapsed) / duration)
    const nextStep = Math.min(steps, completed + 1)
    const nextTs = stream.start + Math.floor((duration * nextStep) / steps)
    const trancheAmt = stream.total / steps
    return {
      kind: 'tranche',
      primary: `Tranche ${nextStep}/${steps} in ${formatCountdown(Math.max(0, nextTs - chainNowSec))}`,
      secondary: `+${formatGnot(trancheAmt, 2)} GNOT per unlock`,
    }
  }

  const perHr = instantaneousRatePerHour(stream, chainNowSec)
  const dirLabel =
    stream.shape === 'backloaded'
      ? 'accelerating'
      : stream.shape === 'frontloaded'
        ? 'tapering'
        : 'steady'
  return {
    kind: 'rate',
    primary: `${formatRate(perHr)} GNOT/hr`,
    secondary: `${dirLabel} · ${formatDuration(stream.end - chainNowSec)} left`,
  }
}

export interface CurveDataPoint {
  pct: number
  ts: number
  label: string
  vestedGnot: number
  vestedPct: number
  unlockedGnot: number | null
}

export function buildCurveSeries(
  s: CurveSchedule,
  effectiveNow: number,
  sampleCount = 60,
): CurveDataPoint[] {
  const duration = Math.max(1, s.end - s.start)
  const cliff = s.cliff > 0 ? s.cliff : s.start
  const rawTimes = new Set<number>()

  if (s.shape === 'stepped') {
    const steps = Math.max(2, Math.min(120, s.steps || 4))
    rawTimes.add(s.start)
    for (let k = 1; k <= steps; k++) {
      const tStep = s.start + Math.floor((duration * k) / steps)
      if (tStep - 1 > s.start) rawTimes.add(tStep - 1)
      rawTimes.add(tStep)
    }
    rawTimes.add(s.end)
  } else {
    for (let i = 0; i <= sampleCount; i++) {
      rawTimes.add(s.start + Math.floor((duration * i) / sampleCount))
    }
  }

  if (cliff > s.start && cliff < s.end) {
    rawTimes.add(cliff - 1)
    rawTimes.add(cliff)
  }
  if (effectiveNow > s.start && effectiveNow < s.end) {
    rawTimes.add(Math.floor(effectiveNow))
  }

  const sorted = Array.from(rawTimes).sort((a, b) => a - b)
  const totalNum = Number(s.total) || 1

  return sorted.map((ts) => {
    const v = Number(vestedAtExact(s, ts))
    const pct = ((ts - s.start) / duration) * 100
    const vestedGnot = v / 1_000_000
    return {
      pct: Math.round(pct * 10) / 10,
      ts,
      label: formatRelativeOffset(ts - s.start, duration),
      vestedGnot: Math.round(vestedGnot * 1_000_000) / 1_000_000,
      vestedPct: Math.round((v / totalNum) * 10000) / 100,
      unlockedGnot: ts <= effectiveNow ? Math.round(vestedGnot * 1_000_000) / 1_000_000 : null,
    }
  })
}

export function formatGnot(ugnot: number, decimals = 4): string {
  const gnot = ugnot / 1_000_000
  return gnot.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

export function formatRate(ugnotPerHr: number): string {
  const gnot = ugnotPerHr / 1_000_000
  if (gnot >= 100) return gnot.toFixed(1)
  if (gnot >= 1) return gnot.toFixed(3)
  return gnot.toFixed(4)
}

export function formatShortAddr(addr: string): string {
  if (!addr || addr.length <= 16) return addr
  return `${addr.slice(0, 8)}…${addr.slice(-5)}`
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  if (s === 0) return '0s'
  if (s >= 86400) {
    const d = Math.floor(s / 86400)
    const h = Math.floor((s % 86400) / 3600)
    return h > 0 ? `${d}d ${h}h` : `${d}d`
  }
  if (s >= 3600) {
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    return m > 0 ? `${h}h ${m}m` : `${h}h`
  }
  if (s >= 60) {
    const m = Math.floor(s / 60)
    const r = s % 60
    return r > 0 ? `${m}m ${r}s` : `${m}m`
  }
  return `${s}s`
}

export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  if (s >= 86400) {
    const d = Math.floor(s / 86400)
    const h = Math.floor((s % 86400) / 3600)
    return `${d}d ${h}h`
  }
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  return `${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}s`
}

export function formatShortDate(unixSec: number): string {
  if (!unixSec) return '—'
  const d = new Date(unixSec * 1000)
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
}

function formatRelativeOffset(offsetSec: number, durationSec: number): string {
  if (offsetSec <= 0) return 'Start'
  if (offsetSec >= durationSec) return 'Maturity'
  return `+${formatDuration(offsetSec)}`
}
