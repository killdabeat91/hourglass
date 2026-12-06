import { vestedAtExact, type StreamRecord, type VaultOverview } from './curves'

/**
 * Realistic interactive preview streams shown only when the user toggles
 * "Interactive Preview" or before the realm has been deployed to onyx-1.
 */
export function buildPreviewData(realmPath: string, chainHeight: number): {
  overview: VaultOverview
  streams: StreamRecord[]
} {
  const now = Math.floor(Date.now() / 1000)

  const raw: Array<Omit<StreamRecord, 'vested' | 'claimable' | 'remaining' | 'refundable' | 'progressBps' | 'status' | 'now'>> = [
    {
      id: 4,
      sender: 'g1hourglass8treasury00000000000000000vault',
      recipient: 'g1devcore00contributor00000000000000alice',
      label: 'Core Protocol Engineer — Q1 Backloaded Retention',
      total: 25_000_000,
      start: now - 14 * 86400,
      cliff: now - 10 * 86400,
      end: now + 16 * 86400,
      shape: 'backloaded',
      steps: 0,
      withdrawn: 2_400_000,
      cancelable: true,
      canceled: false,
      canceledAt: 0,
      vestedAtCancel: 0,
      createdAt: now - 14 * 86400,
      settled: false,
    },
    {
      id: 3,
      sender: 'g1hourglass8treasury00000000000000000vault',
      recipient: 'g1grant000builder000000000000000000000bob',
      label: 'Ecosystem SDK Grant — Frontloaded Kickoff',
      total: 12_000_000,
      start: now - 1800,
      cliff: now - 1800,
      end: now + 1800,
      shape: 'frontloaded',
      steps: 0,
      withdrawn: 4_000_000,
      cancelable: false,
      canceled: false,
      canceledAt: 0,
      vestedAtCancel: 0,
      createdAt: now - 1800,
      settled: false,
    },
    {
      id: 2,
      sender: 'g1hourglass8treasury00000000000000000vault',
      recipient: 'g1auditor0security000000000000000000carol',
      label: 'Security Audit Retainer — 6 Monthly Tranches',
      total: 18_000_000,
      start: now - 20 * 86400,
      cliff: now - 20 * 86400,
      end: now + 10 * 86400,
      shape: 'stepped',
      steps: 6,
      withdrawn: 9_000_000,
      cancelable: true,
      canceled: false,
      canceledAt: 0,
      vestedAtCancel: 0,
      createdAt: now - 20 * 86400,
      settled: false,
    },
    {
      id: 1,
      sender: 'g1hourglass8treasury00000000000000000vault',
      recipient: 'g1ops00000maintainer00000000000000000dave',
      label: 'Validator Ops Payroll — Linear + 20% Cliff',
      total: 10_000_000,
      start: now - 180,
      cliff: now - 100,
      end: now + 220,
      shape: 'linear',
      steps: 0,
      withdrawn: 1_500_000,
      cancelable: true,
      canceled: false,
      canceledAt: 0,
      vestedAtCancel: 0,
      createdAt: now - 180,
      settled: false,
    },
  ]

  const streams: StreamRecord[] = raw.map((r) => {
    const v = Number(
      vestedAtExact(
        {
          total: BigInt(r.total),
          start: r.start,
          cliff: r.cliff,
          end: r.end,
          shape: r.shape,
          steps: r.steps,
        },
        now,
      ),
    )
    const claimable = Math.max(0, v - r.withdrawn)
    const remaining = Math.max(0, r.total - r.withdrawn)
    const refundable = r.cancelable && now < r.end ? Math.max(0, r.total - v) : 0
    const progressBps = Math.floor((v * 10000) / r.total)
    return {
      ...r,
      vested: v,
      claimable,
      remaining,
      refundable,
      progressBps,
      status: now < r.cliff ? 'cliff_locked' : now >= r.end ? 'completed' : 'streaming',
      now,
    }
  })

  const totalDeposited = streams.reduce((a, s) => a + s.total, 0)
  const totalWithdrawn = streams.reduce((a, s) => a + s.withdrawn, 0)
  const trackedLiability = totalDeposited - totalWithdrawn

  return {
    overview: {
      realmPath,
      realmAddr: 'g1preview0hourglass0vault0000000000000000',
      height: chainHeight || 1667600,
      now,
      totalStreams: streams.length,
      activeStreams: streams.length,
      totalDeposited,
      totalWithdrawn,
      totalRefunded: 0,
      trackedLiability,
      vaultBalance: trackedLiability,
      solvent: true,
    },
    streams,
  }
}
