import { useState, useEffect, useRef, useCallback, Suspense } from 'react'
import type { User, PatientCase, EmergencyPhase, StructuredAuxiliaryExam } from '../types'
import { useVSPSession } from '../hooks/useVSPSession'
import BriefScreen from './BriefScreen'
import TriageScreen from './TriageScreen'
import ABCDEOverlay from './ABCDEOverlay'
import DispositionSelector from './DispositionSelector'
import ChatInterface from './ChatInterface'
import BodyExamOverlay from './BodyExamOverlay'
import AuxiliaryExamOverlay from './AuxiliaryExamOverlay'
import EvaluationModal from './EvaluationModal'
import {
  fetchEmergencyCases,
  submitEmergencyTriage,
  submitEmergencyABCDE,
  submitEmergencyDisposition,
  saveEmergencySession,
  getEmergencyEvaluation,
  getEmergencyActionFeedback,
  appendMessage,
} from '../api/client'
import {
  Mic, MicOff, Play, Square, FileText, MessageSquare, ArrowLeft,
  Activity, FlaskConical, Stethoscope, Clock, Zap, AlertCircle, CheckCircle2,
  Eye,
} from 'lucide-react'
import { Canvas } from '@react-three/fiber'
import { ClinicScene, EmergencyRoomScene, SceneCamera } from './three'
import VitalSignsOverlay from './VitalSignsOverlay'

interface EmergencyModeProps {
  user: User | null;
  onBack?: () => void;
}

const TIME_SCALE_MS = 5000 // 真实5秒 = 游戏1分钟

