import { useState } from 'react'
import type { PatientCase, Vitals } from '../types'
import { ArrowLeft, Heart, Activity, Wind, Droplets, Thermometer, Brain, Ambulance, User, AlertTriangle } from 'lucide-react'

interface TriageScreenProps {
  selectedCase: PatientCase | null;
  onSubmitTriage: (level: string) => void;
  onBack: () => void;
  submittedLevel?: string | null;
}

const TRIAGE_LEVELS = [
  { level: 'I级（濒危）', color: '#7f1d1d', bg: '#fee2e2', desc: '生命垂危，需立即抢救', icon: <AlertTriangle size={20} /> },
  { level: 'II级（危重）', color: '#dc2626', bg: '#fef2f2', desc: '有生命危险，需尽快处理', icon: <AlertTriangle size={20} /> },
  { level: 'III级（急症）', color: '#ea580c', bg: '#fff7ed', desc: '病情紧急，需在短时间内处理', icon: <Activity size={20} /> },
  { level: 'IV级（非急症）', color: '#16a34a', bg: '#f0fdf4', desc: '病情稳定，可等待', icon: <User size={20} /> },
]

export default function TriageScreen({ selectedCase, onSubmitTriage, onBack, submittedLevel }: TriageScreenProps) {
  const [selectedLevel, setSelectedLevel] = useState<string | null>(submittedLevel || null)
  const isSubmitted = !!submittedLevel
  const triageInfo = selectedCase?.triage_info
  const vitals = triageInfo?.initial_vitals

  return (
    <div style={{ padding: '24px', maxWidth: 900, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <button className="toon-btn toon-btn-ghost" onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeft size={16} /> 返回
        </button>
        <div className="toon-breadcrumb" style={{ marginBottom: 0 }}>
          <span className="toon-breadcrumb-current">预检分诊</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
        {/* Left: Patient arrival info + vitals */}
        <div style={{
          border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
          padding: 24, background: '#fff5f5', boxShadow: 'var(--toon-shadow-sm)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <Ambulance size={24} color="#dc3545" />
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, fontFamily: 'var(--toon-font-display)', color: '#dc3545' }}>
              患者来院信息
            </h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            <InfoRow label="来院方式" value={triageInfo?.arrival_mode || '未知'} />
            <InfoRow label="患者" value={`${selectedCase?.patient_name || ''} ${selectedCase?.gender === 'male' ? '男' : selectedCase?.gender === 'female' ? '女' : ''} ${selectedCase?.age ? selectedCase?.age + '岁' : ''}`} />
            <InfoRow label="主诉" value={triageInfo?.chief_complaint || selectedCase?.description || ''} />
          </div>

          {vitals && (
            <div style={{
              border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
              padding: 16, background: '#fff', boxShadow: 'var(--toon-shadow-sm)',
            }}>
              <h4 style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 800, color: 'var(--toon-text-light)', textTransform: 'uppercase', letterSpacing: 1 }}>
                初始生命体征
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {vitals.hr && <VitalCard icon={<Heart size={16} />} label="HR" value={vitals.hr} color="#e74c3c" />}
                {vitals.bp && <VitalCard icon={<Activity size={16} />} label="BP" value={vitals.bp} color="#9b59b6" />}
                {vitals.rr && <VitalCard icon={<Wind size={16} />} label="RR" value={vitals.rr} color="#3498db" />}
                {vitals.spo2 && <VitalCard icon={<Droplets size={16} />} label="SpO2" value={vitals.spo2} color="#2ecc71" />}
                {vitals.temp && <VitalCard icon={<Thermometer size={16} />} label="Temp" value={vitals.temp} color="#f39c12" />}
                {vitals.consciousness && <VitalCard icon={<Brain size={16} />} label="意识" value={vitals.consciousness} color="#e67e22" />}
              </div>
            </div>
          )}
        </div>

        {/* Right: Triage level selection */}
        <div style={{
          border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
          padding: 24, background: '#fff', boxShadow: 'var(--toon-shadow-sm)',
        }}>
          <h2 style={{ margin: '0 0 16px', fontSize: 18, fontWeight: 800, fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)' }}>
            请选择分诊级别
          </h2>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 700, lineHeight: 1.5 }}>
            根据患者的来院方式、主诉和初始生命体征，判断其病情危重程度。
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {TRIAGE_LEVELS.map((t) => (
              <button
                key={t.level}
                onClick={() => !isSubmitted && setSelectedLevel(t.level)}
                disabled={isSubmitted}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '14px 16px', borderRadius: 'var(--toon-radius)',
                  border: `3px solid ${selectedLevel === t.level ? t.color : 'var(--toon-border)'}`,
                  background: selectedLevel === t.level ? t.bg : '#fff',
                  cursor: isSubmitted ? 'not-allowed' : 'pointer', textAlign: 'left', width: '100%',
                  transition: 'all 0.15s ease',
                  boxShadow: selectedLevel === t.level ? 'var(--toon-shadow-sm)' : 'none',
                  opacity: isSubmitted && selectedLevel !== t.level ? 0.5 : 1,
                }}
              >
                <span style={{ color: t.color, flexShrink: 0 }}>{t.icon}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: 14, color: t.color, fontFamily: 'var(--toon-font)' }}>
                    {t.level}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--toon-text-light)', marginTop: 2, fontWeight: 700 }}>
                    {t.desc}
                  </div>
                </div>
                {selectedLevel === t.level && (
                  <span style={{ color: t.color, fontWeight: 800, fontSize: 16 }}>✓</span>
                )}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
            <button
              className="toon-btn toon-btn-primary"
              disabled={!selectedLevel}
              onClick={() => selectedLevel && onSubmitTriage(selectedLevel)}
              style={{ minWidth: 200, justifyContent: 'center', background: '#dc3545', borderColor: '#dc3545', opacity: selectedLevel ? 1 : 0.5 }}
            >
              {isSubmitted ? '已确认，继续' : '确认分诊并继续'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
      <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--toon-text-light)', minWidth: 60, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--toon-text)' }}>{value}</span>
    </div>
  )
}

function VitalCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div style={{
      background: color + '12', border: `3px solid var(--toon-border)`,
      borderRadius: 'var(--toon-radius)', padding: '10px 6px', textAlign: 'center',
      boxShadow: 'var(--toon-shadow-sm)',
    }}>
      <div style={{ color, marginBottom: 4 }}>{icon}</div>
      <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--toon-text)', fontFamily: 'var(--toon-font)' }}>{value}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--toon-text-light)' }}>{label}</div>
    </div>
  )
}
