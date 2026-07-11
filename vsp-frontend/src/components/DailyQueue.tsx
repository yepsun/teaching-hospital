import { User, Clock, Bell, Monitor, MapPin, ChevronRight, Check, Timer, Download } from 'lucide-react'
import type { GeneratedCase } from '../types'

interface DailyQueueProps {
  weekNumber: number;
  day: number;
  specialty?: string;
  queue: GeneratedCase[];
  completedPatientIds: string[];
  activePatientId?: string;
  visitedPatientIds?: string[];
  onCallNext: () => void;
  onSelectPatient?: (patient: GeneratedCase, isCompleted: boolean) => void;
  onPopulateQueue?: () => void;
  isPopulating?: boolean;
}

const DAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五']

export default function DailyQueue({
  weekNumber,
  day,
  specialty,
  queue,
  completedPatientIds,
  activePatientId,
  visitedPatientIds,
  onCallNext,
  onSelectPatient,
  onPopulateQueue,
  isPopulating,
}: DailyQueueProps) {
  const completedCount = completedPatientIds.length
  const isFinished = completedCount >= 4
  const patientCount = queue.filter(p => p).length
  const showPopulate = !isFinished && patientCount < 4 && onPopulateQueue
  // 当前索引：队列中第一个未完成的病人位置
  const currentIndex = queue.findIndex(p => p && !completedPatientIds.includes(p.id))
  const nextPatient = currentIndex >= 0 ? queue[currentIndex] : null
  return (
    <div style={{ padding: '24px', maxWidth: 1400, margin: '0 auto', fontFamily: 'var(--toon-font)', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden', boxSizing: 'border-box' }}>
      {/* 顶部：门诊信息栏 */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 16px', marginBottom: 12,
        background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        borderRadius: 'var(--toon-radius)', border: '3px solid var(--toon-border)',
        boxShadow: 'var(--toon-shadow)', color: '#fff',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 36, height: 36, borderRadius: '50%', background: 'rgba(255,255,255,0.2)',
            border: '2px solid rgba(255,255,255,0.4)', display: 'flex', alignItems: 'center',
            justifyContent: 'center', boxShadow: '2px 2px 0 rgba(0,0,0,0.15)',
          }}>
            <Monitor size={18} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, fontFamily: 'var(--toon-font-display)', letterSpacing: 1 }}>
              {specialty ? `${specialty}门诊` : '内科门诊'} · 叫号系统
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, opacity: 0.85, fontWeight: 600 }}>
              第 {weekNumber} 周 · {DAY_NAMES[day]} · 上午门诊（08:00–12:00）
            </p>
          </div>
        </div>
        <div style={{
          background: 'rgba(255,255,255,0.18)', border: '2px solid rgba(255,255,255,0.3)',
          borderRadius: 'var(--toon-radius)', padding: '6px 14px', textAlign: 'center',
          boxShadow: '2px 2px 0 rgba(0,0,0,0.1)',
        }}>
          <div style={{ fontSize: 10, opacity: 0.8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>今日进度</div>
          <div style={{ fontSize: 22, fontWeight: 800, fontFamily: 'var(--toon-font-display)', letterSpacing: 1 }}>
            {completedCount}<span style={{ fontSize: 14, opacity: 0.7 }}>/4</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 24, flex: 1, minHeight: 0, overflow: 'hidden', alignItems: 'start' }}>
        {/* ========== 左：候诊区 ========== */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', width: '100%' }}>
          <div style={{
            background: '#fff', border: '3px solid var(--toon-border)',
            borderRadius: 'var(--toon-radius)', boxShadow: 'var(--toon-shadow-sm)',
            overflow: 'hidden', display: 'flex', flexDirection: 'column',
          }}>
            {/* 候诊区标题栏 */}
            <div style={{
              padding: '12px 16px', background: 'var(--toon-accent)',
              borderBottom: '3px solid var(--toon-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              flexShrink: 0,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MapPin size={18} />
                <span style={{ fontWeight: 800, fontSize: 15, fontFamily: 'var(--toon-font-display)' }}>候诊区</span>
              </div>
              {isFinished && (
                <span style={{
                  fontSize: 11, fontWeight: 800, background: '#fff', padding: '3px 10px',
                  borderRadius: 999, border: '2px solid var(--toon-border)', boxShadow: '2px 2px 0 var(--toon-border)',
                }}>
                  已结束
                </span>
              )}
              {showPopulate && (
                <button
                  onClick={onPopulateQueue}
                  disabled={isPopulating}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    fontSize: 11, fontWeight: 800,
                    background: isPopulating ? '#c0c0c0' : '#fff',
                    color: 'var(--toon-text)',
                    padding: '3px 10px',
                    borderRadius: 999, border: '2px solid var(--toon-border)',
                    boxShadow: '2px 2px 0 var(--toon-border)',
                    cursor: isPopulating ? 'not-allowed' : 'pointer',
                    fontFamily: 'var(--toon-font)',
                  }}
                >
                  <Download size={14} />
                  {isPopulating ? '获取中...' : '获取患者'}
                </button>
              )}
            </div>

            {/* 候诊列表 */}
            <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1, overflowY: 'auto', minHeight: 0 }}>
              {Array.from({ length: 4 }).map((_, idx) => {
                const patient = queue[idx]
                const isCompleted = patient ? completedPatientIds.includes(patient.id) : false
                const isCurrent = idx === currentIndex && !isCompleted
                const isPending = !!patient && !isCompleted && !isCurrent
                const waitMinutes = (idx - currentIndex) * 15

                const hasIncomplete = currentIndex >= 0
                const canClick = !!patient && !!onSelectPatient && (hasIncomplete ? isCurrent : true)

                return (
                  <div
                    key={idx}
                    onClick={() => {
                      if (canClick) onSelectPatient!(patient, isCompleted)
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 14,
                      padding: '12px 14px', borderRadius: 'var(--toon-radius)',
                      border: '3px solid var(--toon-border)',
                      boxShadow: isCurrent ? 'var(--toon-shadow)' : 'var(--toon-shadow-sm)',
                      transition: 'all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)',
                      transform: isCurrent ? 'translate(-2px, -2px)' : 'none',
                      background: isCurrent ? 'var(--toon-primary)' :
                                  isCompleted ? 'var(--toon-success)' : '#fff',
                      opacity: !patient ? 0.65 : 1,
                      color: (isCurrent || isCompleted) ? '#fff' : 'var(--toon-text)',
                      cursor: canClick ? 'pointer' : 'default',
                    }}
                  >
                    {/* 序号 */}
                    <div style={{
                      width: 42, height: 42, borderRadius: '50%',
                      border: '3px solid ' + (isCurrent || isCompleted ? 'rgba(255,255,255,0.5)' : 'var(--toon-border)'),
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontWeight: 800, fontSize: 16,
                      background: isCurrent ? 'rgba(255,255,255,0.2)' :
                                  isCompleted ? 'rgba(255,255,255,0.2)' : 'var(--toon-accent)',
                      boxShadow: isCurrent ? '0 0 0 4px rgba(255,255,255,0.2)' : 'none',
                      flexShrink: 0,
                    }}>
                      {isCompleted ? <Check size={18} /> : idx + 1}
                    </div>

                    {/* 病人信息 */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 15, fontFamily: 'var(--toon-font)' }}>
                        {patient ? patient.patient_name : `待分配病人 #${idx + 1}`}
                      </div>
                      <div style={{ fontSize: 12, marginTop: 2, opacity: 0.85, fontWeight: 600 }}>
                        {patient ? `${patient.gender} · ${patient.age}岁` : '—'}
                      </div>
                    </div>

                    {/* 状态标签 */}
                    <div style={{ flexShrink: 0, textAlign: 'right' }}>
                      {isCurrent && (
                        <span style={{
                          fontSize: 11, fontWeight: 800, background: '#fff',
                          color: 'var(--toon-text)', padding: '3px 10px',
                          borderRadius: 999, border: '2px solid var(--toon-border)',
                          boxShadow: '2px 2px 0 var(--toon-border)',
                          whiteSpace: 'nowrap',
                        }}>
                          {(activePatientId === patient?.id || visitedPatientIds?.includes(patient?.id || '')) ? '当前 未完成' : '当前 待诊'}
                        </span>
                      )}
                      {isPending && (
                        <span style={{
                          fontSize: 11, fontWeight: 800, background: '#fff',
                          color: 'var(--toon-text)', padding: '3px 10px',
                          borderRadius: 999, border: '2px solid var(--toon-border)',
                          boxShadow: '2px 2px 0 var(--toon-border)',
                          whiteSpace: 'nowrap',
                        }}>
                          待诊
                        </span>
                      )}
                      {isCompleted && (
                        <span style={{
                          fontSize: 11, fontWeight: 800, opacity: 0.9, whiteSpace: 'nowrap',
                        }}>
                          已完成
                        </span>
                      )}
                      {!patient && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: 'var(--toon-text-light)' }}>
                          <Timer size={12} /> 约{waitMinutes}分钟
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}

              {isFinished && (
                <div style={{
                  textAlign: 'center', padding: '16px 0 4px',
                  fontSize: 14, fontWeight: 800, color: 'var(--toon-text-light)',
                }}>
                  🎉 所有病人已完成，门诊结束
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ========== 右：叫号台 ========== */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minHeight: 0, overflowY: 'auto', width: '100%' }}>
          {/* 叫号显示屏 */}
          <div style={{
            background: '#fff', border: '4px solid var(--toon-border)',
            borderRadius: 'var(--toon-radius-lg)', boxShadow: 'var(--toon-shadow)',
            overflow: 'hidden',
          }}>
            {/* 屏幕标题栏 */}
            <div style={{
              padding: '12px 16px',
              background: 'var(--toon-primary)', borderBottom: '3px solid var(--toon-border)',
              color: '#fff', textAlign: 'center', fontWeight: 800, fontSize: 16,
              fontFamily: 'var(--toon-font-display)', letterSpacing: 2,
            }}>
              {isFinished ? '今日门诊已结束' : '当前叫号'}
            </div>

            {/* 屏幕内容 */}
            <div style={{ padding: '24px', textAlign: 'center' }}>
              {!isFinished ? (
                <>
                  <div style={{
                    fontSize: 14, fontWeight: 700, color: 'var(--toon-text-light)',
                    marginBottom: 16, letterSpacing: 1,
                  }}>
                    请以下患者就诊
                  </div>
                  <div style={{
                    display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 16,
                    marginBottom: 16,
                  }}>
                    <div style={{
                      fontSize: 56, fontWeight: 800, color: 'var(--toon-primary)',
                      fontFamily: 'var(--toon-font-display)', lineHeight: 1,
                    }}>
                      {currentIndex + 1}
                    </div>
                    <div style={{
                      fontSize: 32, fontWeight: 800, color: 'var(--toon-text)',
                      fontFamily: 'var(--toon-font-display)', lineHeight: 1,
                    }}>
                      {nextPatient ? nextPatient.patient_name : '—'}
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ padding: '20px 0' }}>
                  <div style={{ fontSize: 48, marginBottom: 8 }}>✅</div>
                  <div style={{ fontSize: 20, fontWeight: 800, fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)' }}>
                    门诊结束
                  </div>
                  <div style={{ fontSize: 14, color: 'var(--toon-text-light)', marginTop: 6, fontWeight: 600 }}>
                    感谢您的辛勤工作
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 叫号按钮区域 */}
          {!isFinished ? (
            <div style={{
              background: '#fff', border: '3px solid var(--toon-border)',
              borderRadius: 'var(--toon-radius)', boxShadow: 'var(--toon-shadow-sm)',
              padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14,
            }}>
              {/* 当前状态 */}
              <div style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                padding: '10px 0',
              }}>
                <div style={{
                  width: 56, height: 56, borderRadius: '50%',
                  background: 'var(--toon-accent)', border: '3px solid var(--toon-border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: 'var(--toon-shadow-sm)',
                  animation: currentIndex === 0 ? 'toonBounce 1.2s infinite cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none',
                }}>
                  <Bell size={28} />
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15, fontFamily: 'var(--toon-font)' }}>
                    {currentIndex === 0 ? '门诊即将开始' : `请第 ${currentIndex + 1} 位病人进入诊室`}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--toon-text-light)', fontWeight: 600, marginTop: 2 }}>
                    {currentIndex === 0 ? '点击按钮开始接诊第一位病人' : `${4 - completedCount} 位病人等候中`}
                  </div>
                </div>
              </div>

              {/* 叫号按钮 */}
              <button
                onClick={onCallNext}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                  padding: '16px 32px', fontSize: 20, fontWeight: 800,
                  background: 'var(--toon-secondary)', color: '#fff',
                  border: '3px solid var(--toon-border)',
                  borderRadius: 'var(--toon-radius-pill)',
                  cursor: 'pointer',
                  boxShadow: 'var(--toon-shadow)',
                  fontFamily: 'var(--toon-font-display)', letterSpacing: 2,
                  transition: 'all 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
                  outline: 'none',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.transform = 'translate(-3px, -3px)'
                  e.currentTarget.style.boxShadow = 'var(--toon-shadow-lg)'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.transform = 'none'
                  e.currentTarget.style.boxShadow = 'var(--toon-shadow)'
                }}
                onMouseDown={e => {
                  e.currentTarget.style.transform = 'translate(2px, 2px)'
                  e.currentTarget.style.boxShadow = 'var(--toon-shadow-sm)'
                }}
                onMouseUp={e => {
                  e.currentTarget.style.transform = 'translate(-3px, -3px)'
                  e.currentTarget.style.boxShadow = 'var(--toon-shadow-lg)'
                }}
              >
                <Bell size={24} />
                {nextPatient ? '继续问诊' : '开始叫号'}
              </button>
            </div>
          ) : (
            <div style={{
              background: 'var(--toon-success)', border: '3px solid var(--toon-border)',
              borderRadius: 'var(--toon-radius)', boxShadow: 'var(--toon-shadow)',
              padding: 32, textAlign: 'center', color: '#fff',
            }}>
              <div style={{ fontSize: 48, marginBottom: 8, filter: 'drop-shadow(3px 3px 0 rgba(0,0,0,0.1))' }}>✅</div>
              <h3 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800, fontFamily: 'var(--toon-font-display)', letterSpacing: 1 }}>
                今日门诊结束
              </h3>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600, opacity: 0.9, lineHeight: 1.6 }}>
                已完成全部 4 位病人的问诊。<br />请返回周历查看评估总结。
              </p>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
