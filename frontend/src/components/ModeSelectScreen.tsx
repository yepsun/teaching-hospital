import { useState, useEffect } from 'react'
import type { User } from '../types'
import { Stethoscope, Zap, Gamepad2, GraduationCap, Trophy, X } from 'lucide-react'
import { getLeaderboard, type LeaderboardEntry } from '../api/client'

interface ModeSelectScreenProps {
  user: User | null;
  onSelectMode: (mode: string) => void;
}

export default function ModeSelectScreen({ user, onSelectMode }: ModeSelectScreenProps) {
  const [hovered, setHovered] = useState<string | null>(null)
  const [leaderboardOpen, setLeaderboardOpen] = useState(false)
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([])
  const [leaderboardLoading, setLeaderboardLoading] = useState(false)

  useEffect(() => {
    if (leaderboardOpen) {
      setLeaderboardLoading(true)
      getLeaderboard()
        .then((res) => {
          if (res.success) {
            setLeaderboardEntries(res.entries)
          }
        })
        .catch(() => setLeaderboardEntries([]))
        .finally(() => setLeaderboardLoading(false))
    }
  }, [leaderboardOpen])

  return (
    <div className="mode-select-screen" style={{ padding: '40px 24px', maxWidth: 1000, margin: '0 auto' }}>
      <div style={{ marginBottom: 32 }}>
        <h2 style={{ margin: 0, fontSize: 28, fontWeight: 800, fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)' }}>
          请选择训练模式
        </h2>
        <p style={{ margin: '8px 0 0', color: 'var(--toon-text-light)', fontSize: 14, fontWeight: 600 }}>
          欢迎，{user?.name} — 选择一种模式开始训练
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        {/* 门诊 */}
        <div
          className="mode-card tap"
          onClick={() => onSelectMode('outpatient')}
          onMouseEnter={() => setHovered('outpatient')}
          onMouseLeave={() => setHovered(null)}
          style={{
            position: 'relative',
            border: '3px solid var(--toon-border)',
            borderRadius: 'var(--toon-radius)',
            padding: 28,
            background: hovered === 'outpatient' ? '#e6f7ed' : '#fff',
            cursor: 'pointer',
            transition: 'all 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
            boxShadow: hovered === 'outpatient' ? 'var(--toon-shadow)' : 'var(--toon-shadow-sm)',
            transform: hovered === 'outpatient' ? 'translateY(-4px)' : 'none',
          }}
        >
          <button
            className="toon-btn toon-btn-ghost"
            onClick={(e) => { e.stopPropagation(); setLeaderboardOpen(true) }}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              padding: '6px 12px',
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              border: '2px solid var(--toon-border)',
              borderRadius: 'var(--toon-radius)',
              background: '#fff',
              color: 'var(--toon-text)',
              cursor: 'pointer',
              zIndex: 2,
            }}
          >
            <Trophy size={14} color="#e6a817" />
            排行榜
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 'var(--toon-radius)',
              background: '#d4edda', display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: '3px solid var(--toon-border)',
            }}>
              <Stethoscope size={26} color="#28a745" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--toon-text)', fontFamily: 'var(--toon-font-display)' }}>门诊</h3>
              <p style={{ margin: '2px 0 0', color: 'var(--toon-text-light)', fontSize: 12, fontWeight: 700 }}>自适应门诊周</p>
            </div>
          </div>
          <p style={{ color: '#555', lineHeight: 1.6, fontSize: 13, fontWeight: 600 }}>
            模拟门诊接诊流程，动态生成病例进行问诊练习。包含完整的病史采集、体格检查、诊断与处置环节。
          </p>
          <div style={{ marginTop: 14, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="chip" style={{ background: '#d4edda', color: '#155724', fontWeight: 700 }}>病例选择</span>
            <span className="chip" style={{ background: '#d4edda', color: '#155724', fontWeight: 700 }}>病史采集</span>
            <span className="chip" style={{ background: '#d4edda', color: '#155724', fontWeight: 700 }}>结构化评估</span>
          </div>
        </div>

        {/* 急诊 */}
        <div
          className="mode-card tap"
          onClick={() => onSelectMode('emergency')}
          onMouseEnter={() => setHovered('emergency')}
          onMouseLeave={() => setHovered(null)}
          style={{
            border: '3px solid var(--toon-border)',
            borderRadius: 'var(--toon-radius)',
            padding: 28,
            background: hovered === 'emergency' ? '#fdecea' : '#fff',
            cursor: 'pointer',
            transition: 'all 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
            boxShadow: hovered === 'emergency' ? 'var(--toon-shadow)' : 'var(--toon-shadow-sm)',
            transform: hovered === 'emergency' ? 'translateY(-4px)' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 'var(--toon-radius)',
              background: '#f8d7da', display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: '3px solid var(--toon-border)',
            }}>
              <Zap size={26} color="#dc3545" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--toon-text)', fontFamily: 'var(--toon-font-display)' }}>急诊</h3>
              <p style={{ margin: '2px 0 0', color: 'var(--toon-text-light)', fontSize: 12, fontWeight: 700 }}>Emergency</p>
            </div>
          </div>
          <p style={{ color: '#555', lineHeight: 1.6, fontSize: 13, fontWeight: 600 }}>
            模拟急诊科高强度接诊场景，快速识别危重征象，锻炼急诊思维与处置决策能力。
          </p>
          <div style={{ marginTop: 14, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="chip" style={{ background: '#f8d7da', color: '#721c24', fontWeight: 700 }}>快速分诊</span>
            <span className="chip" style={{ background: '#f8d7da', color: '#721c24', fontWeight: 700 }}>危重症识别</span>
            <span className="chip" style={{ background: '#f8d7da', color: '#721c24', fontWeight: 700 }}>紧急处置</span>
          </div>
        </div>

        {/* 病房思维 */}
        <div
          className="mode-card tap"
          onClick={() => onSelectMode('adventure')}
          onMouseEnter={() => setHovered('adventure')}
          onMouseLeave={() => setHovered(null)}
          style={{
            border: '3px solid var(--toon-border)',
            borderRadius: 'var(--toon-radius)',
            padding: 28,
            background: hovered === 'adventure' ? '#e8f0fe' : '#fff',
            cursor: 'pointer',
            transition: 'all 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
            boxShadow: hovered === 'adventure' ? 'var(--toon-shadow)' : 'var(--toon-shadow-sm)',
            transform: hovered === 'adventure' ? 'translateY(-4px)' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 'var(--toon-radius)',
              background: '#d6e4ff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: '3px solid var(--toon-border)',
            }}>
              <Gamepad2 size={26} color="#4a6cf7" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--toon-text)', fontFamily: 'var(--toon-font-display)' }}>病房思维</h3>
              <p style={{ margin: '2px 0 0', color: 'var(--toon-text-light)', fontSize: 12, fontWeight: 700 }}>Adventure Game</p>
            </div>
          </div>
          <p style={{ color: '#555', lineHeight: 1.6, fontSize: 13, fontWeight: 600 }}>
            以冒险闯关的形式探索临床病例，在沉浸式叙事中做出诊疗决策，体验分支剧情与多结局玩法。
          </p>
          <div style={{ marginTop: 14, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="chip" style={{ background: '#d6e4ff', color: '#1a3a8a', fontWeight: 700 }}>分支剧情</span>
            <span className="chip" style={{ background: '#d6e4ff', color: '#1a3a8a', fontWeight: 700 }}>决策探索</span>
            <span className="chip" style={{ background: '#d6e4ff', color: '#1a3a8a', fontWeight: 700 }}>多结局</span>
          </div>
        </div>

        {/* 临床考核官 */}
        <div
          className="mode-card tap"
          onClick={() => onSelectMode('exam')}
          onMouseEnter={() => setHovered('exam')}
          onMouseLeave={() => setHovered(null)}
          style={{
            border: '3px solid var(--toon-border)',
            borderRadius: 'var(--toon-radius)',
            padding: 28,
            background: hovered === 'exam' ? '#fff3e0' : '#fff',
            cursor: 'pointer',
            transition: 'all 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
            boxShadow: hovered === 'exam' ? 'var(--toon-shadow)' : 'var(--toon-shadow-sm)',
            transform: hovered === 'exam' ? 'translateY(-4px)' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 'var(--toon-radius)',
              background: '#ffe0b2', display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: '3px solid var(--toon-border)',
            }}>
              <GraduationCap size={26} color="#e67e22" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--toon-text)', fontFamily: 'var(--toon-font-display)' }}>临床考核官</h3>
              <p style={{ margin: '2px 0 0', color: 'var(--toon-text-light)', fontSize: 12, fontWeight: 700 }}>Clinical Exam</p>
            </div>
          </div>
          <p style={{ color: '#555', lineHeight: 1.6, fontSize: 13, fontWeight: 600 }}>
            模拟临床考核场景，在规定时间内完成标准化病例的诊疗全流程，获取多维度的能力评分报告。
          </p>
          <div style={{ marginTop: 14, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="chip" style={{ background: '#ffe0b2', color: '#7b4a0e', fontWeight: 700 }}>标准化考核</span>
            <span className="chip" style={{ background: '#ffe0b2', color: '#7b4a0e', fontWeight: 700 }}>多维度评分</span>
            <span className="chip" style={{ background: '#ffe0b2', color: '#7b4a0e', fontWeight: 700 }}>能力报告</span>
          </div>
        </div>
      </div>

      {/* 排行榜弹窗 */}
      {leaderboardOpen && (
        <div
          className="toon-modal-overlay"
          onClick={() => setLeaderboardOpen(false)}
          style={{ zIndex: 200 }}
        >
          <div
            className="toon-modal"
            style={{ maxWidth: 720, width: '96%', padding: 0, overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="toon-modal-header" style={{ padding: '1rem 1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Trophy size={22} />
                <h2 style={{ margin: 0, fontSize: 18 }}>门诊能力排行榜</h2>
              </div>
              <button
                className="toon-modal-close"
                onClick={() => setLeaderboardOpen(false)}
                style={{ padding: 6 }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="toon-modal-body" style={{ padding: '1rem 1.25rem', maxHeight: '60vh', overflowY: 'auto' }}>
              {leaderboardLoading ? (
                <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--toon-text-light)', fontWeight: 700 }}>
                  加载中...
                </div>
              ) : leaderboardEntries.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--toon-text-light)', fontWeight: 700 }}>
                  暂无数据
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '36px 1fr 50px 50px 50px 50px 50px 50px 50px',
                      gap: 6,
                      padding: '8px 4px',
                      fontSize: 11,
                      fontWeight: 800,
                      color: 'var(--toon-text-light)',
                      borderBottom: '2px solid var(--toon-border)',
                    }}
                  >
                    <span>排名</span>
                    <span>姓名</span>
                    <span style={{ textAlign: 'right' }}>总分</span>
                    <span style={{ textAlign: 'right' }}>病史</span>
                    <span style={{ textAlign: 'right' }}>查体</span>
                    <span style={{ textAlign: 'right' }}>辅检</span>
                    <span style={{ textAlign: 'right' }}>诊断</span>
                    <span style={{ textAlign: 'right' }}>病历</span>
                    <span style={{ textAlign: 'right' }}>沟通</span>
                  </div>
                  {leaderboardEntries.map((entry, index) => (
                    <div
                      key={entry.user_id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '36px 1fr 50px 50px 50px 50px 50px 50px 50px',
                        gap: 6,
                        padding: '8px 4px',
                        fontSize: 12,
                        fontWeight: 700,
                        background: index % 2 === 0 ? '#f8f9fa' : 'transparent',
                        borderRadius: 6,
                        alignItems: 'center',
                      }}
                    >
                      <span
                        style={{
                          color: index === 0 ? '#e6a817' : index === 1 ? '#9ca3af' : index === 2 ? '#b45309' : 'var(--toon-text)',
                          fontWeight: 800,
                        }}
                      >
                        {index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : index + 1}
                      </span>
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ color: 'var(--toon-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 800 }}>
                          {entry.name}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--toon-text-light)', fontWeight: 600, marginTop: 2 }}>
                          完成{entry.completed_count}例 · 难度{entry.avg_difficulty}
                        </div>
                      </div>
                      <span style={{ textAlign: 'right', color: '#28a745', fontWeight: 800 }}>{entry.score}</span>
                      <span style={{ textAlign: 'right', color: 'var(--toon-text-light)' }}>{entry.history_taking}</span>
                      <span style={{ textAlign: 'right', color: 'var(--toon-text-light)' }}>{entry.physical_exam}</span>
                      <span style={{ textAlign: 'right', color: 'var(--toon-text-light)' }}>{entry.auxiliary_exam}</span>
                      <span style={{ textAlign: 'right', color: 'var(--toon-text-light)' }}>{entry.diagnosis}</span>
                      <span style={{ textAlign: 'right', color: 'var(--toon-text-light)' }}>{entry.record_writing}</span>
                      <span style={{ textAlign: 'right', color: 'var(--toon-text-light)' }}>{entry.communication}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
