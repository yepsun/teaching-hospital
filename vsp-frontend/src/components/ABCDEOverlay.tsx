import { useState, useEffect } from 'react'
import type { ABCDEBaseline } from '../types'
import { X, ChevronDown, ChevronUp, CheckCircle2, Circle, ArrowLeft } from 'lucide-react'

interface ABCDEOverlayProps {
  abcdeBaseline: ABCDEBaseline | undefined;
  onSubmit: (data: Record<string, string[]>) => void;
  onClose: () => void;
  initialSelections?: Record<string, string[]> | null;
  isSubmitted?: boolean;
}

const ABCDE_ITEMS = [
  {
    key: 'airway',
    title: 'A - Airway（气道）',
    color: '#dc2626',
    checks: [
      '观察气道是否通畅',
      '检查口腔内有无异物、分泌物',
      '听诊有无异常呼吸音（喘鸣、鼾声）',
      '评估是否需要气道保护/插管',
    ],
  },
  {
    key: 'breathing',
    title: 'B - Breathing（呼吸）',
    color: '#ea580c',
    checks: [
      '观察呼吸频率、节律、深度',
      '听诊双肺呼吸音',
      '检查有无呼吸困难、发绀',
      '评估SpO2及是否需要氧疗',
    ],
  },
  {
    key: 'circulation',
    title: 'C - Circulation（循环）',
    color: '#ca8a04',
    checks: [
      '测量血压、心率',
      '检查皮肤颜色、温度、湿度',
      '评估毛细血管再充盈时间（CRT）',
      '检查有无出血、休克征象',
    ],
  },
  {
    key: 'disability',
    title: 'D - Disability（意识）',
    color: '#16a34a',
    checks: [
      '评估意识状态（GCS/AVPU）',
      '检查瞳孔大小、对光反射',
      '评估定向力、言语反应',
      '检查有无肢体活动障碍',
    ],
  },
  {
    key: 'exposure',
    title: 'E - Exposure（暴露）',
    color: '#2563eb',
    checks: [
      '充分暴露患者全身检查',
      '测量体温',
      '检查皮肤有无皮疹、瘀点瘀斑、外伤',
      '检查有无隐匿性出血',
    ],
  },
]

// 关键词映射：根据基线评估文本推断哪些检查项是关键的
const KEYWORD_MAP: Record<string, Record<string, string[]>> = {
  airway: {
    '观察气道是否通畅': ['通畅', '梗阻', '阻塞', '狭窄', '不畅'],
    '检查口腔内有无异物、分泌物': ['异物', '分泌物', '呕吐物', '痰液'],
    '听诊有无异常呼吸音（喘鸣、鼾声）': ['喘鸣', '鼾声', '呼吸音', '啰音'],
    '评估是否需要气道保护/插管': ['插管', '气道保护', 'GCS', '昏迷', '保护', '气道梗阻'],
  },
  breathing: {
    '观察呼吸频率、节律、深度': ['呼吸', '频率', '节律', '深度', '呼吸急促', '呼吸困难', '气促'],
    '听诊双肺呼吸音': ['啰音', '呼吸音', '湿啰音', '干啰音', '哮鸣音', '呼吸音减弱'],
    '检查有无呼吸困难、发绀': ['困难', '发绀', '气促', '窘迫', '呼吸费力', '口唇紫绀'],
    '评估SpO2及是否需要氧疗': ['SpO2', '氧', '饱和度', '吸氧', '低氧', '血氧'],
  },
  circulation: {
    '测量血压、心率': ['血压', '心率', '心律', '脉', 'BP', 'HR', '脉搏'],
    '检查皮肤颜色、温度、湿度': ['皮肤', '湿冷', '苍白', '发绀', '温度', '湿度', '花斑', '冰冷', '出汗'],
    '评估毛细血管再充盈时间（CRT）': ['CRT', '毛细血管', '再充盈'],
    '检查有无出血、休克征象': ['出血', '休克', '低血压', '灌注不足', '容量不足', '血压低', '脉压差'],
  },
  disability: {
    '评估意识状态（GCS/AVPU）': ['GCS', '意识', 'AVPU', '昏迷', '嗜睡', '模糊', '烦躁', '谵妄', '嗜睡', '昏睡'],
    '检查瞳孔大小、对光反射': ['瞳孔', '对光', '散大', '缩小', '不等', '对光反射'],
    '评估定向力、言语反应': ['定向', '言语', '反应', '应答', '对答', '言语不清', '对答切题'],
    '检查有无肢体活动障碍': ['活动', '偏瘫', '肢体', '运动', '肌力', '瘫痪', '活动障碍', '抽搐'],
  },
  exposure: {
    '充分暴露患者全身检查': ['暴露', '全身', '脱衣', '检视'],
    '测量体温': ['体温', '发热', '低体温', '高热', '寒战', '摄氏', '温度'],
    '检查皮肤有无皮疹、瘀点瘀斑、外伤': ['皮疹', '瘀点', '瘀斑', '外伤', '出血点', '紫癜', '挫伤', '皮损'],
    '检查有无隐匿性出血': ['隐匿', '出血', '瘀斑', '血肿', '隐性', '隐匿性'],
  },
}

