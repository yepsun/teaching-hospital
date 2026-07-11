import { Phone, ArrowRight, AlertTriangle } from 'lucide-react'

interface SafetyNetButtonsProps {
  onConsult: () => void;
  onReferral: () => void;
  disabled?: boolean;
}

export default function SafetyNetButtons({
  onConsult,
  onReferral,
  disabled = false,
}: SafetyNetButtonsProps) {
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      <button
        className="toon-btn toon-safety-btn-consult"
        onClick={onConsult}
        disabled={disabled}
        title="请上级医师会诊，该病例将扣分"
      >
        <Phone size={16} />
        会诊
      </button>
      <button
        className="toon-btn toon-safety-btn-referral"
        onClick={onReferral}
        disabled={disabled}
        title="转诊该病人，不计入评分"
      >
        <ArrowRight size={16} />
        转诊
      </button>
    </div>
  )
}

export function ConsultModal({
  isOpen,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!isOpen) return null
  return (
    <div className="toon-modal-overlay" onClick={onClose}>
      <div className="toon-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: '#FFE66D',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '3px solid var(--toon-border)',
            boxShadow: 'var(--toon-shadow-sm)',
            flexShrink: 0,
          }}>
            <AlertTriangle size={24} color="#2D3436" />
          </div>
          <h3 style={{ margin: 0, fontSize: 20, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
            申请会诊
          </h3>
        </div>
        <p style={{ fontSize: 14, color: 'var(--toon-text-light)', lineHeight: 1.6, marginBottom: 20, fontWeight: 700 }}>
          申请上级医师会诊将获得诊断提示，但该病例评分将扣除 20%。是否确认？
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="toon-btn toon-btn-ghost" onClick={onClose}>
            取消
          </button>
          <button className="toon-btn toon-btn-warning" onClick={onConfirm}>
            确认会诊
          </button>
        </div>
      </div>
    </div>
  )
}

export function ReferralModal({
  isOpen,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!isOpen) return null
  return (
    <div className="toon-modal-overlay" onClick={onClose}>
      <div className="toon-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: '#5DADE2',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '3px solid var(--toon-border)',
            boxShadow: 'var(--toon-shadow-sm)',
            flexShrink: 0,
          }}>
            <AlertTriangle size={24} color="#fff" />
          </div>
          <h3 style={{ margin: 0, fontSize: 20, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
            转诊病人
          </h3>
        </div>
        <p style={{ fontSize: 14, color: 'var(--toon-text-light)', lineHeight: 1.6, marginBottom: 20, fontWeight: 700 }}>
          转诊后该病例不计入评分，但会记录为转诊决策。是否确认？
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="toon-btn toon-btn-ghost" onClick={onClose}>
            取消
          </button>
          <button className="toon-btn toon-btn-info" onClick={onConfirm}>
            确认转诊
          </button>
        </div>
      </div>
    </div>
  )
}