export default function EmergencyMode({ user, onBack }: EmergencyModeProps) {
  const name = user?.name || ''
  const staffId = user?.staff_id || ''

  const [phase, setPhase] = useState<EmergencyPhase>('room')
  const [cases, setCases] = useState<PatientCase[]>([])
  const [selectedCase, setSelectedCase] = useState<PatientCase | null>(null)
  const [triageResult, setTriageResult] = useState<string | null>(null)
  const [abcdeResult, setAbcdeResult] = useState<Record<string, string[]> | null>(null)
  const [elapsedMinutes, setElapsedMinutes] = useState(0)
  const [pendingTests, setPendingTests] = useState<Array<{ test: string; deliverAt: number; result: string }>>([])
  const [deliveredTests, setDeliveredTests] = useState<Array<{ test: string; result: string }>>([])
  const [showDelayedResult, setShowDelayedResult] = useState<{ test: string; result: string } | null>(null)
  const [bodyExamOpen, setBodyExamOpen] = useState(false)
  const [auxExamOpen, setAuxExamOpen] = useState(false)
  const [dispositionOpen, setDispositionOpen] = useState(false)
  const [hasRestarted, setHasRestarted] = useState(false)
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false)
  const [hasEndedEncounter, setHasEndedEncounter] = useState(false)
  const [isTopView, setIsTopView] = useState(false)
  const [criticalActionStates, setCriticalActionStates] = useState<Record<string, {
    triggeredAt: number;
    completed: boolean;
    completedAt?: number;
    missed: boolean;
  }>>({})
  const [actionInput, setActionInput] = useState('')
  const [vitalsOverride, setVitalsOverride] = useState<Partial<import('../types').Vitals>>({})

  const dialogContentRef = useRef<HTMLDivElement | null>(null)
  const pendingTestsRef = useRef(pendingTests)
  pendingTestsRef.current = pendingTests
  const triggeredTimelineRef = useRef<Set<string>>(new Set())

  const {
    sessionId,
    isSessionActive,
    messages,
    setMessages,
    isVoiceEnabled,
    setIsVoiceEnabled,
    isRecording,
    isPlayingTTS,
    isListening,
    evaluation,
    structuredEvaluation,
    setStructuredEvaluation,
    isGeneratingEvaluation,
    isEvaluationModalOpen,
    setIsEvaluationModalOpen,
    startSession,
    endSession,
    sendMessage,
    toggleListening,
    generateEvaluation,
    clearSessionState,
  } = useVSPSession({
    userName: name,
    staffId,
    selectedCase,
    mode: 'emergency',
    getElapsedMinutes: () => elapsedMinutes,
  })

  // ── Load cases ──
  useEffect(() => {
    fetchCases()
  }, [])

  const fetchCases = async () => {
    try {
      const res = await fetchEmergencyCases()
      setCases(res.cases)
      const hasSaved = staffId && localStorage.getItem(`vsp_emergency_state_${staffId}`)
      if (res.cases.length > 0 && !hasSaved) {
        setSelectedCase(res.cases[0])
      }
    } catch (error) {
      console.error('获取急诊病例失败:', error)
    }
  }

  // ── Persist state to localStorage ──
  useEffect(() => {
    if (!staffId || !selectedCase) return
    const state = {
      phase,
      selectedCaseId: String(selectedCase.id),
      triageResult,
      abcdeResult,
      elapsedMinutes,
      pendingTests,
      deliveredTests,
      hasRestarted,
      hasEndedEncounter,
      messages,
    }
    localStorage.setItem(`vsp_emergency_state_${staffId}`, JSON.stringify(state))
  }, [phase, selectedCase, triageResult, abcdeResult, elapsedMinutes, pendingTests, deliveredTests, hasRestarted, hasEndedEncounter, messages, staffId])

  // ── Restore state from localStorage ──
  useEffect(() => {
    if (!staffId || cases.length === 0) return
    const raw = localStorage.getItem(`vsp_emergency_state_${staffId}`)
    if (!raw) return
    try {
      const saved = JSON.parse(raw)
      const matchedCase = cases.find(c => String(c.id) === saved.selectedCaseId)
      if (!matchedCase) return
      setSelectedCase(matchedCase)
      const hasProgress = saved.phase !== 'room' || saved.triageResult || saved.abcdeResult || (saved.messages?.length > 0)
      // 如果上次会话已结束，清除旧状态，从头开始
      if (saved.hasEndedEncounter) {
        localStorage.removeItem(`vsp_emergency_state_${staffId}`)
        return
      }
      if (hasProgress) {
        setPhase(saved.phase || 'room')
        setTriageResult(saved.triageResult ?? null)
        setAbcdeResult(saved.abcdeResult ?? null)
        setElapsedMinutes(saved.elapsedMinutes || 0)
        setPendingTests(saved.pendingTests || [])
        setDeliveredTests(saved.deliveredTests || [])
        setHasRestarted(saved.hasRestarted || false)
        setHasEndedEncounter(false)
        if (saved.messages?.length) {
          setMessages(saved.messages)
        }
      }
    } catch (e) {
      console.error('恢复急诊状态失败:', e)
    }
  }, [staffId, cases])

  // ── Auto scroll dialog ──
  useEffect(() => {
    if (dialogContentRef.current) {
      dialogContentRef.current.scrollTop = dialogContentRef.current.scrollHeight
    }
  }, [messages])

  // ── Elapsed time timer ──
  useEffect(() => {
    if (phase !== 'encounter' || !isSessionActive) return
    const timer = setInterval(() => {
      setElapsedMinutes(prev => prev + 1)
    }, TIME_SCALE_MS)
    return () => clearInterval(timer)
  }, [phase, isSessionActive])

  // ── Delayed test delivery ──
  useEffect(() => {
    const toDeliver = pendingTestsRef.current.filter(pt => elapsedMinutes >= pt.deliverAt)
    if (toDeliver.length > 0) {
      setPendingTests(prev => prev.filter(pt => elapsedMinutes < pt.deliverAt))
      setDeliveredTests(prev => [...prev, ...toDeliver])
      setShowDelayedResult(toDeliver[toDeliver.length - 1])
    }
  }, [elapsedMinutes])

  // ── Timeline event triggering ──
  useEffect(() => {
    if (phase !== 'encounter' || !isSessionActive || !selectedCase?.timeline_events) return
    selectedCase.timeline_events.forEach((event, index) => {
      const id = `te-${selectedCase.id}-${index}`
      const triggerMatch = event.trigger.match(/(?:time[:\s]*)?(\d+)/)
      if (!triggerMatch) return
      const triggerMin = parseInt(triggerMatch[1], 10)
      if (elapsedMinutes >= triggerMin && !triggeredTimelineRef.current.has(id)) {
        triggeredTimelineRef.current.add(id)
        // Insert AI message into chat UI
        if (event.ai_message) {
          setMessages(prev => [...prev, { role: 'assistant', content: event.ai_message }])
          // Notify backend to append to dialog history
          if (sessionId) {
            appendMessage({ session_id: sessionId, role: 'assistant', content: event.ai_message })
              .catch(e => console.error('追加 timeline message 失败:', e))
          }
        }
        // Apply vitals change from timeline event
        if (event.vitals_change && Object.keys(event.vitals_change).length > 0) {
          setVitalsOverride(prev => ({ ...prev, ...event.vitals_change }))
        }
        // Initialize critical action tracking
        if (event.required_action) {
          setCriticalActionStates(prev => ({
            ...prev,
            [id]: { triggeredAt: elapsedMinutes, completed: false, missed: false }
          }))
        }
      }
    })
  }, [elapsedMinutes, phase, isSessionActive, selectedCase, sessionId, setMessages])

  // ── Critical action detection ──
  useEffect(() => {
    if (!selectedCase?.timeline_events || messages.length === 0) return
    const latestMsg = messages[messages.length - 1]
    if (latestMsg.role !== 'user' || !latestMsg.content) return
    const msgContent = latestMsg.content
    const msgElapsed = latestMsg.elapsed_minutes ?? elapsedMinutes
    selectedCase.timeline_events.forEach((event, index) => {
      const id = `te-${selectedCase.id}-${index}`
      const state = criticalActionStates[id]
      if (!state || state.completed || state.missed || !event.required_action) return
      const action = event.required_action
      const deadline = state.triggeredAt + action.time_window_minutes
      if (msgElapsed > deadline) {
        // Mark as missed if time window exceeded
        setCriticalActionStates(prev => ({ ...prev, [id]: { ...prev[id], missed: true } }))
        return
      }
      const matched = action.keywords.some(kw => msgContent.includes(kw))
      if (matched) {
        setCriticalActionStates(prev => ({ ...prev, [id]: { ...prev[id], completed: true, completedAt: msgElapsed } }))
      }
    })
  }, [messages, selectedCase, elapsedMinutes, criticalActionStates])

  // ── Auto save session ──
  useEffect(() => {
    if (!staffId || !selectedCase || phase !== 'encounter') return
    const timer = setTimeout(() => {
      saveEmergencySession({
        user_id: staffId,
        case_id: String(selectedCase.id),
        session_id: sessionId || undefined,
        elapsed_minutes: elapsedMinutes,
        triage_result: triageResult ?? undefined,
        abcde_result: abcdeResult ?? undefined,
        messages,
        pending_tests: pendingTests,
        timeline_triggered: [],
      }).catch(e => console.error('自动保存急诊会话失败:', e))
    }, 2000)
    return () => clearTimeout(timer)
  }, [messages, elapsedMinutes, triageResult, abcdeResult, pendingTests, phase, staffId, selectedCase, sessionId])

  // ── Handlers ──
  const handleSelectCase = (c: PatientCase) => {
    if (!isSessionActive) {
      setSelectedCase(c)
      setVitalsOverride({})
    }
  }

  const handleSubmitTriage = async (level: string) => {
    setTriageResult(level)
    if (staffId && selectedCase) {
      await submitEmergencyTriage({
        user_id: staffId,
        case_id: String(selectedCase.id),
        triage_level: level,
      })
    }
    setPhase('brief')
  }

  const handleSubmitABCDE = async (data: Record<string, string[]>) => {
    setAbcdeResult(data)
    if (staffId && selectedCase) {
      await submitEmergencyABCDE({
        user_id: staffId,
        case_id: String(selectedCase.id),
        abcde_data: data,
      })
    }
    setPhase('encounter')
  }

  const handleEndEncounter = async () => {
    await endSession()
    setHasEndedEncounter(true)
    setPhase('disposition')
  }

  const handleConfirmRestart = async () => {
    setRestartConfirmOpen(false)
    setHasRestarted(true)
    setHasEndedEncounter(false)
    if (isSessionActive) {
      await endSession()
    }
    clearSessionState()
    setElapsedMinutes(0)
    setPendingTests([])
    setDeliveredTests([])
    setVitalsOverride({})
    await startSession()
  }

  const handleSubmitDisposition = async (ids: string[]) => {
    if (staffId && selectedCase) {
      await submitEmergencyDisposition({
        user_id: staffId,
        case_id: String(selectedCase.id),
        disposition_ids: ids,
      })
    }
    setDispositionOpen(false)
    await generateEvaluation({
      conversationLog: messages,
      timelineEvents: selectedCase?.timeline_events || [],
      criticalActionStates: Object.fromEntries(
        Object.entries(criticalActionStates).map(([k, v]) => [
          k,
          { triggered_at: v.triggeredAt, completed: v.completed, completed_at: v.completedAt, missed: v.missed }
        ])
      )
    })
  }

  const handleSubmitAction = useCallback(async () => {
    if (!actionInput.trim() || !isSessionActive || !sessionId) return
    const actionText = actionInput.trim()
    setMessages(prev => [...prev, {
      role: 'user',
      content: actionText,
      elapsed_minutes: elapsedMinutes,
      is_action: true
    }])
    setActionInput('')

    try {
      const res = await getEmergencyActionFeedback({
        session_id: sessionId,
        action_text: actionText,
        elapsed_minutes: elapsedMinutes,
      })
      if (res.success) {
        let feedbackText = res.feedback?.trim() || '已执行医嘱，继续监测中。'
        // 兜底清理：去掉可能残留的角色前缀
        feedbackText = feedbackText.replace(/^(患者|护士|家属|医生)[：:]/, '')
        setMessages(prev => [...prev, { role: 'assistant', content: feedbackText, is_nurse: true }])
        if (res.vitals_update && Object.keys(res.vitals_update).length > 0) {
          setVitalsOverride(prev => ({ ...prev, ...res.vitals_update }))
        }
        if (sessionId) {
          appendMessage({ session_id: sessionId, role: 'assistant', content: feedbackText })
            .catch(e => console.error('追加反馈消息失败:', e))
        }
      }
    } catch (e) {
      console.error('获取处置反馈失败:', e)
      // 网络/后端异常时也给默认护士反馈，避免用户困惑
      const fallbackText = '护士：医嘱已收到，正在执行。'
      setMessages(prev => [...prev, { role: 'assistant', content: fallbackText, is_nurse: true }])
      if (sessionId) {
        appendMessage({ session_id: sessionId, role: 'assistant', content: fallbackText })
          .catch(err => console.error('追加默认反馈消息失败:', err))
      }
    }
  }, [actionInput, isSessionActive, elapsedMinutes, setMessages, sessionId])

  const handleAuxExamClose = useCallback(() => {
    setAuxExamOpen(false)
    if (!selectedCase?.id || !selectedCase?.delayed_tests) return
    try {
      const raw = localStorage.getItem(`vsp_aux_exam_${selectedCase.id}`)
      if (!raw) return
      const data = JSON.parse(raw)
      const selectedTests: string[] = data.selectedTests || []
      const delayedMap = new Map(selectedCase.delayed_tests.map(d => [d.test, d]))

      selectedTests.forEach(testName => {
        const config = delayedMap.get(testName)
        if (!config) return
        setPendingTests(prev => {
          if (prev.some(p => p.test === testName)) return prev
          if (deliveredTests.some(d => d.test === testName)) return prev
          return [
            ...prev,
            {
              test: testName,
              deliverAt: elapsedMinutes + config.delay_minutes,
              result: config.result,
            },
          ]
        })
      })
    } catch (e) {
      console.error('处理延迟检查失败:', e)
    }
  }, [selectedCase, elapsedMinutes, deliveredTests])

  // ── Filter auxiliary exam for instant / delayed tests ──
  const getFilteredAuxExam = useCallback((): StructuredAuxiliaryExam | null | undefined => {
    if (!selectedCase?.structured_auxiliary_exam) return selectedCase?.structured_auxiliary_exam
    const base = selectedCase.structured_auxiliary_exam
    const filteredResults = { ...base.test_results }

    // 读取用户已申请的检查
    let selectedTests: string[] = []
    try {
      const raw = localStorage.getItem(`vsp_aux_exam_${selectedCase.id}`)
      if (raw) {
        const data = JSON.parse(raw)
        selectedTests = data.selectedTests || []
      }
    } catch {}

    // 即时检查：已申请则显示结果，未申请则提示
    selectedCase.instant_tests?.forEach(it => {
      if (!filteredResults[it]) return
      if (!selectedTests.includes(it)) {
        filteredResults[it] = {
          ...filteredResults[it],
          status: 'normal' as const,
          findings: `【未申请】如需查看${it}结果，请在左侧勾选该检查项目。`,
        }
      }
    })

    // 延迟检查：未申请 → 提示；pending → 进行中；delivered → 结果
    selectedCase.delayed_tests?.forEach(dt => {
      if (!filteredResults[dt.test]) return
      const delivered = deliveredTests.find(d => d.test === dt.test)
      const pending = pendingTests.find(p => p.test === dt.test)
      const isSelected = selectedTests.includes(dt.test)

      if (!isSelected) {
        filteredResults[dt.test] = {
          ...filteredResults[dt.test],
          status: 'normal' as const,
          findings: `【未申请】如需查看${dt.test}结果，请在左侧勾选该检查项目。预计出具时间约 ${dt.delay_minutes} 分钟。`,
        }
      } else if (delivered) {
        filteredResults[dt.test] = {
          ...filteredResults[dt.test],
          findings: delivered.result,
        }
      } else if (pending) {
        filteredResults[dt.test] = {
          ...filteredResults[dt.test],
          status: 'normal' as const,
          findings: `【检查进行中】已申请${dt.test}，预计约 ${Math.max(0, pending.deliverAt - elapsedMinutes)} 分钟后出结果。请继续处置患者，稍后将自动推送报告。`,
        }
      } else {
        // 已勾选但还未加入 pending（弹窗关闭后将进入 pending）
        filteredResults[dt.test] = {
          ...filteredResults[dt.test],
          status: 'normal' as const,
          findings: `【已申请】${dt.test}申请已提交，正在处理中...`,
        }
      }
    })

    return { ...base, test_results: filteredResults }
  }, [selectedCase, elapsedMinutes, pendingTests, deliveredTests])

  // ── Golden time progress ──
  const goldenTime = selectedCase?.golden_time
  const goldenProgress = goldenTime
    ? Math.min(100, (elapsedMinutes / goldenTime.window_minutes) * 100)
    : 0
  const isGoldenExpired = goldenTime ? elapsedMinutes > goldenTime.window_minutes : false

  // ── Breadcrumbs ──
  const breadcrumbs = ['急诊']
  if (phase === 'triage') breadcrumbs.push('预检分诊')
  if (phase === 'brief') breadcrumbs.push('预检分诊', '病历摘要')
  if (phase === 'abcde') breadcrumbs.push('预检分诊', '病历摘要', 'ABCDE评估')
  if (phase === 'encounter') breadcrumbs.push('预检分诊', '病历摘要', 'ABCDE评估', '问诊处置')
  if (phase === 'disposition') breadcrumbs.push('预检分诊', '病历摘要', 'ABCDE评估', '问诊处置', '最终处置')

  return (
    <div style={{ fontFamily: 'var(--toon-font)' }}>
      {/* Top breadcrumb */}
      <div className="toon-breadcrumb" style={{ margin: '12px 24px' }}>
        {breadcrumbs.map((crumb, i) => (
          <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {i > 0 && <span className="toon-breadcrumb-sep">/</span>}
            <span className={i === breadcrumbs.length - 1 ? 'toon-breadcrumb-current' : ''}>
              {crumb}
            </span>
          </span>
        ))}
      </div>

      {/* ========== ROOM: Case selection ========== */}
      {phase === 'room' && (
        <div style={{ padding: '24px', maxWidth: 1100, margin: '0 auto' }}>
          {onBack && (
            <div style={{ marginBottom: 16 }}>
              <button className="toon-btn toon-btn-ghost" onClick={onBack}>
                <ArrowLeft size={16} />
                返回首页
              </button>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <Zap size={24} color="#dc3545" />
            <h2 style={{ fontSize: 20, margin: 0, color: '#dc3545', fontWeight: 800, fontFamily: 'var(--toon-font-display)' }}>
              选择急诊病例
            </h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
            {cases.map((c) => (
              <div
                key={c.id}
                onClick={() => handleSelectCase(c)}
                style={{
                  border: `3px solid ${selectedCase?.id === c.id ? '#dc3545' : 'var(--toon-border)'}`,
                  borderRadius: 'var(--toon-radius)',
                  padding: 16,
                  cursor: 'pointer',
                  background: selectedCase?.id === c.id ? '#fdecea' : '#fff',
                  transition: 'all 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
                  boxShadow: selectedCase?.id === c.id ? 'var(--toon-shadow)' : 'var(--toon-shadow-sm)',
                  transform: selectedCase?.id === c.id ? 'translateY(-2px)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                  <div className="toon-avatar" style={{ width: 44, height: 44 }}>
                    {c.avatar ? (
                      <img src={`data:image/jpeg;base64,${c.avatar}`} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontSize: 18 }}>🧑</span>
                    )}
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 18, fontFamily: 'var(--toon-font)', color: 'var(--toon-text)' }}>
                      {c.patient_name || c.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--toon-text-light)', marginTop: 4, fontWeight: 700 }}>
                      {c.gender === 'male' ? '男' : c.gender === 'female' ? '女' : '未知性别'}
                      {c.age ? ` · ${c.age}岁` : ''}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--toon-text)', marginTop: 2, fontWeight: 700 }}>
                      {c.triage_info?.chief_complaint || c.description || '未知主诉'}
                    </div>
                  </div>
                </div>
                {c.triage_info && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                    <span className="toon-badge" style={{ background: '#fff3cd', color: '#856404', border: '2px solid #ffc107', fontSize: 11 }}>
                      {c.triage_info.arrival_mode}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 28, gap: 12 }}>
            <button
              className="toon-btn toon-btn-primary"
              disabled={!selectedCase}
              onClick={() => selectedCase && setPhase('triage')}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 32px', fontSize: 16, background: '#dc3545', borderColor: '#dc3545', opacity: selectedCase ? 1 : 0.5 }}
            >
              <Play size={20} />
              开始预检分诊
            </button>
          </div>
        </div>
      )}

      {/* ========== TRIAGE ========== */}
      {phase === 'triage' && selectedCase && (
        <TriageScreen
          selectedCase={selectedCase}
          onSubmitTriage={handleSubmitTriage}
          onBack={() => setPhase('room')}
          submittedLevel={triageResult}
        />
      )}

      {/* ========== BRIEF ========== */}
      {phase === 'brief' && selectedCase && (
        <BriefScreen
          selectedCase={selectedCase}
          mode="emergency"
          onEnterEncounter={() => setPhase('abcde')}
          onBack={() => setPhase('triage')}
          triageResult={triageResult}
        />
      )}

      {/* ========== ABCDE ========== */}
      {phase === 'abcde' && selectedCase && (
        <ABCDEOverlay
          abcdeBaseline={selectedCase.abcde_baseline}
          onSubmit={handleSubmitABCDE}
          onClose={() => setPhase('brief')}
          initialSelections={abcdeResult}
          isSubmitted={!!abcdeResult}
        />
      )}

      {/* ========== ENCOUNTER ========== */}
      {phase === 'encounter' && selectedCase && (
        <div style={{ padding: '16px 24px' }}>
          {/* Toolbar */}
          <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="toon-btn toon-btn-ghost" onClick={() => setPhase('brief')} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ArrowLeft size={16} /> 返回
            </button>
            {!hasEndedEncounter && (
              <button
                className={`toon-btn ${isSessionActive ? 'toon-btn-end' : 'toon-btn-primary'}`}
                onClick={isSessionActive ? handleEndEncounter : () => startSession(messages)}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                {isSessionActive ? <Square size={16} /> : <Play size={16} />}
                {isSessionActive ? '最后处置' : '开始问诊'}
              </button>
            )}
            {isSessionActive && !hasRestarted && (
              <button className="toon-btn toon-btn-warning" onClick={() => setRestartConfirmOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                重新开始
              </button>
            )}
            <button
              className="toon-btn toon-btn-ghost"
              onClick={toggleListening}
              disabled={!isSessionActive || isPlayingTTS}
              style={{ opacity: !isSessionActive || isPlayingTTS ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {isListening ? <MicOff size={16} /> : <Mic size={16} />}
              {isPlayingTTS ? 'AI播报中...' : isListening ? '停止语音' : '语音输入'}
            </button>
            <button
              className="toon-btn toon-btn-ghost"
              onClick={() => setBodyExamOpen(true)}
              disabled={!isSessionActive}
              style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: !isSessionActive ? 0.5 : 1 }}
            >
              <Stethoscope size={16} /> 查体
            </button>
            <button
              className="toon-btn toon-btn-ghost"
              onClick={() => setAuxExamOpen(true)}
              disabled={!isSessionActive}
              style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: !isSessionActive ? 0.5 : 1 }}
            >
              <FlaskConical size={16} /> 辅助检查
            </button>
            <button
              className="toon-btn toon-btn-accent"
              onClick={() => {
                if (evaluation || structuredEvaluation) {
                  setIsEvaluationModalOpen(true)
                } else if (hasEndedEncounter) {
                  // 已结束接诊但评估未加载：尝试重新加载，否则提示
                  if (staffId && selectedCase) {
                    getEmergencyEvaluation(staffId, String(selectedCase.id))
                      .then(res => {
                        if (res.success && res.evaluation) {
                          setStructuredEvaluation(res.evaluation)
                          setIsEvaluationModalOpen(true)
                        } else {
                          alert('暂无评估内容')
                        }
                      })
                      .catch(() => alert('加载评估失败'))
                  } else {
                    alert('暂无评估内容')
                  }
                } else {
                  generateEvaluation({
                    conversationLog: messages,
                    timelineEvents: selectedCase?.timeline_events || [],
                    criticalActionStates: Object.fromEntries(
                      Object.entries(criticalActionStates).map(([k, v]) => [
                        k,
                        { triggered_at: v.triggeredAt, completed: v.completed, completed_at: v.completedAt, missed: v.missed }
                      ])
                    )
                  })
                }
              }}
              disabled={isGeneratingEvaluation || (!hasEndedEncounter && (isSessionActive || !sessionId))}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <FileText size={16} />
              {isGeneratingEvaluation ? '生成中...' : '评估反馈'}
            </button>

            {/* Golden time indicator */}
            {goldenTime && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '8px 14px',
                background: isGoldenExpired ? '#fee2e2' : '#fff7ed',
                border: `3px solid ${isGoldenExpired ? '#ef4444' : '#f59e0b'}`,
                borderRadius: 'var(--toon-radius)',
                flex: 1, minWidth: 280,
              }}>
                <AlertCircle size={18} color={isGoldenExpired ? '#dc2626' : '#d97706'} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: isGoldenExpired ? '#7f1d1d' : '#92400e', marginBottom: 4 }}>
                    {isGoldenExpired
                      ? '⚠️ 已超出关键节点时限'
                      : '⏱️ 关键节点时限监控中'
                    }
                  </div>
                  <div style={{
                    width: '100%', height: 8, borderRadius: 4,
                    background: '#e5e7eb', border: '1px solid #d1d5db', overflow: 'hidden',
                  }}>
                    <div style={{
                      width: `${goldenProgress}%`,
                      height: '100%',
                      background: isGoldenExpired ? '#ef4444' : '#f59e0b',
                      transition: 'width 0.5s ease',
                    }} />
                  </div>
                </div>
              </div>
            )}

            {/* Critical action countdowns */}
            {selectedCase?.timeline_events?.map((event, index) => {
              const id = `te-${selectedCase.id}-${index}`
              const state = criticalActionStates[id]
              if (!state || !event.required_action) return null
              const action = event.required_action
              const deadline = state.triggeredAt + action.time_window_minutes
              const remaining = Math.max(0, deadline - elapsedMinutes)
              if (state.completed) {
                return (
                  <div key={id} style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '6px 12px', borderRadius: 'var(--toon-radius-sm)',
                    background: '#dcfce7', border: '2px solid #86efac',
                  }}>
                    <CheckCircle2 size={14} color='#166534' />
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#166534' }}>
                      {event.description} — 已处理
                    </span>
                  </div>
                )
              }
              if (state.missed) {
                return (
                  <div key={id} style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '6px 12px', borderRadius: 'var(--toon-radius-sm)',
                    background: '#fee2e2', border: '2px solid #fecaca',
                  }}>
                    <AlertCircle size={14} color='#dc2626' />
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#991b1b' }}>
                      {event.description} — 已超时
                    </span>
                  </div>
                )
              }
              return (
                <div key={id} style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '6px 12px', borderRadius: 'var(--toon-radius-sm)',
                  background: '#fef2f2', border: '2px solid #fecaca',
                  animation: remaining <= 2 ? 'pulse-red 1s infinite' : 'none',
                }}>
                  <AlertCircle size={14} color='#dc2626' />
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#991b1b' }}>
                    {event.description} — 请在 {remaining} 分钟内处理
                  </span>
                </div>
              )
            })}

            {/* Elapsed time badge */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', borderRadius: 'var(--toon-radius-sm)',
              background: isGoldenExpired ? '#fee2e2' : '#f3f4f6',
              border: `2px solid ${isGoldenExpired ? '#ef4444' : 'var(--toon-border)'}`,
              marginLeft: 'auto',
            }}>
              <Clock size={14} color={isGoldenExpired ? '#dc2626' : 'var(--toon-text-light)'} />
              <span style={{ fontSize: 12, fontWeight: 800, color: isGoldenExpired ? '#dc2626' : 'var(--toon-text)' }}>
                已耗时 {elapsedMinutes} 分钟
              </span>
            </div>
          </div>

          {/* Main grid: Chat + Scene + Dialog */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, height: 'calc(100vh - 260px)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
              <ChatInterface
                onSendMessage={sendMessage}
                disabled={!isSessionActive}
                placeholder={isSessionActive ? "请输入您的问题..." : "请点击'开始问诊'按钮开始"}
              />
              {isPlayingTTS && <span style={{ fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 700, flexShrink: 0 }}>🔊 AI播报中...</span>}

              {/* 处置记录面板 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: 'var(--toon-text)' }}>
                  <Activity size={14} />
                  处置记录（与护士对话）
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    value={actionInput}
                    onChange={(e) => setActionInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSubmitAction() }}
                    placeholder={isSessionActive ? '输入医嘱或处置措施（如：静滴甘露醇125ml）' : '请点击开始问诊'}
                    disabled={!isSessionActive}
                    className="toon-input"
                    style={{ flex: 1, fontSize: 13, padding: '8px 12px' }}
                  />
                  <button
                    onClick={handleSubmitAction}
                    disabled={!isSessionActive || !actionInput.trim()}
                    className="toon-btn toon-btn-primary"
                    style={{ padding: '8px 14px', fontSize: 13 }}
                  >
                    记录
                  </button>
                </div>
              </div>

              {/* 3D Scene */}
              <div style={{
                flex: 1, minHeight: 0,
                borderRadius: 'var(--toon-radius)',
                overflow: 'hidden',
                border: '3px solid var(--toon-border)',
                position: 'relative',
              }}>
                {triageResult === 'IV' ? (
                  /* IV级：门诊诊室场景 */
                  <Canvas shadows camera={{ position: [0, 1.45, -8], fov: 65 }} style={{ background: 'linear-gradient(#e3dac7, #d4c8b0)' }}>
                    <Suspense fallback={null}>
                      <ClinicScene
                        patientName={selectedCase.patient_name || selectedCase.name}
                        patientGender={selectedCase.gender}
                        patientAge={typeof selectedCase.age === 'number' ? selectedCase.age : undefined}
                      />
                      <SceneCamera
                        spawn={isTopView ? [0, 5.5, -2.2] : [-0.75, 1.0, -3.15]}
                        lookAt={isTopView ? [0, 0, -2.2] : [-0.75, 0.85, -1.8]}
                        enableLook={!isTopView && !bodyExamOpen && !auxExamOpen && !isEvaluationModalOpen}
                      />
                    </Suspense>
                  </Canvas>
                ) : (
                  /* I-III级：抢救室场景 */
                  <Canvas shadows camera={{ position: [0.2, 1.2, -3.3], fov: 60 }} style={{ background: 'linear-gradient(#c8d4e0, #a8b8c8)' }}>
                    <Suspense fallback={null}>
                      <EmergencyRoomScene
                        patientName={selectedCase.patient_name || selectedCase.name}
                        patientGender={selectedCase.gender}
                        patientAge={typeof selectedCase.age === 'number' ? selectedCase.age : undefined}
                        vitals={selectedCase.triage_info?.initial_vitals}
                      />
                      <SceneCamera
                        spawn={isTopView ? [0, 5.5, -1.8] : [0.2, 1.2, -3.3]}
                        lookAt={isTopView ? [0, 0, -1.8] : [0, 0.8, -1.8]}
                        enableLook={!isTopView && !bodyExamOpen && !auxExamOpen && !isEvaluationModalOpen}
                      />
                    </Suspense>
                  </Canvas>
                )}

                {/* View toggle */}
                <button
                  className="toon-btn toon-btn-ghost"
                  onClick={() => setIsTopView(v => !v)}
                  style={{ position: 'absolute', top: 8, right: 8, padding: '6px 10px', fontSize: 12, zIndex: 2, background: 'rgba(255,255,255,0.85)' }}
                >
                  <Eye size={14} />
                  {isTopView ? '主视角' : '俯视图'}
                </button>

                {/* Scene hint */}
                <div style={{
                  position: 'absolute', bottom: 8, left: 8,
                  fontSize: 11, color: 'rgba(255,255,255,0.7)', fontWeight: 600,
                  pointerEvents: 'none', background: 'rgba(0,0,0,0.4)',
                  padding: '4px 8px', borderRadius: 6,
                }}>
                  在画面内拖拽转动视角
                </div>

                {/* I-III级：生命体征面板 */}
                {triageResult !== 'IV' && (
                  <VitalSignsOverlay
                    initialVitals={selectedCase.triage_info?.initial_vitals}
                    timelineEvents={selectedCase.timeline_events}
                    elapsedMinutes={elapsedMinutes}
                    overrideVitals={vitalsOverride}
                  />
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
              {/* Dialog history */}
              <div style={{
                border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
                padding: 12, display: 'flex', flexDirection: 'column', background: '#fff',
                boxShadow: 'var(--toon-shadow-sm)', flex: 1, minHeight: 0,
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 800, marginBottom: 8, color: 'var(--toon-text)', fontFamily: 'var(--toon-font)' }}>
                  <MessageSquare size={18} />
                  完整对话
                </label>
                <div ref={dialogContentRef} style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
                  {messages.map((msg, index) => (
                    <div
                      key={index}
                      className={`toon-message ${msg.is_action ? 'toon-message-action' : msg.is_nurse ? 'toon-message-nurse' : msg.role === 'user' ? 'toon-message-user' : msg.role === 'system' ? 'toon-message-system' : 'toon-message-assistant'}`}
                    >
                      {msg.role !== 'system' && (
                        <span className={`toon-message-role ${msg.role === 'user' ? 'toon-message-role-user' : msg.is_nurse ? 'toon-message-role-nurse' : 'toon-message-role-assistant'}`}>
                          {msg.is_action ? '【处置】' : msg.role === 'user' ? '医生' : msg.is_nurse ? '护士' : '患者'}
                          {msg.elapsed_minutes !== undefined && (
                            <span style={{ fontSize: 11, fontWeight: 500, opacity: 0.7, marginLeft: 4 }}>(第{msg.elapsed_minutes}分钟)</span>
                          )}:
                        </span>
                      )}
                      <span>{msg.content}</span>
                      {'streaming' in msg && msg.streaming && <span className="typing">▊</span>}
                    </div>
                  ))}
                </div>
              </div>

              {/* Pending / Delivered tests panel */}
              {(pendingTests.length > 0 || deliveredTests.length > 0) && (
                <div style={{
                  border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
                  padding: 12, background: '#fff', boxShadow: 'var(--toon-shadow-sm)',
                  maxHeight: 160, overflowY: 'auto',
                }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 800, marginBottom: 8, color: 'var(--toon-text-light)' }}>
                    <FlaskConical size={14} /> 检查队列
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {pendingTests.map(pt => (
                      <div key={pt.test} style={{
                        display: 'flex', alignItems: 'center', gap: 8,
                        padding: '6px 10px', borderRadius: 'var(--toon-radius-sm)',
                        background: '#fff7ed', border: '2px solid #fed7aa',
                        fontSize: 12, fontWeight: 700, color: '#92400e',
                      }}>
                        <Clock size={12} />
                        {pt.test} — 预计 {Math.max(0, pt.deliverAt - elapsedMinutes)} 分钟后出结果
                      </div>
                    ))}
                    {deliveredTests.map(dt => (
                      <div key={dt.test} style={{
                        display: 'flex', alignItems: 'center', gap: 8,
                        padding: '6px 10px', borderRadius: 'var(--toon-radius-sm)',
                        background: '#dcfce7', border: '2px solid #86efac',
                        fontSize: 12, fontWeight: 700, color: '#166534',
                      }}>
                        <CheckCircle2 size={12} />
                        {dt.test} — 结果已出
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========== DISPOSITION ========== */}
      {phase === 'disposition' && selectedCase && (
        <DispositionSelector
          options={selectedCase.disposition_options || []}
          onSubmit={handleSubmitDisposition}
          onClose={() => setPhase('encounter')}
        />
      )}

      {/* Overlays */}
      {bodyExamOpen && selectedCase && (
        <BodyExamOverlay
          regionalExam={selectedCase.regional_exam ?? null}
          patientName={selectedCase.patient_name || selectedCase.name}
          caseId={String(selectedCase.id)}
          onClose={() => setBodyExamOpen(false)}
        />
      )}

      {auxExamOpen && selectedCase && (
        <AuxiliaryExamOverlay
          structuredAuxiliaryExam={getFilteredAuxExam() ?? null}
          patientName={selectedCase.patient_name || selectedCase.name}
          caseId={String(selectedCase.id)}
          onClose={handleAuxExamClose}
        />
      )}

      {/* Delayed result popup */}
      {showDelayedResult && (
        <div className="toon-modal-overlay" onClick={() => setShowDelayedResult(null)}>
          <div className="toon-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div style={{
                width: 44, height: 44, borderRadius: 12,
                background: '#dcfce7', border: '3px solid #86efac',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <CheckCircle2 size={22} color="#16a34a" />
              </div>
              <h3 style={{ margin: 0, fontSize: 18, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
                {showDelayedResult.test} 结果已出
              </h3>
            </div>
            <div style={{
              background: '#fff', border: '3px solid var(--toon-border)',
              borderRadius: 'var(--toon-radius)', padding: 16,
              fontSize: 13, fontWeight: 600, lineHeight: 1.8,
              color: 'var(--toon-text)', fontFamily: 'var(--toon-font)',
              whiteSpace: 'pre-wrap',
            }}>
              {showDelayedResult.result}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="toon-btn toon-btn-primary" onClick={() => setShowDelayedResult(null)}>
                确认
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restart confirmation modal */}
      {restartConfirmOpen && (
        <div className="toon-modal-overlay" onClick={() => setRestartConfirmOpen(false)}>
          <div className="toon-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{
                width: 48, height: 48, borderRadius: 14,
                background: 'var(--toon-warning)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: '3px solid var(--toon-border)', boxShadow: 'var(--toon-shadow-sm)', flexShrink: 0,
              }}>
                <span style={{ fontSize: 24 }}>⚠️</span>
              </div>
              <h3 style={{ margin: 0, fontSize: 20, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
                重新开始问诊
              </h3>
            </div>
            <p style={{ fontSize: 14, color: 'var(--toon-text-light)', lineHeight: 1.6, marginBottom: 20, fontWeight: 700 }}>
              将清空对话记录，重新开始问诊。<br />
              <strong style={{ color: 'var(--toon-secondary)' }}>注意：每位病人只有一次重新开始的机会。确认后将无法再次重新开始。</strong>
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="toon-btn toon-btn-ghost" onClick={() => setRestartConfirmOpen(false)}>
                取消
              </button>
              <button className="toon-btn toon-btn-warning" onClick={handleConfirmRestart}>
                确认
              </button>
            </div>
          </div>
        </div>
      )}

      <EvaluationModal
        isOpen={isEvaluationModalOpen}
        onClose={() => setIsEvaluationModalOpen(false)}
        evaluation={evaluation}
        structured={structuredEvaluation}
        isLoading={isGeneratingEvaluation}
        variant="cartoon"
      />
    </div>
  )
}
