import { Calendar, Check, Lock, ChevronRight } from 'lucide-react'

interface ClinicWeekCalendarProps {
  weekNumber: number;
  currentDay: number;
  completedDays: number[];
  selectedSpecialty?: string;
  onSelectSpecialty?: (specialty: string) => void;
  onSelectDay: (day: number) => void;
}

const DAYS = ['周一', '周二', '周三', '周四', '周五']
const SPECIALTIES = ['普通内科', '呼吸科', '心内科', '消化科', '肾内科', '血液科', '免疫科', '感染科']

export default function ClinicWeekCalendar({
  weekNumber,
  currentDay,
  completedDays,
  selectedSpecialty,
  onSelectSpecialty,
  onSelectDay,
}: ClinicWeekCalendarProps) {
  return (
    <div className="toon-calendar-container">
      <div className="toon-calendar-header">
        <div className="toon-calendar-icon">
          <Calendar size={32} />
        </div>
        <div>
          <h2 className="toon-calendar-title">内科门诊</h2>
          <p className="toon-calendar-subtitle">第 {weekNumber} 周门诊轮转</p>
        </div>
      </div>

      {/* 专科选择 */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: 8,
        padding: '12px 16px', marginBottom: 16,
        background: '#fff', border: '3px solid var(--toon-border)',
        borderRadius: 'var(--toon-radius)', boxShadow: 'var(--toon-shadow-sm)',
        width: 'fit-content',
      }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--toon-text)', marginRight: 4, alignSelf: 'center' }}>选择专科：</span>
        {SPECIALTIES.map(s => (
          <button
            key={s}
            onClick={() => onSelectSpecialty?.(s)}
            style={{
              padding: '5px 12px', fontSize: 12, fontWeight: 700,
              borderRadius: 999, border: '2px solid var(--toon-border)',
              cursor: 'pointer', fontFamily: 'var(--toon-font)',
              background: selectedSpecialty === s ? 'var(--toon-primary)' : '#f0f0f0',
              color: selectedSpecialty === s ? '#fff' : 'var(--toon-text)',
              boxShadow: selectedSpecialty === s ? 'var(--toon-shadow-sm)' : 'none',
              transition: 'all 0.15s',
            }}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="toon-calendar-grid">
        {DAYS.map((dayName, idx) => {
          const dayNum = idx + 1
          const isCompleted = completedDays.includes(dayNum)
          const isCurrent = dayNum === currentDay
          const isLocked = dayNum > currentDay && !isCompleted

          return (
            <button
              key={dayNum}
              onClick={() => !isLocked && onSelectDay(dayNum)}
              disabled={isLocked}
              className={`toon-day-card ${isCurrent ? 'current' : ''} ${isCompleted ? 'completed' : ''} ${isLocked ? 'locked' : ''}`}
            >
              <span className="toon-day-name">{dayName}</span>
              <div className="toon-day-icon">
                {isCompleted ? <Check size={24} /> : isLocked ? <Lock size={20} /> : <ChevronRight size={20} />}
              </div>
              <span className="toon-day-status">
                {isCompleted ? '已完成' : isCurrent ? '进行中' : isLocked ? '未解锁' : '待开始'}
              </span>
            </button>
          )
        })}
      </div>

      <div className="toon-info-box" style={{ width: 'fit-content' }}>
        <p>
          每天门诊接待 <strong>4 位</strong> 病人。完成当日任意 1 例问诊后即可解锁下一天，仍可继续完成当天剩余病例。
          完成一周（每天至少完成 1 例）后，无论成绩如何均可进入下一周，并晋级到更高难度。
        </p>
      </div>
    </div>
  )
}
