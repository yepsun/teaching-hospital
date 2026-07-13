import { useState, useEffect } from 'react'
import { X, ChevronRight } from 'lucide-react'
import type { RegionalExam, RegionFinding, RegionStatus } from '../types'

interface BodyExamOverlayProps {
  regionalExam: RegionalExam | null;
  patientName: string;
  caseId: string;
  onClose: () => void;
}

const MAX_EXAMS = 3

const STATUS_BADGE: Record<RegionStatus, { label: string; bg: string; text: string; border: string }> = {
  normal: { label: '正常', bg: '#dcfce7', text: '#166534', border: '#86efac' },
  abnormal: { label: '异常', bg: '#fee2e2', text: '#991b1b', border: '#fca5a5' },
}

// ── 6 body regions rendered on the SVG figure ────────────────────────

interface RegionDef {
  key: keyof RegionalExam;
  shortLabel: string;
  color: string;
  bodyPath: string;
  activePath: string;
  labelX: number;
  labelY: number;
}

const BODY_REGIONS: RegionDef[] = [
  {
    key: 'spine_limbs',
    shortLabel: '脊柱四肢',
    color: '#8b5cf6',
    bodyPath: [
      // 左臂
      'M52,152 h16 v6 L30,236 h-14 v-6 Z',
      // 右臂
      'M188,152 h-16 v6 L210,236 h14 v-6 Z',
      // 左腿
      'M72,332 h14 v6 L56,432 h-14 v-6 Z',
      // 右腿
      'M168,332 h-14 v6 L184,432 h14 v-6 Z',
      // 脊柱
      'M112,142 h16 v188 h-16 z',
    ].join(' '),
    activePath: [
      'M48,148 h24 v10 L26,242 h-20 v-10 Z',
      'M192,148 h-24 v10 L214,242 h20 v-10 Z',
      'M76,328 h20 v10 L52,438 h-20 v-10 Z',
      'M164,328 h-20 v10 L188,438 h20 v-10 Z',
      'M108,138 h24 v196 h-24 z',
    ].join(' '),
    labelX: 120, labelY: 395,
  },
  {
    key: 'abdomen',
    shortLabel: '腹部',
    color: '#f59e0b',
    bodyPath: 'M60,242 h120 a22,22 0 0 1 22,22 v58 a22,22 0 0 1 -22,22 h-120 a22,22 0 0 1 -22,-22 v-58 a22,22 0 0 1 22,-22 z',
    activePath: 'M55,237 h130 a27,27 0 0 1 27,27 v63 a27,27 0 0 1 -27,27 h-130 a27,27 0 0 1 -27,-27 v-63 a27,27 0 0 1 27,-27 z',
    labelX: 120, labelY: 288,
  },
  {
    key: 'chest_lungs',
    shortLabel: '胸部',
    color: '#3b82f6',
    bodyPath: 'M55,144 h130 a16,16 0 0 1 16,16 v70 a16,16 0 0 1 -16,16 h-130 a16,16 0 0 1 -16,-16 v-70 a16,16 0 0 1 16,-16 z',
    activePath: 'M50,139 h140 a21,21 0 0 1 21,21 v78 a21,21 0 0 1 -21,21 h-140 a21,21 0 0 1 -21,-21 v-78 a21,21 0 0 1 21,-21 z',
    labelX: 178, labelY: 198,
  },
  {
    key: 'heart',
    shortLabel: '心脏',
    color: '#ef4444',
    bodyPath: 'M82,164 C82,154 92,150 102,154 C108,150 118,154 118,164 C118,180 102,194 102,194 C102,194 82,180 82,164 Z',
    activePath: 'M77,159 C77,147 90,144 102,150 C112,144 125,147 125,159 C125,178 102,200 102,200 C102,200 77,178 77,159 Z',
    labelX: 68, labelY: 180,
  },
  {
    key: 'neck',
    shortLabel: '颈部',
    color: '#06b6d4',
    bodyPath: 'M98,110 h44 v30 h-44 z',
    activePath: 'M94,106 h52 v38 h-52 z',
    labelX: 120, labelY: 128,
  },
  {
    key: 'head',
    shortLabel: '头部',
    color: '#eab308',
    bodyPath: 'M120,65 m-40,0 a40,43 0 1,0 80,0 a40,43 0 1,0 -80,0',
    activePath: 'M120,65 m-44,0 a44,47 0 1,0 88,0 a44,47 0 1,0 -88,0',
    labelX: 120, labelY: 70,
  },
  {
    key: 'skin',
    shortLabel: '皮肤',
    color: '#ec4899',
    bodyPath: [
      'M120,18',
      'C165,18 168,58 168,75',
      'C168,95 160,106 152,110',
      'C185,120 212,145 220,175',
      'C226,200 224,226 218,242',
      'C212,252 200,256 190,252',
      'C190,268 188,294 182,322',
      'C194,360 200,410 196,442',
      'C192,450 156,452 120,452',
      'C84,452 48,450 44,442',
      'C40,410 46,360 58,322',
      'C52,294 50,268 50,252',
      'C40,256 28,252 22,242',
      'C16,226 14,200 20,175',
      'C28,145 55,120 88,110',
      'C80,106 72,95 72,75',
      'C72,58 75,18 120,18',
      'Z',
    ].join(' '),
    activePath: [
      'M120,14',
      'C169,14 172,57 172,75',
      'C172,97 163,109 155,113',
      'C189,124 218,149 226,180',
      'C232,206 230,232 224,248',
      'C218,259 204,262 194,258',
      'C194,274 192,300 186,328',
      'C198,366 204,416 200,447',
      'C196,456 158,458 120,458',
      'C82,458 44,456 40,447',
      'C36,416 42,366 54,328',
      'C48,300 46,274 46,258',
      'C36,262 22,259 16,248',
      'C10,232 8,206 14,180',
      'C22,149 51,124 85,113',
      'C77,109 68,97 68,75',
      'C68,57 71,14 120,14',
      'Z',
    ].join(' '),
    labelX: 120, labelY: 468,
  },
]

