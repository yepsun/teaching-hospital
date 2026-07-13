import type { CompetencyRadar as CompetencyRadarType } from '../types'

interface CompetencyRadarProps {
  radar: CompetencyRadarType;
  size?: number;
}

const LABELS: Record<string, string> = {
  history_taking: '问诊完整性',
  diagnosis: '鉴别诊断',
  communication: '沟通共情',
  efficiency: '临床效率',
}

const COLORS: Record<string, string> = {
  history_taking: '#4ECDC4',
  diagnosis: '#6BC4B3',
  communication: '#F5B041',
  efficiency: '#FF6B6B',
}

export default function CompetencyRadar({ radar }: CompetencyRadarProps) {
  const entries = Object.entries(radar) as [string, number][]

  return (
    <div className="toon-radar">
      {entries.map(([key, value]) => (
        <div key={key} className="toon-radar-item">
          <div className="toon-radar-label">
            <span>{LABELS[key] || key}</span>
            <span style={{ fontWeight: 800, color: COLORS[key] }}>{value.toFixed(1)}</span>
          </div>
          <div className="toon-radar-track">
            <div
              className="toon-radar-fill"
              style={{
                width: `${Math.min(value, 100)}%`,
                background: COLORS[key],
              }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}
