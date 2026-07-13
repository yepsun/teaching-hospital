import { useState } from 'react'
import type { PatientCase, ChatMessage } from '../types'
import { X, MessageSquare, FileText, Stethoscope, Send } from 'lucide-react'

interface ExamineOverlayProps {
  selectedCase: PatientCase | null;
  messages: ChatMessage[];
  onClose: () => void;
  onEndAndEvaluate: () => void;
}

type Tab = 'history' | 'chat' | 'diagnose';

export default function ExamineOverlay({ selectedCase, messages, onClose, onEndAndEvaluate }: ExamineOverlayProps) {
  const [tab, setTab] = useState<Tab>('history')
  const [diagnosis, setDiagnosis] = useState('')

  const visibleMessages = messages.filter(m => m.role === 'user' || m.role === 'assistant')

  return (
    <div className="toon-modal-overlay" style={{ alignItems: 'flex-start', padding: '40px 24px 24px', overflowY: 'auto' }}>
      <div style={{
        width: 'min(900px, 100%)',
        background: '#fff',
        borderRadius: 'var(--toon-radius-lg)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'calc(100vh - 80px)',
        border: '4px solid var(--toon-border)',
        boxShadow: 'var(--toon-shadow-lg)',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '3px solid var(--toon-border)',
          background: 'var(--toon-primary)',
          color: '#fff',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{
              background: 'var(--toon-accent)',
              padding: '4px 12px',
              borderRadius: 'var(--toon-radius-pill)',
              fontSize: 12,
              fontWeight: 800,
              color: 'var(--toon-text)',
              border: '2px solid var(--toon-border)',
              boxShadow: 'var(--toon-shadow-sm)',
            }}>
              检查与诊断
            </span>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, fontFamily: 'var(--toon-font-display)', letterSpacing: 1 }}>
              {selectedCase?.name}
            </h3>
          </div>
          <button
            className="toon-modal-close"
            onClick={onClose}
            title="关闭 (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div style={{
          display: 'flex',
          gap: 6,
          padding: '12px 20px 0',
          borderBottom: '3px solid var(--toon-border)',
          background: 'var(--toon-bg)',
        }}>
          {[
            { id: 'history' as Tab, label: '病史要点', icon: <FileText size={14} /> },
            { id: 'chat' as Tab, label: '聊天记录', icon: <MessageSquare size={14} /> },
            { id: 'diagnose' as Tab, label: '诊断确认', icon: <Stethoscope size={14} /> },
          ].map(t => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                style={{
                  background: active ? 'var(--toon-accent)' : '#fff',
                  border: '3px solid var(--toon-border)',
                  borderBottom: active ? '3px solid var(--toon-accent)' : '3px solid var(--toon-border)',
                  borderRadius: '14px 14px 0 0',
                  padding: '10px 18px',
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: 'pointer',
                  marginBottom: -3,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--toon-text)',
                  fontFamily: 'var(--toon-font)',
                  boxShadow: active ? 'var(--toon-shadow-sm)' : 'none',
                  transform: active ? 'translateY(-2px)' : 'none',
                  transition: 'all 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
                }}
              >
                {t.icon}
                {t.label}
              </button>
            )
          })}
        </div>

        {/* Body */}
        <div style={{ padding: 20, overflowY: 'auto', flex: 1, background: 'var(--toon-bg)' }}>
          {tab === 'history' && (
            <div>
              <div style={{
                background: 'var(--toon-accent)',
                border: '3px solid var(--toon-border)',
                borderRadius: 'var(--toon-radius)',
                padding: 14,
                marginBottom: 16,
                fontSize: 14,
                fontWeight: 700,
                fontStyle: 'italic',
                color: 'var(--toon-text)',
                boxShadow: 'var(--toon-shadow-sm)',
              }}>
                "{selectedCase?.prompt?.slice(0, 300)}..."
              </div>
              <h4 style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--toon-text-light)', fontWeight: 800 }}>关键信息</h4>
              <div style={{
                background: '#fff',
                borderRadius: 'var(--toon-radius)',
                padding: 14,
                fontSize: 14,
                lineHeight: 1.7,
                color: 'var(--toon-text)',
                whiteSpace: 'pre-wrap',
                border: '3px solid var(--toon-border)',
                boxShadow: 'var(--toon-shadow-sm)',
                fontWeight: 600,
              }}>
                {selectedCase?.scoring || '暂无关键信息'}
              </div>
            </div>
          )}

          {tab === 'chat' && (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              maxHeight: 420,
              overflowY: 'auto',
              paddingRight: 6,
            }}>
              {visibleMessages.length === 0 ? (
                <div style={{ color: 'var(--toon-muted)', fontWeight: 700, textAlign: 'center', padding: 20 }}>
                  暂无对话记录
                </div>
              ) : (
                visibleMessages.map((m, i) => {
                  const mine = m.role === 'user'
                  return (
                    <div
                      key={i}
                      style={{
                        alignSelf: mine ? 'flex-end' : 'flex-start',
                        maxWidth: '80%',
                        background: mine ? '#C7F9E5' : '#E0F7FA',
                        border: '3px solid var(--toon-border)',
                        borderRadius: mine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                        padding: '10px 14px',
                        fontSize: 13,
                        lineHeight: 1.5,
                        boxShadow: 'var(--toon-shadow-sm)',
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--toon-text-light)', marginBottom: 2 }}>
                        {mine ? '医生' : '患者'}
                      </div>
                      {m.content}
                    </div>
                  )
                })
              )}
            </div>
          )}

          {tab === 'diagnose' && (
            <div>
              <p style={{ color: 'var(--toon-text)', fontSize: 14, marginBottom: 12, fontWeight: 700 }}>
                根据问诊和检查结果，请给出你的初步诊断：
              </p>
              <textarea
                value={diagnosis}
                onChange={e => setDiagnosis(e.target.value)}
                placeholder="输入初步诊断..."
                style={{
                  width: '100%',
                  minHeight: 120,
                  padding: 14,
                  border: '3px solid var(--toon-border)',
                  borderRadius: 'var(--toon-radius)',
                  fontSize: 14,
                  fontFamily: 'var(--toon-font)',
                  resize: 'vertical',
                  marginBottom: 12,
                  boxShadow: 'var(--toon-shadow-sm)',
                  outline: 'none',
                  background: '#fff',
                  color: 'var(--toon-text)',
                  fontWeight: 600,
                }}
              />
              <p style={{ color: 'var(--toon-text-light)', fontSize: 12, marginTop: 8, fontWeight: 700 }}>
                诊断记录将用于后续评估参考。
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '14px 20px',
          borderTop: '3px solid var(--toon-border)',
          background: '#fff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <button className="toon-btn toon-btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button
            className="toon-btn toon-btn-accent"
            onClick={() => {
              onEndAndEvaluate()
              onClose()
            }}
          >
            <Send size={16} />
            结束问诊并评估
          </button>
        </div>
      </div>
    </div>
  )
}
