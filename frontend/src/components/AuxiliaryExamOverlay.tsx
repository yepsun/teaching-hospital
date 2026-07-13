import { useState, useMemo } from 'react'
import { X, ChevronRight, FlaskConical, Stethoscope, CheckCircle2, Trash2 } from 'lucide-react'
import type { StructuredAuxiliaryExam, TestResultItem } from '../types'

interface AuxiliaryExamOverlayProps {
  structuredAuxiliaryExam: StructuredAuxiliaryExam | null;
  patientName: string;
  caseId: string;
  onClose: () => void;
}

const MAX_TESTS = 5

const CATEGORY_ICONS: Record<string, string> = {
  '实验室检查': '🧪',
  '影像学检查': '🩻',
  '心电图': '💓',
  '其他': '📋',
}

const CATEGORY_COLORS: Record<string, string> = {
  '实验室检查': '#3b82f6',
  '影像学检查': '#8b5cf6',
  '心电图': '#ef4444',
  '其他': '#64748b',
}

function getStorageKey(caseId: string) {
  return `vsp_aux_exam_${caseId}`
}

function loadAuxState(caseId: string): Set<string> {
  try {
    const raw = localStorage.getItem(getStorageKey(caseId))
    if (raw) {
      const data = JSON.parse(raw)
      return new Set<string>(data.selectedTests || [])
    }
  } catch {}
  return new Set<string>()
}

function saveAuxState(caseId: string, selectedTests: Set<string>) {
  try {
    localStorage.setItem(getStorageKey(caseId), JSON.stringify({
      selectedTests: Array.from(selectedTests),
    }))
  } catch {}
}

