import { useState, useEffect, useRef, useCallback } from 'react';
import type { Vitals, TimelineEvent } from '../types';
import { Heart, Activity, Droplets, AlertTriangle, X } from 'lucide-react';

interface VitalSignsOverlayProps {
  initialVitals?: Vitals | null;
  timelineEvents?: TimelineEvent[];
  elapsedMinutes: number;
  overrideVitals?: Partial<Vitals>;
}

interface ActiveAlert {
  id: string;
  title: string;
  message: string;
  severity: 'warning' | 'critical';
  vitalsChange: Partial<Vitals>;
}

function parseVital(value: string | undefined, defaultVal: number): number {
  if (!value) return defaultVal;
  const num = parseFloat(value.replace(/[^0-9.]/g, ''));
  return isNaN(num) ? defaultVal : num;
}

export default function VitalSignsOverlay({
  initialVitals,
  timelineEvents,
  elapsedMinutes,
  overrideVitals,
}: VitalSignsOverlayProps) {
  const [currentVitals, setCurrentVitals] = useState<Vitals>({});
  const [alerts, setAlerts] = useState<ActiveAlert[]>([]);
  const [flashing, setFlashing] = useState(false);
  const triggeredRef = useRef<Set<string>>(new Set());

  // Initialize vitals
  useEffect(() => {
    if (initialVitals) {
      setCurrentVitals({ ...initialVitals });
    }
  }, [initialVitals]);

  // Apply manual override vitals from treatments
  useEffect(() => {
    if (overrideVitals && Object.keys(overrideVitals).length > 0) {
      setCurrentVitals(prev => ({
        ...prev,
        ...overrideVitals,
      }));
    }
  }, [overrideVitals]);

  // Check timeline events
  useEffect(() => {
    if (!timelineEvents || timelineEvents.length === 0) return;

    timelineEvents.forEach((event, index) => {
      const id = `event-${index}`;
      // Parse trigger: e.g., "5min" means at 5 minutes
      // 支持两种格式: "time:10" 或 "10min"
      const triggerMatch = event.trigger.match(/(?:time[:\s]*)?(\d+)/i);
      if (!triggerMatch) return;
      const triggerMin = parseInt(triggerMatch[1], 10);

      if (elapsedMinutes >= triggerMin && !triggeredRef.current.has(id)) {
        triggeredRef.current.add(id);

        // Update vitals
        setCurrentVitals(prev => ({
          ...prev,
          ...event.vitals_change,
        }));

        // Determine severity
        const severity: 'warning' | 'critical' =
          event.vitals_change.consciousness ||
          (event.vitals_change.spo2 && parseInt(event.vitals_change.spo2) < 90) ||
          (event.vitals_change.bp && parseInt(event.vitals_change.bp.split('/')[0]) < 90)
            ? 'critical'
            : 'warning';

        const alert: ActiveAlert = {
          id,
          title: '病情变化',
          message: event.description || event.ai_message || '患者病情发生变化，请注意观察',
          severity,
          vitalsChange: event.vitals_change,
        };

        setAlerts(prev => [...prev, alert]);
        setFlashing(true);

        // Stop flashing after 4 seconds
        setTimeout(() => setFlashing(false), 4000);
      }
    });
  }, [elapsedMinutes, timelineEvents]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts(prev => prev.filter(a => a.id !== id));
  }, []);

  const hr = parseVital(currentVitals.hr, 75);
  const spo2 = parseVital(currentVitals.spo2, 98);
  const bpText = currentVitals.bp || '120/80';
  const bpSys = parseInt(bpText.split('/')[0] || '120', 10);

  // Determine abnormality
  const hrAbnormal = hr < 60 || hr > 100;
  const spo2Abnormal = spo2 < 95;
  const bpAbnormal = bpSys < 90 || bpSys > 140;
  const anyAbnormal = hrAbnormal || spo2Abnormal || bpAbnormal;

  return (
    <>
      {/* Vital signs panel */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          minWidth: 180,
        }}
      >
        {/* HR */}
        <div
          style={{
            background: hrAbnormal
              ? flashing
                ? 'rgba(220, 38, 38, 0.95)'
                : 'rgba(185, 28, 28, 0.92)'
              : 'rgba(10, 20, 10, 0.88)',
            border: `3px solid ${hrAbnormal ? '#f87171' : '#00ff66'}`,
            borderRadius: 'var(--toon-radius)',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            transition: 'background 0.2s ease',
            boxShadow: flashing && hrAbnormal ? '0 0 20px rgba(220,38,38,0.6)' : 'var(--toon-shadow-sm)',
            animation: flashing && hrAbnormal ? 'vital-flash 0.5s ease-in-out infinite alternate' : 'none',
          }}
        >
          <Heart size={22} color={hrAbnormal ? '#fca5a5' : '#00ff66'} />
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: hrAbnormal ? '#fca5a5' : '#86efac', letterSpacing: 1 }}>
              心率
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#fff', fontFamily: 'monospace', lineHeight: 1.2 }}>
              {currentVitals.hr || '--'}
            </div>
            <div style={{ fontSize: 10, color: hrAbnormal ? '#fca5a5' : '#86efac', fontWeight: 600 }}>bpm</div>
          </div>
        </div>

        {/* BP */}
        <div
          style={{
            background: bpAbnormal
              ? flashing
                ? 'rgba(220, 38, 38, 0.95)'
                : 'rgba(185, 28, 28, 0.92)'
              : 'rgba(10, 15, 20, 0.88)',
            border: `3px solid ${bpAbnormal ? '#f87171' : '#44ccff'}`,
            borderRadius: 'var(--toon-radius)',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            transition: 'background 0.2s ease',
            boxShadow: flashing && bpAbnormal ? '0 0 20px rgba(220,38,38,0.6)' : 'var(--toon-shadow-sm)',
            animation: flashing && bpAbnormal ? 'vital-flash 0.5s ease-in-out infinite alternate' : 'none',
          }}
        >
          <Activity size={22} color={bpAbnormal ? '#fca5a5' : '#44ccff'} />
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: bpAbnormal ? '#fca5a5' : '#7dd3fc', letterSpacing: 1 }}>
              血压
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#fff', fontFamily: 'monospace', lineHeight: 1.2 }}>
              {currentVitals.bp || '--/--'}
            </div>
            <div style={{ fontSize: 10, color: bpAbnormal ? '#fca5a5' : '#7dd3fc', fontWeight: 600 }}>mmHg</div>
          </div>
        </div>

        {/* SpO2 */}
        <div
          style={{
            background: spo2Abnormal
              ? flashing
                ? 'rgba(220, 38, 38, 0.95)'
                : 'rgba(185, 28, 28, 0.92)'
              : 'rgba(15, 12, 5, 0.88)',
            border: `3px solid ${spo2Abnormal ? '#f87171' : '#ffaa44'}`,
            borderRadius: 'var(--toon-radius)',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            transition: 'background 0.2s ease',
            boxShadow: flashing && spo2Abnormal ? '0 0 20px rgba(220,38,38,0.6)' : 'var(--toon-shadow-sm)',
            animation: flashing && spo2Abnormal ? 'vital-flash 0.5s ease-in-out infinite alternate' : 'none',
          }}
        >
          <Droplets size={22} color={spo2Abnormal ? '#fca5a5' : '#ffaa44'} />
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: spo2Abnormal ? '#fca5a5' : '#fcd34d', letterSpacing: 1 }}>
              血氧
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#fff', fontFamily: 'monospace', lineHeight: 1.2 }}>
              {currentVitals.spo2 || '--'}
            </div>
            <div style={{ fontSize: 10, color: spo2Abnormal ? '#fca5a5' : '#fcd34d', fontWeight: 600 }}>%</div>
          </div>
        </div>
      </div>

      {/* Alert popups */}
      {alerts.map(alert => (
        <div
          key={alert.id}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 20,
            minWidth: 320,
            maxWidth: 420,
            background: alert.severity === 'critical' ? '#fef2f2' : '#fffbeb',
            border: `4px solid ${alert.severity === 'critical' ? '#dc2626' : '#f59e0b'}`,
            borderRadius: 'var(--toon-radius)',
            padding: '18px 22px',
            boxShadow: '0 12px 40px rgba(0,0,0,0.25)',
            animation: 'alert-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: alert.severity === 'critical' ? '#fee2e2' : '#fef3c7',
                border: `3px solid ${alert.severity === 'critical' ? '#ef4444' : '#f59e0b'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={22} color={alert.severity === 'critical' ? '#dc2626' : '#d97706'} />
            </div>
            <div style={{ flex: 1 }}>
              <h4
                style={{
                  margin: 0,
                  fontSize: 17,
                  fontWeight: 800,
                  fontFamily: 'var(--toon-font-display)',
                  color: alert.severity === 'critical' ? '#991b1b' : '#92400e',
                }}
              >
                {alert.title}
              </h4>
              <div style={{ fontSize: 11, fontWeight: 700, color: alert.severity === 'critical' ? '#ef4444' : '#f59e0b', marginTop: 2 }}>
                {alert.severity === 'critical' ? '危急' : '警告'}
              </div>
            </div>
            <button
              onClick={() => dismissAlert(alert.id)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 4,
                borderRadius: 6,
                color: 'var(--toon-text-light)',
              }}
            >
              <X size={18} />
            </button>
          </div>
          <p
            style={{
              margin: '0 0 14px',
              fontSize: 14,
              fontWeight: 700,
              lineHeight: 1.6,
              color: 'var(--toon-text)',
              fontFamily: 'var(--toon-font)',
            }}
          >
            {alert.message}
          </p>
          {Object.entries(alert.vitalsChange).length > 0 && (
            <div
              style={{
                background: alert.severity === 'critical' ? '#fee2e2' : '#fef3c7',
                border: `2px solid ${alert.severity === 'critical' ? '#fecaca' : '#fde68a'}`,
                borderRadius: 'var(--toon-radius-sm)',
                padding: '10px 14px',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px 16px',
              }}
            >
              {Object.entries(alert.vitalsChange).map(([key, value]) => (
                <div key={key} style={{ fontSize: 13, fontWeight: 700, fontFamily: 'monospace' }}>
                  <span style={{ color: 'var(--toon-text-light)' }}>
                    {key === 'hr' ? '心率' : key === 'bp' ? '血压' : key === 'spo2' ? '血氧' : key === 'rr' ? '呼吸' : key === 'temp' ? '体温' : key}:
                  </span>{' '}
                  <span style={{ color: alert.severity === 'critical' ? '#dc2626' : '#d97706' }}>{value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {/* Flash overlay for severe alerts */}
      {flashing && anyAbnormal && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            pointerEvents: 'none',
            border: '6px solid rgba(220, 38, 38, 0.5)',
            borderRadius: 'inherit',
            animation: 'border-flash 0.6s ease-in-out infinite alternate',
          }}
        />
      )}

      <style>{`
        @keyframes vital-flash {
          from { opacity: 1; transform: scale(1); }
          to { opacity: 0.85; transform: scale(1.02); }
        }
        @keyframes alert-pop {
          from { opacity: 0; transform: translate(-50%, -45%) scale(0.9); }
          to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        }
        @keyframes border-flash {
          from { border-color: rgba(220, 38, 38, 0.3); }
          to { border-color: rgba(220, 38, 38, 0.7); }
        }
      `}</style>
    </>
  );
}
