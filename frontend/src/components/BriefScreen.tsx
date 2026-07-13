import { useMemo } from 'react'
import type { PatientCase } from '../types'
import { User, Heart, Activity, Thermometer, Wind, Droplets, ArrowRight, ArrowLeft } from 'lucide-react'

interface BriefScreenProps {
  selectedCase: PatientCase | null;
  mode: 'outpatient' | 'emergency';
  onEnterEncounter: () => void;
  onBack: () => void;
  triageResult?: string | null;
}

function parseVitals(promptOrKeyInfo: string) {
  const text = promptOrKeyInfo || ''
  const hr = text.match(/心率[:：]\s*(\d+)/)?.[1]
  const bp = text.match(/血压[:：]\s*([\d\/]+)/)?.[1]
  const rr = text.match(/呼吸[:：]\s*(\d+)/)?.[1]
  const spo2 = text.match(/SpO2[:：]\s*(\d+)/)?.[1] || text.match(/血氧[:：]\s*(\d+)/)?.[1]
  const temp = text.match(/体温[:：]\s*([\d.]+)/)?.[1]
  return { hr, bp, rr, spo2, temp }
}

export default function BriefScreen({ selectedCase, mode, onEnterEncounter, onBack, triageResult }: BriefScreenProps) {
  // 优先使用结构化 vitals（急诊 triage_info），没有时从 prompt 正则解析
  const vitals = useMemo(() => {
    if (mode === 'emergency' && selectedCase?.triage_info?.initial_vitals) {
      const v = selectedCase.triage_info.initial_vitals
      return { hr: v.hr, bp: v.bp, rr: v.rr, spo2: v.spo2, temp: v.temp }
    }
    return parseVitals(selectedCase?.prompt || '')
  }, [selectedCase, mode])
  const hasVitals = vitals.hr || vitals.bp || vitals.rr || vitals.spo2 || vitals.temp
  const isEmergency = mode === 'emergency'

  if (!selectedCase) return null

  return (
    <div style={{ padding: '24px', maxWidth: 900, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <button className="toon-btn toon-btn-ghost" onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeft size={18} /> 返回
        </button>
        <div className="toon-breadcrumb" style={{ marginBottom: 0 }}>
          {!isEmergency && (
            <>
              <span>门诊</span>
              <span className="toon-breadcrumb-sep">/</span>
            </>
          )}
          <span className="toon-breadcrumb-current">病历摘要</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
        {/* Left: Patient info */}
        <div style={{
          border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
          padding: 24, background: isEmergency ? '#fff5f5' : '#fff',
          boxShadow: 'var(--toon-shadow-sm)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
            <div className="toon-avatar">
              {selectedCase.avatar ? (
                <img src={`data:image/jpeg;base64,${selectedCase.avatar}`} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <User size={28} color="#999" />
              )}
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)' }}>
                {selectedCase.patient_name || selectedCase.name}
              </h2>
              {!isEmergency && (
                <p style={{ margin: '4px 0 0', color: 'var(--toon-text-light)', fontSize: 13, fontWeight: 700 }}>
                  {selectedCase.disease || '未知疾病'}
                </p>
              )}
              {isEmergency && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                  <span className="toon-badge" style={{ background: '#dc3545', color: '#fff', alignSelf: 'flex-start' }}>
                    急诊 / 紧急
                  </span>
                  {selectedCase?.triage_info && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                      <span className="toon-badge" style={{ background: '#fff3cd', color: '#856404', border: '2px solid #ffc107' }}>
                        来院：{selectedCase.triage_info.arrival_mode}
                      </span>
                      <span className="toon-badge" style={{ background: '#dbeafe', color: '#1e40af', border: '2px solid #93c5fd' }}>
                        正确分诊：{selectedCase.triage_info.triage_level}
                      </span>
                      {triageResult && (
                        <span className="toon-badge" style={{ background: '#dcfce7', color: '#166534', border: '2px solid #86efac' }}>
                          你的分诊：{triageResult}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 800, color: 'var(--toon-text-light)', textTransform: 'uppercase', letterSpacing: 1 }}>
              主诉 / 关键信息
            </h4>
            <div style={{
              background: isEmergency ? '#ffe0e0' : 'var(--toon-accent)',
              borderRadius: 'var(--toon-radius)', padding: 14, fontSize: 14, lineHeight: 1.6,
              color: 'var(--toon-text)', border: '3px solid var(--toon-border)',
              fontStyle: 'italic', fontWeight: 600, boxShadow: 'var(--toon-shadow-sm)',
            }}>
              {(isEmergency
                ? (selectedCase.triage_info?.chief_complaint || selectedCase.prompt || '')
                : (selectedCase.prompt || '')).slice(0, 200)}
              {(isEmergency
                ? (selectedCase.triage_info?.chief_complaint || selectedCase.prompt || '')
                : (selectedCase.prompt || '')).length > 200 ? '...' : ''}
            </div>
          </div>
        </div>

        {/* Right: Vitals + Tasks */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {hasVitals && (
            <div style={{
              border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
              padding: 20, background: '#fff', boxShadow: 'var(--toon-shadow-sm)',
            }}>
              <h4 style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 800, color: 'var(--toon-text-light)', textTransform: 'uppercase', letterSpacing: 1 }}>
                生命体征
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {vitals.hr && <VitalCard icon={<Heart size={18} />} label="HR" value={vitals.hr} unit="bpm" color="#e74c3c" />}
                {vitals.bp && <VitalCard icon={<Activity size={18} />} label="BP" value={vitals.bp} unit="mmHg" color="#9b59b6" />}
                {vitals.rr && <VitalCard icon={<Wind size={18} />} label="RR" value={vitals.rr} unit="/min" color="#3498db" />}
                {vitals.spo2 && <VitalCard icon={<Droplets size={18} />} label="SpO2" value={vitals.spo2} unit="%" color="#2ecc71" />}
                {vitals.temp && <VitalCard icon={<Thermometer size={18} />} label="Temp" value={vitals.temp} unit="°C" color="#f39c12" />}
              </div>
            </div>
          )}

          <div style={{
            border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
            padding: 20, background: '#fff', boxShadow: 'var(--toon-shadow-sm)',
          }}>
            <h4 style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 800, color: 'var(--toon-text-light)', textTransform: 'uppercase', letterSpacing: 1 }}>
              你的任务
            </h4>
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.8, color: 'var(--toon-text)', fontWeight: 600, fontFamily: 'var(--toon-font)' }}>
              <li>采集重点病史</li>
              <li>进行针对性体格检查</li>
              <li>给出初步诊断与处置计划</li>
            </ol>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
            <button className="toon-btn toon-btn-primary" onClick={onEnterEncounter}
              style={{ minWidth: 200, justifyContent: 'center', fontSize: 16, borderColor: isEmergency ? '#dc3545' : undefined, background: isEmergency ? '#dc3545' : undefined }}>
              进入问诊 <ArrowRight size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function VitalCard({ icon, label, value, unit, color }: { icon: React.ReactNode; label: string; value: string; unit: string; color: string }) {
  return (
    <div style={{
      background: color + '15', border: `3px solid var(--toon-border)`,
      borderRadius: 'var(--toon-radius)', padding: '10px 6px', textAlign: 'center',
      boxShadow: 'var(--toon-shadow-sm)',
    }}>
      <div style={{ color, marginBottom: 4 }}>{icon}</div>
      <div style={{ fontWeight: 800, fontSize: 18, color: 'var(--toon-text)', fontFamily: 'var(--toon-font)' }}>{value}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--toon-text-light)' }}>
        {label} <span style={{ opacity: 0.6 }}>{unit}</span>
      </div>
    </div>
  )
}