interface FeedbackItem {
  dimension: string;
  color: string;
  missed: string[];
  correct: string[];
  extra: string[];
  baseline: string;
}

function computeFeedback(
  baseline: ABCDEBaseline | undefined,
  selections: Record<string, string[]>
): FeedbackItem[] {
  if (!baseline) return []

  return ABCDE_ITEMS.map(section => {
    const baselineText = (baseline as any)[section.key] || ''
    const expected = section.checks.filter(check => {
      const keywords = KEYWORD_MAP[section.key]?.[check] || []
      return keywords.some(kw => baselineText.includes(kw))
    })
    const selected = selections[section.key] || []
    const missed = expected.filter(c => !selected.includes(c))
    const correct = expected.filter(c => selected.includes(c))
    const extra = selected.filter(c => !expected.includes(c))
    return {
      dimension: section.title,
      color: section.color,
      missed,
      correct,
      extra,
      baseline: baselineText,
    }
  })
}

// 从基线文本中提取与某个检查项对应的患者结果片段
function extractFinding(
  checkItem: string,
  baselineText: string,
  sectionKey: string
): string {
  if (!baselineText) return ''
  const keywords = KEYWORD_MAP[sectionKey]?.[checkItem] || []
  if (keywords.length === 0) return ''

  // 按中文标点分割成片段
  const segments = baselineText.split(/([。，；！？、])/)
  const findings: string[] = []

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i].trim()
    if (!seg || /[。，；！？、]/.test(seg)) continue
    // 如果该片段包含任意关键词，则收录
    if (keywords.some(kw => seg.includes(kw))) {
      if (!findings.includes(seg)) {
        findings.push(seg)
      }
    }
  }

  return findings.join('，')
}