export default function AuxiliaryExamOverlay({ structuredAuxiliaryExam, patientName, caseId, onClose }: AuxiliaryExamOverlayProps) {
  const initial = useMemo(() => loadAuxState(caseId), [caseId])
  const [selectedTests, setSelectedTests] = useState<Set<string>>(initial)
  const [viewingTest, setViewingTest] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState(false)

  const atLimit = selectedTests.size >= MAX_TESTS

  const testResultsMap = structuredAuxiliaryExam?.test_results ?? {}

  // Group predefined tests by category
  const groupedTests = useMemo(() => {
    const groups: Record<string, [string, TestResultItem][]> = {}
    Object.entries(testResultsMap).forEach(([name, result]) => {
      const cat = result.category || '其他'
      if (!groups[cat]) groups[cat] = []
      groups[cat].push([name, result])
    })
    return groups
  }, [testResultsMap])

  const categories = Object.keys(groupedTests)

  const handleToggleTest = (name: string) => {
    const next = new Set(selectedTests)
    if (next.has(name)) {
      // 已确认的项目不可取消
      if (confirmed) return
      next.delete(name)
    } else {
      if (atLimit) return
      next.add(name)
    }
    setSelectedTests(next)
    saveAuxState(caseId, next)
  }

  const handleViewResult = (name: string) => {
    setViewingTest(name)
  }

  const handleConfirm = () => {
    if (selectedTests.size === 0) return
    setConfirmed(true)
    // 默认展示第一个已选项目的结果
    const first = Array.from(selectedTests)[0]
    setViewingTest(first)
  }

  const currentResult: TestResultItem | null = viewingTest
    ? (testResultsMap[viewingTest] ?? { category: '其他', status: 'normal', findings: '未见异常。' })
    : null

  const isRequired = viewingTest ? (structuredAuxiliaryExam?.required_tests ?? []).includes(viewingTest) : false

  return (
    <div className="toon-modal-overlay" onClick={onClose}>
      <div
        className="toon-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1000px, 98vw)',
          maxWidth: 'min(1000px, 98vw)',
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
          background: 'linear-gradient(135deg, #0f766e 0%, #14b8a6 100%)',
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
              <FlaskConical size={20} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, fontFamily: 'var(--toon-font-display)', letterSpacing: 0.5 }}>
                检查检验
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
        {!structuredAuxiliaryExam ? (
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
              该病例暂无检查检验数据
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {/* ══════ Left: Test list ══════ */}
            <div style={{
              width: '46%', flexShrink: 0,
              borderRight: '3px solid var(--toon-border)',
              background: 'linear-gradient(180deg, #f0fdfa 0%, #e0f2fe 100%)',
              display: 'flex', flexDirection: 'column',
              padding: '16px 14px 12px', overflow: 'hidden',
            }}>
              {/* Counter */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                marginBottom: 12, padding: '8px 12px',
                background: '#fff', border: '2px solid var(--toon-border)',
                borderRadius: 'var(--toon-radius)', flexShrink: 0,
              }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: atLimit ? '#991b1b' : 'var(--toon-text)' }}>
                  {atLimit ? `已达开单上限（${MAX_TESTS}/${MAX_TESTS}）` : `已选择 ${selectedTests.size}/${MAX_TESTS} 项`}
                </span>
                <div style={{
                  width: 80, height: 8, borderRadius: 4,
                  background: '#e2e8f0', border: '1px solid #cbd5e1', overflow: 'hidden',
                }}>
                  <div style={{
                    width: `${(selectedTests.size / MAX_TESTS) * 100}%`,
                    height: '100%', background: atLimit ? '#ef4444' : '#14b8a6',
                    transition: 'width 0.2s ease',
                  }} />
                </div>
              </div>

              {/* Scrollable test list */}
              <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
                {categories.map((cat) => {
                  const tests = groupedTests[cat]
                  const color = CATEGORY_COLORS[cat] || '#64748b'
                  const icon = CATEGORY_ICONS[cat] || '📋'
                  return (
                    <div key={cat} style={{ marginBottom: 14 }}>
                      <div style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        marginBottom: 6, padding: '0 4px',
                      }}>
                        <span style={{ fontSize: 16 }}>{icon}</span>
                        <span style={{
                          fontSize: 12, fontWeight: 800, color,
                          letterSpacing: 0.5,
                        }}>
                          {cat}
                        </span>
                      </div>
                      {tests.map(([name, result]) => {
                        const checked = selectedTests.has(name)
                        const isLocked = !checked && atLimit
                        const isConfirmedLocked = checked && confirmed
                        return (
                          <div
                            key={name}
                            onClick={() => !isLocked && !isConfirmedLocked && handleToggleTest(name)}
                            style={{
                              display: 'flex', alignItems: 'center', gap: 8,
                              padding: '7px 10px', marginBottom: 4,
                              borderRadius: 'var(--toon-radius-sm)',
                              background: checked ? '#fff' : 'transparent',
                              border: checked ? `2px solid ${color}` : '2px solid transparent',
                              cursor: isLocked || isConfirmedLocked ? 'not-allowed' : 'pointer',
                              opacity: isLocked ? 0.45 : 1,
                              transition: 'all 0.12s ease',
                              userSelect: 'none',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              readOnly
                              style={{ cursor: isLocked || isConfirmedLocked ? 'not-allowed' : 'pointer', flexShrink: 0, pointerEvents: 'none' }}
                            />
                            <span style={{
                              fontSize: 12, fontWeight: 700,
                              color: checked ? 'var(--toon-text)' : 'var(--toon-text-light)',
                              flex: 1,
                            }}>
                              {name}
                            </span>
                            {checked && confirmed && (
                              <button
                                onClick={(e) => { e.stopPropagation(); handleViewResult(name) }}
                                style={{
                                  fontSize: 11, fontWeight: 700, color: '#fff',
                                  background: color, border: 'none',
                                  borderRadius: 'var(--toon-radius-pill)',
                                  padding: '2px 8px', cursor: 'pointer',
                                }}
                              >
                                查看
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )
                })}

              </div>
            </div>

            {/* ══════ Right: Result panel ══════ */}
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              overflowY: 'auto', minHeight: 0,
            }}>
              {!confirmed ? (
                /* ── 阶段一：选择模式，只显示已选列表 ── */
                <div style={{
                  flex: 1, display: 'flex', flexDirection: 'column',
                  padding: 22, minHeight: 0,
                }}>
                  <h3 style={{
                    margin: '0 0 14px 0', fontSize: 15, fontWeight: 800,
                    fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)',
                    letterSpacing: 0.5,
                  }}>
                    已选检查项目
                  </h3>

                  <div style={{
                    flex: 1, overflowY: 'auto', minHeight: 0,
                  }}>
                    {selectedTests.size === 0 ? (
                      <div style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center',
                        justifyContent: 'center', height: '100%',
                        color: 'var(--toon-text-light)', textAlign: 'center',
                        gap: 12,
                      }}>
                        <div style={{ fontSize: 48, opacity: 0.6 }}>🧪</div>
                        <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 2 }}>
                          请在左侧勾选需要进行的检查项目<br />
                          <span style={{ fontSize: 12, opacity: 0.7 }}>
                            （最多可开 {MAX_TESTS} 项检查）
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {Array.from(selectedTests).map((name) => {
                          const result = testResultsMap[name]
                          const cat = result?.category || '其他'
                          const color = CATEGORY_COLORS[cat] || '#64748b'
                          const icon = CATEGORY_ICONS[cat] || '📋'
                          return (
                            <div
                              key={name}
                              style={{
                                display: 'flex', alignItems: 'center', gap: 10,
                                padding: '10px 14px',
                                background: '#fff',
                                border: `2px solid ${color}`,
                                borderRadius: 'var(--toon-radius)',
                                boxShadow: 'var(--toon-shadow-sm)',
                              }}
                            >
                              <span style={{ fontSize: 18 }}>{icon}</span>
                              <span style={{
                                fontSize: 13, fontWeight: 700,
                                color: 'var(--toon-text)', flex: 1,
                              }}>
                                {name}
                              </span>
                              <span style={{
                                fontSize: 10, fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 'var(--toon-radius-pill)',
                                background: `${color}18`, color,
                                border: `2px solid ${color}40`,
                              }}>
                                {cat}
                              </span>
                              {!confirmed && (
                                <button
                                  onClick={() => handleToggleTest(name)}
                                  title="删除"
                                  style={{
                                    width: 24, height: 24,
                                    borderRadius: '50%',
                                    border: '2px solid #fca5a5',
                                    background: '#fee2e2',
                                    color: '#dc2626',
                                    cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    padding: 0,
                                  }}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* 确认按钮 */}
                  <div style={{
                    marginTop: 16, paddingTop: 14,
                    borderTop: '2px solid var(--toon-border)',
                    flexShrink: 0,
                  }}>
                    <button
                      onClick={handleConfirm}
                      disabled={selectedTests.size === 0}
                      style={{
                        width: '100%', padding: '12px 0',
                        fontSize: 14, fontWeight: 800,
                        fontFamily: 'var(--toon-font-display)',
                        color: '#fff',
                        background: selectedTests.size === 0 ? '#cbd5e1' : '#14b8a6',
                        border: '2px solid',
                        borderColor: selectedTests.size === 0 ? '#94a3b8' : '#0f766e',
                        borderRadius: 'var(--toon-radius)',
                        cursor: selectedTests.size === 0 ? 'not-allowed' : 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <CheckCircle2 size={18} />
                      确认查看检查结果
                    </button>
                    {selectedTests.size === 0 && (
                      <div style={{
                        textAlign: 'center', marginTop: 8,
                        fontSize: 11, fontWeight: 700,
                        color: 'var(--toon-text-light)',
                      }}>
                        请先选择至少一项检查
                      </div>
                    )}
                  </div>
                </div>
              ) : currentResult && viewingTest ? (
                /* ── 阶段二：结果展示模式 ── */
                <div style={{ padding: 22, display: 'flex', flexDirection: 'column', height: '100%' }}>
                  {/* 已选项目标签栏 */}
                  {selectedTests.size > 1 && (
                    <div style={{
                      display: 'flex', flexWrap: 'wrap', gap: 8,
                      marginBottom: 14, flexShrink: 0,
                    }}>
                      {Array.from(selectedTests).map((name) => {
                        const isActive = name === viewingTest
                        const result = testResultsMap[name]
                        const cat = result?.category || '其他'
                        const color = CATEGORY_COLORS[cat] || '#64748b'
                        return (
                          <button
                            key={name}
                            onClick={() => handleViewResult(name)}
                            style={{
                              padding: '6px 12px',
                              fontSize: 12, fontWeight: 700,
                              borderRadius: 'var(--toon-radius-pill)',
                              border: `2px solid ${isActive ? color : '#cbd5e1'}`,
                              background: isActive ? `${color}18` : '#f8fafc',
                              color: isActive ? color : 'var(--toon-text-light)',
                              cursor: 'pointer',
                              transition: 'all 0.12s ease',
                            }}
                          >
                            {name}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {/* Result header */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16,
                    flexShrink: 0,
                  }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: 12,
                      background: currentResult.status === 'abnormal' ? '#fee2e2' : '#dcfce7',
                      border: `3px solid ${currentResult.status === 'abnormal' ? '#fca5a5' : '#86efac'}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 20, boxShadow: 'var(--toon-shadow-sm)',
                    }}>
                      {currentResult.status === 'abnormal' ? '⚠️' : '✅'}
                    </div>
                    <div style={{ flex: 1 }}>
                      <h3 style={{
                        margin: 0, fontSize: 17, fontWeight: 800,
                        fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)',
                        letterSpacing: 0.5,
                      }}>
                        {viewingTest}
                      </h3>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                        <span style={{
                          fontSize: 11, fontWeight: 800, padding: '3px 10px',
                          borderRadius: 'var(--toon-radius-pill)',
                          background: currentResult.status === 'abnormal' ? '#fee2e2' : '#dcfce7',
                          color: currentResult.status === 'abnormal' ? '#991b1b' : '#166534',
                          border: `2px solid ${currentResult.status === 'abnormal' ? '#fca5a5' : '#86efac'}`,
                        }}>
                          {currentResult.status === 'abnormal' ? '异常' : '正常'}
                        </span>
                        <span style={{
                          fontSize: 11, fontWeight: 700, color: 'var(--toon-text-light)',
                        }}>
                          {currentResult.category}
                        </span>
                        {isRequired && (
                          <span style={{
                            fontSize: 10, fontWeight: 800, padding: '2px 8px',
                            borderRadius: 'var(--toon-radius-pill)',
                            background: '#dbeafe', color: '#1e40af',
                            border: '2px solid #93c5fd',
                          }}>
                            关键检查
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Findings */}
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
                    {currentResult.findings}
                  </div>

                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    marginTop: 14, padding: '10px 14px',
                    background: 'var(--toon-accent)', borderRadius: 'var(--toon-radius)',
                    border: '2px solid var(--toon-border)', flexShrink: 0,
                  }}>
                    <Stethoscope size={14} style={{ color: 'var(--toon-text-light)' }} />
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--toon-text-light)' }}>
                      点击上方标签切换查看其他检查结果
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
                    <div style={{ fontSize: 48, marginBottom: 12, opacity: 0.6 }}>🧪</div>
                    已确认检查项目<br />请在左侧点击"查看"阅读检查结果<br />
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
          <span style={{
            fontSize: 12, fontWeight: 700,
            color: atLimit ? '#991b1b' : 'var(--toon-text-light)',
          }}>
            {atLimit
              ? `已达开单上限（${MAX_TESTS}/${MAX_TESTS}）`
              : `已开单 ${selectedTests.size}/${MAX_TESTS} 项`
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
