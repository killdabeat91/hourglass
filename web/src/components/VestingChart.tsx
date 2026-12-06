import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  SHAPE_META,
  buildCurveSeries,
  formatGnot,
  type CurveSchedule,
} from '../lib/curves'

interface Props {
  schedule: CurveSchedule
  effectiveNow: number
  withdrawnUgnot?: number
  height?: number
}

export function VestingChart({
  schedule,
  effectiveNow,
  withdrawnUgnot = 0,
  height = 248,
}: Props) {
  const meta = SHAPE_META[schedule.shape]
  const data = buildCurveSeries(schedule, effectiveNow, 64)
  const duration = Math.max(1, schedule.end - schedule.start)
  const cliff = schedule.cliff > 0 ? schedule.cliff : schedule.start
  const cliffPct =
    cliff > schedule.start && cliff < schedule.end
      ? Math.round(((cliff - schedule.start) / duration) * 1000) / 10
      : null
  const nowPct =
    effectiveNow > schedule.start && effectiveNow < schedule.end
      ? Math.round(((effectiveNow - schedule.start) / duration) * 1000) / 10
      : null
  const withdrawnGnot = withdrawnUgnot > 0 ? withdrawnUgnot / 1_000_000 : null
  const totalGnot = Number(schedule.total) / 1_000_000
  const gradId = `hg-fill-${schedule.shape}-${schedule.start}`

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 2 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={meta.color} stopOpacity={0.16} />
              <stop offset="100%" stopColor={meta.color} stopOpacity={0.01} />
            </linearGradient>
          </defs>

          <CartesianGrid stroke="var(--hg-chart-grid)" strokeDasharray="2 3" vertical={false} />

          <XAxis
            dataKey="pct"
            type="number"
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
            stroke="var(--hg-ink-faint)"
            tick={{ fontSize: 11, fill: 'var(--hg-ink-faint)', fontFamily: 'Geist' }}
            axisLine={{ stroke: 'var(--hg-line)' }}
            tickLine={false}
          />
          <YAxis
            domain={[0, Math.max(0.0001, totalGnot)]}
            tickFormatter={(v) => `${Number(v).toFixed(totalGnot < 10 ? 2 : 0)}`}
            stroke="var(--hg-ink-faint)"
            tick={{ fontSize: 11, fill: 'var(--hg-ink-faint)', fontFamily: 'Geist' }}
            axisLine={false}
            tickLine={false}
            width={46}
          />

          <Tooltip
            cursor={{ stroke: 'var(--hg-line-strong)', strokeWidth: 1 }}
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) return null
              const pt = payload[0].payload as {
                pct: number
                label: string
                vestedGnot: number
                vestedPct: number
              }
              return (
                <div className="rounded border border-line bg-surface px-3 py-2 shadow-sm">
                  <div className="flex items-center justify-between gap-4 text-xs text-ink-muted">
                    <span>{pt.label}</span>
                    <span className="tabular-nums">{pt.pct.toFixed(1)}%</span>
                  </div>
                  <div className="mt-1 text-sm font-semibold tracking-tight tabular-nums text-ink">
                    {formatGnot(Math.round(pt.vestedGnot * 1_000_000), 4)} GNOT
                  </div>
                  <div className="text-xs tabular-nums text-ink-faint">
                    {pt.vestedPct.toFixed(2)}% vested
                  </div>
                </div>
              )
            }}
          />

          <Area
            type={schedule.shape === 'stepped' ? 'stepAfter' : 'monotone'}
            dataKey="vestedGnot"
            stroke="var(--hg-chart-guide)"
            strokeWidth={1.25}
            strokeDasharray="4 3"
            fill="transparent"
            isAnimationActive={false}
          />

          <Area
            type={schedule.shape === 'stepped' ? 'stepAfter' : 'monotone'}
            dataKey="unlockedGnot"
            stroke={meta.color}
            strokeWidth={2}
            fill={`url(#${gradId})`}
            connectNulls={false}
            isAnimationActive={false}
          />

          {cliffPct !== null && (
            <ReferenceLine
              x={cliffPct}
              stroke="var(--hg-accent)"
              strokeDasharray="3 3"
              strokeWidth={1}
              label={{
                value: 'CLIFF',
                position: 'insideTopRight',
                fill: 'var(--hg-accent)',
                fontSize: 10,
                fontFamily: 'Geist',
              }}
            />
          )}

          {nowPct !== null && (
            <ReferenceLine
              x={nowPct}
              stroke="var(--hg-ink)"
              strokeWidth={1}
              strokeDasharray="2 2"
              label={{
                value: 'NOW',
                position: 'insideTopLeft',
                fill: 'var(--hg-ink)',
                fontSize: 10,
                fontFamily: 'Geist',
              }}
            />
          )}

          {withdrawnGnot !== null && (
            <ReferenceLine
              y={withdrawnGnot}
              stroke="var(--hg-ink-muted)"
              strokeDasharray="2 3"
              strokeWidth={1}
              label={{
                value: `CLAIMED ${withdrawnGnot.toFixed(2)}`,
                position: 'insideBottomRight',
                fill: 'var(--hg-ink-muted)',
                fontSize: 10,
                fontFamily: 'Geist',
              }}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