const REGION_LABEL_MAP: Record<keyof RegionalExam, string> = {
  head: '头部', neck: '颈部', chest_lungs: '胸部/肺', heart: '心脏',
  abdomen: '腹部', spine_limbs: '脊柱四肢', skin: '皮肤',
}

const ALL_REGION_KEYS = Object.keys(REGION_LABEL_MAP) as (keyof RegionalExam)[]

// ── Component ──────────────────────────────────────────────────────────

function getStorageKey(caseId: string) {
  return `vsp_body_exam_visited_${caseId}`
}

function loadVisited(caseId: string): Set<keyof RegionalExam> {
  try {
    const raw = localStorage.getItem(getStorageKey(caseId))
    if (raw) {
      const arr = JSON.parse(raw) as (keyof RegionalExam)[]
      return new Set(arr)
    }
  } catch {}
  return new Set()
}

function saveVisited(caseId: string, keys: Set<keyof RegionalExam>) {
  try {
    localStorage.setItem(getStorageKey(caseId), JSON.stringify(Array.from(keys)))
  } catch {}
}

export default function BodyExamOverlay({ regionalExam, patientName, caseId, onClose }: BodyExamOverlayProps) {
  const [selectedKey, setSelectedKey] = useState<keyof RegionalExam | null>(null)
  const [hoveredKey, setHoveredKey] = useState<keyof RegionalExam | null>(null)
  const [visitedKeys, setVisitedKeys] = useState<Set<keyof RegionalExam>>(() => loadVisited(caseId))

  const examCount = visitedKeys.size
  const atLimit = examCount >= MAX_EXAMS

  const handleSelectRegion = (key: keyof RegionalExam) => {
    if (!regionalExam) return

    // Allow re-selecting already-visited regions without consuming a slot
    if (visitedKeys.has(key)) {
      setSelectedKey(key)
      return
    }

    // New region — check limit
    if (atLimit) return

    const next = new Set(visitedKeys)
    next.add(key)
    setVisitedKeys(next)
    saveVisited(caseId, next)
    setSelectedKey(key)
  }

  const selectedData: RegionFinding | null = selectedKey ? regionalExam?.[selectedKey] ?? null : null
  const badge = selectedData ? STATUS_BADGE[selectedData.status] : null

  return (
    <div className="toon-modal-overlay" onClick={onClose}>
      <div
        className="toon-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1100px, 98vw)',
          maxWidth: 'min(1100px, 98vw)',
          maxHeight: '96vh',
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* ── Header ── */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 22px',
          borderBottom: '3px solid var(--toon-border)',
          background: 'linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)',
          color: '#fff', flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 12,
              background: 'rgba(255,255,255,0.18)',
              border: '2px solid rgba(255,255,255,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 20,
            }}>
              🩺
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, fontFamily: 'var(--toon-font-display)', letterSpacing: 0.5 }}>
                体格检查
              </div>
              <div style={{ fontSize: 12, opacity: 0.85, fontWeight: 600, marginTop: 1 }}>
                {patientName}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              width: 34, height: 34, borderRadius: '50%',
              border: '2px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.12)',
              color: '#fff', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={17} />
          </button>
        </div>

        {/* ── Body ── */}
        {!regionalExam ? (
          <div style={{ padding: 72, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, flex: 1 }}>
            <div style={{
              width: 52, height: 52, borderRadius: '50%',
              background: '#fee2e2', border: '3px solid #fca5a5',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 24,
            }}>
              !
            </div>
            <p style={{ fontSize: 14, fontWeight: 700, color: '#991b1b', margin: 0 }}>
              该病例暂无体格检查数据
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {/* ══════ Left: Body diagram ══════ */}
            <div style={{
              width: '46%', flexShrink: 0,
              borderRight: '3px solid var(--toon-border)',
              background: 'linear-gradient(180deg, #f1f5f9 0%, #e2e8f0 100%)',
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              padding: '20px 16px 12px', overflow: 'hidden',
              position: 'relative',
            }}>
              <div style={{
                position: 'absolute', inset: 0, opacity: 0.04,
                backgroundImage: 'radial-gradient(circle, #1e293b 1px, transparent 1px)',
                backgroundSize: '16px 16px',
                pointerEvents: 'none',
              }} />

              <svg
                viewBox="0 0 240 480"
                style={{ width: '100%', maxHeight: '100%', maxWidth: 280, position: 'relative', zIndex: 1 }}
              >
                <defs>
                  <filter id="bodyShadow">
                    <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#00000022" />
                  </filter>
                </defs>

                {/* Body silhouette background */}
                <path
                  d={[
                    // head
                    'M120,65 m-40,0 a40,43 0 1,0 80,0 a40,43 0 1,0 -80,0',
                    // neck
                    'M98,110 h44 v30 h-44 z',
                    // chest
                    'M55,144 h130 a16,16 0 0 1 16,16 v70 a16,16 0 0 1 -16,16 h-130 a16,16 0 0 1 -16,-16 v-70 a16,16 0 0 1 16,-16 z',
                    // abdomen
                    'M60,242 h120 a22,22 0 0 1 22,22 v58 a22,22 0 0 1 -22,22 h-120 a22,22 0 0 1 -22,-22 v-58 a22,22 0 0 1 22,-22 z',
                    // left arm
                    'M52,152 h16 v6 L30,236 h-14 v-6 Z',
                    // right arm
                    'M188,152 h-16 v6 L210,236 h14 v-6 Z',
                    // left leg
                    'M72,332 h14 v6 L56,432 h-14 v-6 Z',
                    // right leg
                    'M168,332 h-14 v6 L184,432 h14 v-6 Z',
                    // spine
                    'M112,142 h16 v188 h-16 z',
                  ].join(' ')}
                  fill="#ffffff"
                  fillOpacity="0.3"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />

                {/* Interactive body regions */}
                {BODY_REGIONS.map((region) => {
                  const isSelected = selectedKey === region.key
                  const isHovered = hoveredKey === region.key && !isSelected
                  const isVisited = visitedKeys.has(region.key)
                  const isLocked = atLimit && !isVisited && !isSelected
                  const regionData = regionalExam?.[region.key]
                  const isAbnormal = regionData?.status === 'abnormal'

                  let fillAlpha: number
                  let strokeColor: string
                  let strokeWidth: number
                  let pathD: string
                  let textColor: string

                  if (isSelected) {
                    fillAlpha = 0.7
                    strokeColor = (isVisited && isAbnormal) ? '#dc2626' : '#2563eb'
                    strokeWidth = 3
                    pathD = region.activePath || region.bodyPath
                    textColor = '#0f172a'
                  } else if (isVisited && isAbnormal) {
                    fillAlpha = 0.4
                    strokeColor = '#f87171'
                    strokeWidth = 2
                    pathD = region.bodyPath
                    textColor = '#7f1d1d'
                  } else if (isHovered && !isLocked) {
                    fillAlpha = 0.5
                    strokeColor = region.color
                    strokeWidth = 2.5
                    pathD = region.activePath || region.bodyPath
                    textColor = '#475569'
                  } else if (isVisited) {
                    fillAlpha = 0.35
                    strokeColor = '#94a3b8'
                    strokeWidth = 2
                    pathD = region.bodyPath
                    textColor = '#64748b'
                  } else if (isLocked) {
                    fillAlpha = 0.1
                    strokeColor = '#d1d5db'
                    strokeWidth = 1
                    pathD = region.bodyPath
                    textColor = '#d1d5db'
                  } else {
                    fillAlpha = 0.22
                    strokeColor = '#94a3b8'
                    strokeWidth = 1.5
                    pathD = region.bodyPath
                    textColor = '#475569'
                  }

                  const isSkin = region.key === 'skin'

                  return (
                    <g key={region.key}>
                      {/* Skin: invisible wide hit-area behind the visible dashed stroke */}
                      {isSkin && (
                        <path
                          d={pathD}
                          fill="transparent"
                          stroke="transparent"
                          strokeWidth={22}
                          strokeLinejoin="round"
                          style={{ cursor: isLocked && !isVisited ? 'not-allowed' : 'pointer' }}
                          onClick={() => handleSelectRegion(region.key)}
                          onMouseEnter={() => setHoveredKey(region.key)}
                          onMouseLeave={() => setHoveredKey(null)}
                        />
                      )}
                      <path
                        d={pathD}
                        fill={isSkin ? 'none' : region.color}
                        fillOpacity={isSkin ? 0 : fillAlpha}
                        stroke={strokeColor}
                        strokeWidth={isSkin ? (isSelected ? 3 : isHovered ? 2.5 : 2) : strokeWidth}
                        strokeDasharray={isSkin ? '7,5' : undefined}
                        strokeLinejoin="round"
                        filter={isSelected ? 'url(#bodyShadow)' : undefined}
                        style={{
                          transition: 'all 180ms ease',
                          pointerEvents: 'none',
                        }}
                      />
                      <text
                        x={region.labelX}
                        y={region.labelY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={isLocked && !isVisited ? '#d1d5db' : textColor}
                        fontSize={isSkin ? 12 : region.key === 'heart' ? 12 : region.key === 'neck' ? 11 : 13}
                        fontWeight={isSelected ? 800 : isVisited ? 600 : 700}
                        fontFamily="var(--toon-font)"
                        style={{ pointerEvents: 'none', userSelect: 'none' }}
                      >
                        {region.shortLabel}
                      </text>
                    </g>
                  )
                })}
              </svg>

            </div>

            {/* ══════ Right: Findings panel ══════ */}
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              overflowY: 'auto', minHeight: 0,
            }}>
              {selectedData ? (
                <div style={{ padding: 22, display: 'flex', flexDirection: 'column', height: '100%' }}>
                  {/* Selected region header — with bright status badge after examination */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16,
                    flexShrink: 0,
                  }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: 12,
                      background: badge?.bg,
                      border: `3px solid ${badge?.border}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 22, boxShadow: 'var(--toon-shadow-sm)',
                    }}>
                      {selectedData.status === 'abnormal' ? '⚠️' : '✅'}
                    </div>
                    <div>
                      <h3 style={{
                        margin: 0, fontSize: 19, fontWeight: 800,
                        fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)',
                        letterSpacing: 0.5,
                      }}>
                        {REGION_LABEL_MAP[selectedKey!]}
                      </h3>
                      <span style={{
                        display: 'inline-block', marginTop: 3,
                        fontSize: 11, fontWeight: 800, padding: '3px 12px',
                        borderRadius: 'var(--toon-radius-pill)',
                        background: badge?.bg, color: badge?.text,
                        border: `2px solid ${badge?.border}`,
                        letterSpacing: 0.5,
                      }}>
                        {badge?.label}
                      </span>
                    </div>
                  </div>

                  {/* Findings text — student judges normal/abnormal from content */}
                  <div style={{
                    flex: 1,
                    background: '#fff',
                    border: '3px solid var(--toon-border)',
                    borderRadius: 'var(--toon-radius)',
                    boxShadow: 'var(--toon-shadow-sm)',
                    padding: 18,
                    fontSize: 14, fontWeight: 600,
                    lineHeight: 2, color: 'var(--toon-text)',
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'var(--toon-font)',
                    overflowY: 'auto',
                  }}>
                    {selectedData.findings}
                  </div>

                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    marginTop: 14, padding: '10px 14px',
                    background: 'var(--toon-accent)', borderRadius: 'var(--toon-radius)',
                    border: '2px solid var(--toon-border)', flexShrink: 0,
                  }}>
                    <ChevronRight size={14} style={{ color: 'var(--toon-text-light)' }} />
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--toon-text-light)' }}>
                      点击人体图切换部位
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{
                  flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--toon-text-light)', fontSize: 14, fontWeight: 700,
                  textAlign: 'center', lineHeight: 2, padding: 40,
                }}>
                  <div>
                    <div style={{ fontSize: 48, marginBottom: 12, opacity: 0.6 }}>👆</div>
                     点击左侧人体图<br />选择需要检查的部位<br />
                    <span style={{ fontSize: 12, opacity: 0.7 }}>
                      （最多可选 {MAX_EXAMS} 个部位）
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Footer ── */}
        <div style={{
          padding: '12px 22px',
          borderTop: '3px solid var(--toon-border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0, background: '#fafafa',
        }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: atLimit ? 'var(--toon-secondary)' : 'var(--toon-text-light)' }}>
            {atLimit
              ? `已达检查上限（${MAX_EXAMS}/${MAX_EXAMS}）`
              : `已检查 ${examCount}/${MAX_EXAMS} 部位`
            }
          </span>
          <button className="toon-btn toon-btn-ghost" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
