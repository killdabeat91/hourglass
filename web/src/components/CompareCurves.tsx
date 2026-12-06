import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  SHAPE_META,
  formatGnot,
  formatRate,
  instantaneousRatePerHour,
  vestedAtExact,
  type CurveShape,
} from '../lib/curves'

const ALL_SHAPES: CurveShape[] = ['linear', 'stepped', 'backloaded', 'frontloaded']

export function CompareCurves() {
  const [scrubPct, setScrubPct] = useState(50)
  const [steps, setSteps] = useState(6)
  const [totalGnot, setTotalGnot] = useState(100)

  const totalUgnot = BigInt(Math.round(totalGnot * 1_000_000))
  const start = 0
  const end = 30 * 86400

  const series = useMemo(() => {
    const pts = []
    for (let i = 0; i <= 100; i += 2) {
      const ts = Math.floor((end * i) / 100)
      pts.push({
        pct: i,
        linear: Number(vestedAtExact({ total: totalUgnot, start, cliff: 0, end, shape: 'linear', steps }, ts)) / 1_000_000,
        stepped: Number(vestedAtExact({ total: totalUgnot, start, cliff: 0, end, shape: 'stepped', steps }, ts)) / 1_000_000,
        backloaded: Number(vestedAtExact({ total: totalUgnot, start, cliff: 0, end, shape: 'backloaded', steps }, ts)) / 1_000_000,
        frontloaded: Number(vestedAtExact({ total: totalUgnot, start, cliff: 0, end, shape: 'frontloaded', steps }, ts)) / 1_000_000,
      })
    }
    return pts
  }, [totalUgnot, steps, end])

  const scrubTs = Math.floor((scrubPct / 100) * end)

  return (
    <div className="space-y-5">
      <div className="rounded-md border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <h2 className="text-sm font-semibold text-ink">Curve Comparison (30d Horizon)</h2>
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-ink-muted">
              <span>GNOT</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={totalGnot}
                onChange={(e) => setTotalGnot(Math.max(1, Number(e.target.value) || 1))}
                className="w-20 rounded border border-line bg-canvas px-2.5 py-1 font-mono text-ink outline-none focus:border-line-strong"
              />
            </label>
            <label className="flex items-center gap-2 text-ink-muted">
              <span>Tranches</span>
              <input
                type="number"
                min={2}
                max={24}
                value={steps}
                onChange={(e) => setSteps(Math.max(2, Math.min(24, Number(e.target.value) || 4)))}
                className="w-16 rounded border border-line bg-canvas px-2.5 py-1 font-mono text-ink outline-none focus:border-line-strong"
              />
            </label>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-4">
          <span className="w-20 shrink-0 text-xs font-medium tabular-nums text-ink-muted">
            t = {(scrubPct / 100).toFixed(2)}
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={scrubPct}
            onChange={(e) => setScrubPct(Number(e.target.value))}
            className="flex-1"
          />
          <span className="w-20 shrink-0 text-right text-xs font-medium tabular-nums text-ink">
            Day {((scrubPct / 100) * 30).toFixed(1)}
          </span>
        </div>

        <div className="mt-5 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 10, right: 16, left: 0, bottom: 2 }}>
              <CartesianGrid stroke="var(--hg-chart-grid)" strokeDasharray="2 3" vertical={false} />
              <XAxis
                dataKey="pct"
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 11, fill: 'var(--hg-ink-faint)', fontFamily: 'Geist' }}
                axisLine={{ stroke: 'var(--hg-line)' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'var(--hg-ink-faint)', fontFamily: 'Geist' }}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--hg-surface)',
                  border: '1px solid var(--hg-line)',
                  borderRadius: '4px',
                  fontFamily: 'Geist',
                  fontSize: '12px',
                  color: 'var(--hg-ink)',
                }}
                formatter={(val) => [`${Number(val).toFixed(4)} GNOT`]}
                labelFormatter={(l) => `${l}% elapsed`}
              />
              <ReferenceLine x={scrubPct} stroke="var(--hg-ink)" strokeDasharray="3 3" strokeWidth={1} />
              <Line type="monotone" dataKey="frontloaded" name="Frontloaded" stroke={SHAPE_META.frontloaded.color} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="linear" name="Linear" stroke={SHAPE_META.linear.color} strokeWidth={2} dot={false} />
              <Line type="stepAfter" dataKey="stepped" name={`Stepped (${steps})`} stroke={SHAPE_META.stepped.color} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="backloaded" name="Backloaded" stroke={SHAPE_META.backloaded.color} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border border-line bg-surface">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-line text-ink-faint">
              <th className="px-4 py-3 font-medium">Curve</th>
              <th className="px-4 py-3 font-medium">Formula</th>
              <th className="px-4 py-3 text-right font-medium">Unlocked ({scrubPct}%)</th>
              <th className="px-4 py-3 text-right font-medium">Share</th>
              <th className="px-4 py-3 text-right font-medium">Rate</th>
              <th className="px-4 py-3 font-medium">Use Case</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ALL_SHAPES.map((shape) => {
              const meta = SHAPE_META[shape]
              const unlocked = Number(
                vestedAtExact({ total: totalUgnot, start, cliff: 0, end, shape, steps }, scrubTs),
              )
              const share = totalUgnot > 0n ? (unlocked / Number(totalUgnot)) * 100 : 0
              const vel = instantaneousRatePerHour(
                { total: Number(totalUgnot), start, cliff: 0, end, shape },
                scrubTs,
              )
              return (
                <tr key={shape} className="hover:bg-subtle/60">
                  <td className="px-4 py-3 font-medium text-ink">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                      {meta.name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{meta.formula}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">
                    {formatGnot(unlocked, 3)} GNOT
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">
                    {share.toFixed(2)}%
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">
                    {shape === 'stepped' ? 'Discrete' : `${formatRate(vel)} GNOT/hr`}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{meta.useCase}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
