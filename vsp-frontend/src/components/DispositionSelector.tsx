import { useState } from 'react'
import type { DispositionOption } from '../types'
import { ArrowLeft, CheckCircle2, Circle, AlertTriangle } from 'lucide-react'

interface DispositionSelectorProps {
  options: DispositionOption[];
  onSubmit: (selectedIds: string[]) => void;
  onClose: () => void;
}

export default function DispositionSelector({ options, onSubmit, onClose }: DispositionSelectorProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const toggleOption = (id: string) => {
    setSelectedIds(prev => {
      if (prev.includes(id)) {
        return prev.filter(i => i !== id)
      }
      return [...prev, id]
    })
  }

  return (
    <div className="toon-modal-overlay" onClick={onClose}>
      <div className="toon-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 600, width: '90vw' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button className="toon-btn toon-btn-ghost" onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ArrowLeft size={18} /> 返回
            </button>
            <h2 style={{ margin: 0, fontSize: 20, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
              最终处置选择
            </h2>
          </div>
        </div>

        <div style={{
          background: '#fef2f2', border: '3px solid #fecaca', borderRadius: 'var(--toon-radius)',
          padding: '12px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <AlertTriangle size={20} color="#dc2626" />
          <span style={{ fontSize: 13, fontWeight: 700, color: '#7f1d1d', lineHeight: 1.5 }}>
            请根据问诊和检查结果，选择你认为最恰当的最终处置方案。此选择将纳入评分。
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {options.map((opt) => {
            const checked = selectedIds.includes(opt.id)
            return (
              <button
                key={opt.id}
                onClick={() => toggleOption(opt.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '14px 16px', borderRadius: 'var(--toon-radius)',
                  border: `3px solid ${checked ? '#dc3545' : 'var(--toon-border)'}`,
                  background: checked ? '#fef2f2' : '#fff',
                  cursor: 'pointer', textAlign: 'left', width: '100%',
                  transition: 'all 0.15s ease',
                  boxShadow: checked ? 'var(--toon-shadow-sm)' : 'none',
                }}
              >
                {checked ? (
                  <CheckCircle2 size={22} color="#dc3545" />
                ) : (
                  <Circle size={22} color="#cbd5e1" />
                )}
                <span style={{ flex: 1, fontWeight: 800, fontSize: 14, color: 'var(--toon-text)', fontFamily: 'var(--toon-font)' }}>
                  {opt.label}
                </span>
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
          <button
            className="toon-btn toon-btn-primary"
            disabled={selectedIds.length === 0}
            onClick={() => onSubmit(selectedIds)}
            style={{ background: selectedIds.length > 0 ? '#dc3545' : undefined, borderColor: selectedIds.length > 0 ? '#dc3545' : undefined, opacity: selectedIds.length > 0 ? 1 : 0.5 }}
          >
            确认处置并结束
          </button>
        </div>
      </div>
    </div>
  )
}