export default function ABCDEOverlay({ abcdeBaseline, onSubmit, onClose, initialSelections, isSubmitted }: ABCDEOverlayProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    airway: true, breathing: false, circulation: false, disability: false, exposure: false,
  })
  const [selections, setSelections] = useState<Record<string, string[]>>(() => ({
    airway: initialSelections?.airway || [],
    breathing: initialSelections?.breathing || [],
    circulation: initialSelections?.circulation || [],
    disability: initialSelections?.disability || [],
    exposure: initialSelections?.exposure || [],
  }))
  const [showFeedback, setShowFeedback] = useState(false)
  // 实时计算反馈：勾选时立即显示患者结果
  const feedback = computeFeedback(abcdeBaseline, selections)

  const toggleExpand = (key: string) => {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }))
  }

  const toggleCheck = (key: string, item: string) => {
    if (isSubmitted) return
    setSelections(prev => {
      const current = prev[key] || []
      if (current.includes(item)) {
        return { ...prev, [key]: current.filter(i => i !== item) }
      }
      return { ...prev, [key]: [...current, item] }
    })
  }

  const allKeys = ABCDE_ITEMS.map(i => i.key)
  const completedKeys = allKeys.filter(key => (selections[key] || []).length >= 2)
  const isComplete = completedKeys.length === allKeys.length

  const handleSubmitClick = () => {
    setShowFeedback(true)
  }

  const handleConfirmFeedback = () => {
    setShowFeedback(false)
    onSubmit(selections)
  }

  const totalMissed = feedback.reduce((sum, f) => sum + f.missed.length, 0)
  const totalCorrect = feedback.reduce((sum, f) => sum + f.correct.length, 0)

  return (
    <div className="toon-modal-overlay" onClick={onClose}>
      <div className="toon-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, width: '90vw', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button className="toon-btn toon-btn-ghost" onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ArrowLeft size={18} /> 返回
            </button>
            <h2 style={{ margin: 0, fontSize: 20, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
              ABCDE 首诊评估
            </h2>
          </div>
        </div>

        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 700, lineHeight: 1.5 }}>
          {isSubmitted
            ? '以下是您的评估结果与标准答案对照。'
            : '请根据病例信息，对每个维度至少完成2项关键评估后勾选。勾选后即刻显示该维度的患者结果。'
          }
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingRight: 4 }}>
          {ABCDE_ITEMS.map((section) => {
            const key = section.key
            const isOpen = expanded[key]
            const baselineText = abcdeBaseline ? (abcdeBaseline as any)[key] : ''
            const selected = selections[key] || []
            const fbItem = feedback.find(f => f.dimension === section.title)

            return (
              <div key={key} style={{
                border: `3px solid ${isOpen ? section.color : 'var(--toon-border)'}`,
                borderRadius: 'var(--toon-radius)',
                background: '#fff',
                overflow: 'hidden',
                transition: 'border-color 0.15s ease',
              }}>
                <button
                  onClick={() => toggleExpand(key)}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '12px 16px', background: 'transparent', border: 'none', cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{
                      width: 28, height: 28, borderRadius: '50%',
                      background: selected.length >= 2 ? section.color : '#e5e7eb',
                      color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 12, fontWeight: 800,
                    }}>
                      {selected.length >= 2 ? '✓' : key[0].toUpperCase()}
                    </span>
                    <span style={{ fontWeight: 800, fontSize: 14, color: section.color, fontFamily: 'var(--toon-font)' }}>
                      {section.title}
                    </span>
                  </div>
                  {isOpen ? <ChevronUp size={18} color="var(--toon-text-light)" /> : <ChevronDown size={18} color="var(--toon-text-light)" />}
                </button>

                {isOpen && (
                  <div style={{ padding: '0 16px 16px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {section.checks.map((check) => {
                        const checked = selected.includes(check)
                        const finding = extractFinding(check, baselineText, key)
                        return (
                          <div key={check}>
                            <label
                              style={{
                                display: 'flex', alignItems: 'center', gap: 10,
                                padding: '8px 10px', borderRadius: 'var(--toon-radius-sm)',
                                background: checked ? section.color + '10' : 'transparent',
                                border: `2px solid ${checked ? section.color : 'transparent'}`,
                                cursor: isSubmitted ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 700,
                                opacity: isSubmitted ? 0.9 : 1,
                                color: 'var(--toon-text)', fontFamily: 'var(--toon-font)',
                              }}
                            >
                              {checked ? (
                                <CheckCircle2 size={18} color={section.color} />
                              ) : (
                                <Circle size={18} color="#cbd5e1" />
                              )}
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCheck(key, check)}
                                style={{ display: 'none' }}
                              />
                              <span style={{ flex: 1 }}>{check}</span>
                            </label>
                            {/* 勾选后在选项下方显示对应的患者结果片段 */}
                            {checked && finding && (
                              <div style={{
                                marginLeft: 28, marginTop: 4, marginBottom: 2,
                                fontSize: 12, fontWeight: 700, color: section.color,
                                lineHeight: 1.4,
                              }}>
                                → {finding}
                              </div>
                            )}
                            {checked && !finding && (
                              <div style={{
                                marginLeft: 28, marginTop: 4, marginBottom: 2,
                                fontSize: 12, fontWeight: 700, color: '#94a3b8',
                                lineHeight: 1.4,
                              }}>
                                → 未见明显异常
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>


        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 20 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--toon-text-light)' }}>
            已完成 {completedKeys.length} / 5 个维度
          </span>
          <button
            className="toon-btn toon-btn-primary"
            disabled={!isComplete || showFeedback}
            onClick={isSubmitted ? () => onSubmit(selections) : handleSubmitClick}
            style={{ background: isComplete ? '#dc3545' : undefined, borderColor: isComplete ? '#dc3545' : undefined, opacity: isComplete ? 1 : 0.5 }}
          >
            {isSubmitted ? '已确认，继续' : '提交评估并查看反馈'}
          </button>
        </div>
      </div>

      {/* Feedback Modal */}
      {!isSubmitted && showFeedback && (
        <div className="toon-modal-overlay" style={{ zIndex: 200 }} onClick={() => setShowFeedback(false)}>
          <div className="toon-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '92vw', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
                ABCDE 评估反馈
              </h3>
              <button onClick={() => setShowFeedback(false)} style={{ width: 32, height: 32, borderRadius: '50%', border: '2px solid var(--toon-border)', background: '#f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{
              padding: 12, borderRadius: 'var(--toon-radius)',
              background: '#f0fdf4',
              border: '3px solid #86efac',
              marginBottom: 16,
            }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#166534' }}>
                共完成 {totalCorrect} 项关键检查。
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {feedback.map((f) => (
                <div key={f.dimension} style={{
                  border: '3px solid var(--toon-border)',
                  borderRadius: 'var(--toon-radius)', padding: 12, background: '#fff',
                }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: f.color, marginBottom: 8 }}>
                    {f.dimension}
                  </div>

                  {/* 患者结果 */}
                  <div style={{
                    background: f.color + '10', borderRadius: 'var(--toon-radius-sm)',
                    padding: '8px 10px', marginBottom: 10, fontSize: 12, fontWeight: 700,
                    color: f.color, border: `2px solid ${f.color}30`,
                  }}>
                    患者结果：{f.baseline}
                  </div>

                  {/* 已勾选项 */}
                  {f.correct.length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 11, fontWeight: 800, color: '#166534', marginBottom: 4 }}>已评估项目</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {f.correct.map(c => (
                          <span key={c} style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', background: '#dcfce7', color: '#166534', borderRadius: 'var(--toon-radius-pill)', border: '2px solid #86efac' }}>
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="toon-btn toon-btn-primary" onClick={handleConfirmFeedback}>
                确认并进入问诊
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
