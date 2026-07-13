import type { DomainScore } from '../types'

interface RadarChartProps {
  data: Record<string, DomainScore>;
  size?: number;
}

const FIXED_ORDER = [
  '病史采集',
  '体格检查',
  '辅助检查',
  '诊断与处置',
  '病历书写',
  '医患沟通',
]

const COLOR = '#3b82f6'
const FILL = 'rgba(59, 130, 246, 0.25)'
const GRID = '#cbd5e1'
const TEXT = '#334155'

export default function RadarChart({ data, size = 280 }: RadarChartProps) {
  const cx = size / 2
  const cy = size / 2
  const radius = size * 0.36
  const levels = 4

  const ordered = FIXED_ORDER.map((key) => ({
    key,
    score: data[key] ?? { raw: 0, max: 100, verdict: 'missed' },
  })).filter((_, i) => i < 6)

  const count = ordered.length
  if (count === 0) return null

  const angleFor = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / count

  const pointFor = (i: number, r: number) => {
    const a = angleFor(i)
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
  }

  // 网格线
  const gridPolygons = []
  for (let lv = 1; lv <= levels; lv++) {
    const r = (radius * lv) / levels
    const pts = ordered.map((_, i) => {
      const p = pointFor(i, r)
      return `${p.x},${p.y}`
    })
    gridPolygons.push(pts.join(' '))
  }

  // 轴线
  const axes = ordered.map((_, i) => {
    const end = pointFor(i, radius)
    return { x1: cx, y1: cy, x2: end.x, y2: end.y }
  })

  // 数据多边形
  const dataPoints = ordered.map((item, i) => {
    const ratio = Math.min(1, item.score.raw / item.score.max)
    return pointFor(i, radius * ratio)
  })
  const dataPolygon = dataPoints.map((p) => `${p.x},${p.y}`).join(' ')

  // 标签位置（稍远一些）
  const labels = ordered.map((item, i) => {
    const p = pointFor(i, radius + 22)
    return { x: p.x, y: p.y, text: item.key, value: `${item.score.raw.toFixed(0)}` }
  })

  return (
    <svg width={size} height={size} style={{ display: 'block', margin: '0 auto' }}>
      {/* 背景网格 */}
      {gridPolygons.map((pts, idx) => (
        <polygon
          key={idx}
          points={pts}
          fill="none"
          stroke={GRID}
          strokeWidth={1}
        />
      ))}
      {/* 轴线 */}
      {axes.map((a, idx) => (
        <line
          key={idx}
          x1={a.x1}
          y1={a.y1}
          x2={a.x2}
          y2={a.y2}
          stroke={GRID}
          strokeWidth={1}
        />
      ))}
      {/* 数据区域 */}
      <polygon
        points={dataPolygon}
        fill={FILL}
        stroke={COLOR}
        strokeWidth={2.5}
      />
      {/* 数据点 */}
      {dataPoints.map((p, idx) => (
        <circle key={idx} cx={p.x} cy={p.y} r={4} fill={COLOR} stroke="#fff" strokeWidth={1.5} />
      ))}
      {/* 标签 */}
      {labels.map((l, idx) => (
        <text
          key={idx}
          x={l.x}
          y={l.y}
          textAnchor="middle"
          dominantBaseline="middle"
          style={{
            fontSize: 12,
            fontWeight: 700,
            fill: TEXT,
            fontFamily: 'var(--toon-font), sans-serif',
          }}
        >
          {l.text}
        </text>
      ))}
      {/* 中心分数标签 */}
      <text
        x={cx}
        y={cy + 4}
        textAnchor="middle"
        dominantBaseline="middle"
        style={{
          fontSize: 14,
          fontWeight: 800,
          fill: COLOR,
          fontFamily: 'var(--toon-font-display), sans-serif',
        }}
      >
        六维
      </text>
    </svg>
  )
}
