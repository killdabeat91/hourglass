import { SHAPE_META, type CurveShape } from '../lib/curves'

interface Props {
  shape: CurveShape
  steps?: number
  progress?: number
  width?: number
  height?: number
}

export function CurveSparkline({
  shape,
  steps = 4,
  progress = 0.5,
  width = 56,
  height = 22,
}: Props) {
  const pad = 3
  const w = width - pad * 2
  const h = height - pad * 2
  const color = SHAPE_META[shape].color

  const evalY = (t: number) => {
    let r = t
    if (shape === 'stepped') {
      const n = Math.max(2, Math.min(12, steps || 4))
      r = Math.floor(t * n) / n
    } else if (shape === 'backloaded') {
      r = t * t
    } else if (shape === 'frontloaded') {
      r = 1 - (1 - t) * (1 - t)
    }
    return pad + h - r * h
  }

  const pts: Array<[number, number]> = []
  if (shape === 'stepped') {
    const n = Math.max(2, Math.min(12, steps || 4))
    pts.push([pad, pad + h])
    for (let k = 1; k <= n; k++) {
      const x = pad + (k / n) * w
      const prevY = pad + h - ((k - 1) / n) * h
      const curY = pad + h - (k / n) * h
      pts.push([x, prevY])
      pts.push([x, curY])
    }
  } else {
    for (let i = 0; i <= 20; i++) {
      const t = i / 20
      pts.push([pad + t * w, evalY(t)])
    }
  }

  const dFull = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const clamped = Math.max(0, Math.min(1, progress))
  const curX = pad + clamped * w
  const curY = evalY(clamped)

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0">
      <path d={dFull} fill="none" stroke="var(--hg-chart-guide)" strokeWidth="1.25" />
      <path d={dFull} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={curX} cy={curY} r="2.2" fill={color} />
    </svg>
  )
}
