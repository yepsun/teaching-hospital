import { useState, useEffect, useRef, Suspense } from 'react'
import type { User, PatientCase, GeneratedCase, UserProgress, ClinicWeekState, OutpatientPhase, OutpatientRecord } from '../types'
import { useSession } from '../hooks/useSession'
import ExamineOverlay from './ExamineOverlay'
import BodyExamOverlay from './BodyExamOverlay'
import AuxiliaryExamOverlay from './AuxiliaryExamOverlay'
import ChatInterface from './ChatInterface'
import EvaluationModal from './EvaluationModal'
import ClinicWeekCalendar from './ClinicWeekCalendar'
import DailyQueue from './DailyQueue'
import CompetencyRadar from './CompetencyRadar'
import SafetyNetButtons, { ConsultModal, ReferralModal } from './SafetyNetButtons'
import {
  getUserProgress,
  getClinicWeek,
  scheduleNext,
  updateProgress,
  fetchGeneratedCases,
  populateQueue,
  completePatient,
  getOutpatientSession,
  saveOutpatientSession,
  uncompletePatient,
  getOutpatientRecord,
  saveOutpatientRecord,
  getOutpatientEvaluation,
} from '../api/client'
import { Mic, MicOff, Play, Square, FileText, MessageSquare, ArrowLeft, Eye, ClipboardList, Activity, FlaskConical } from 'lucide-react'
import { Canvas } from '@react-three/fiber'
import ClinicScene from './three/ClinicScene'
import { SceneCamera } from './three/SceneCamera'

interface OutpatientModeProps {
  user: User | null;
  onBack?: () => void;
}

const API_BASE_URL = 'http://localhost:8001'

function toPatientCase(g: GeneratedCase): PatientCase {
  return {
    id: g.id,
    name: g.patient_name,
    patient_name: g.patient_name,
    gender: g.gender,
    age: g.age,
    description: g.chief_complaint,
    prompt: g.prompt,
    scoring: g.scoring,
    voice: g.voice,
    avatar: g.avatar,
    department: 'outpatient',
  }
}

export default function OutpatientMode({ user, onBack }: OutpatientModeProps) {
  const name = user?.name || ''
  const staffId = user?.staff_id || ''

  const [phase, setPhase] = useState<OutpatientPhase>('week_overview')
  const [progress, setProgress] = useState<UserProgress | null>(null)
  const [weekState, setWeekState] = useState<ClinicWeekState | null>(null)
  const [generatedCases, setGeneratedCases] = useState<GeneratedCase[]>([])
  const [currentPatient, setCurrentPatient] = useState<GeneratedCase | null>(null)
  const [selectedCase, setSelectedCase] = useState<PatientCase | null>(null)
  const [examineOpen, setExamineOpen] = useState(false)
  const [bodyExamOpen, setBodyExamOpen] = useState(false)
  const [auxExamOpen, setAuxExamOpen] = useState(false)
  const [consultOpen, setConsultOpen] = useState(false)
  const [referralOpen, setReferralOpen] = useState(false)
  const [dailySummaryOpen, setDailySummaryOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [isReviewMode, setIsReviewMode] = useState(false)
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false)
  const [endConfirmOpen, setEndConfirmOpen] = useState(false)
  const [recordIncompleteOpen, setRecordIncompleteOpen] = useState(false)
  const [hasRestarted, setHasRestarted] = useState(false)
  const [isPopulating, setIsPopulating] = useState(false)
  const [visitedPatientIds, setVisitedPatientIds] = useState<string[]>([])
  const [isTopView, setIsTopView] = useState(false)
  const [activeTab, setActiveTab] = useState<'dialog' | 'record'>('dialog')
  const [outpatientRecord, setOutpatientRecord] = useState<OutpatientRecord>({
    chief_complaint: '',
    present_illness: '',
    past_history: '',
    physical_exam: '',
    auxiliary_exam: '',
    diagnosis: '',
    orders_medication: '',
    orders_exam: '',
    orders_advice: '',
  })
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>(() => {
    try {
      return localStorage.getItem('vsp_specialty') || ''
    } catch {
      return ''
    }
  })

  const dialogContentRef = useRef<HTMLDivElement | null>(null)
  const recordContentRef = useRef<HTMLDivElement | null>(null)

  const {
    sessionId,
    isSessionActive,
    messages,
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
    resumeSession,
    saveSessionState,
    endSession,
    sendMessage,
    toggleListening,
    generateEvaluation,
    clearSessionState,
  } = useSession({
    userName: name,
    staffId,
    selectedCase,
    mode: 'outpatient',
  })

  useEffect(() => {
    loadProgress()
  }, [staffId])

  useEffect(() => {
    if (dialogContentRef.current) {
      dialogContentRef.current.scrollTop = dialogContentRef.current.scrollHeight
    }
  }, [messages])

  // 自动保存会话状态（问诊进行中时每条消息后保存）
  useEffect(() => {
    if (isSessionActive && currentPatient && messages.length > 0) {
      const timer = setTimeout(() => {
        saveSessionState(currentPatient.id)
      }, 1000)
      return () => clearTimeout(timer)
    }
  }, [messages, isSessionActive, currentPatient, saveSessionState])

  // 自动保存 generatedCases 到 localStorage（按用户/周/天/专科）
  useEffect(() => {
    if (!staffId || !progress || generatedCases.length === 0) return
    const key = `vsp_generated_cases_${staffId}_${progress.current_week}_${progress.current_day}_${selectedSpecialty}`
    try {
      localStorage.setItem(key, JSON.stringify(generatedCases))
    } catch {}
  }, [generatedCases, staffId, progress, selectedSpecialty])

  // 自动保存门诊病历
  useEffect(() => {
    if (!staffId || !currentPatient) return
    const timer = setTimeout(() => {
      saveOutpatientRecord({
        user_id: staffId,
        patient_id: currentPatient.id,
        record: outpatientRecord,
      }).catch(e => console.error('自动保存病历失败:', e))
    }, 1500)
    return () => clearTimeout(timer)
  }, [outpatientRecord, staffId, currentPatient])

  // 浏览器关闭/刷新前自动保存病历（通过 ref 获取最新数据）
  const saveOnUnloadRef = useRef(() => {})
  useEffect(() => {
    if (!staffId || !currentPatient) return
    saveOnUnloadRef.current = () => {
      const payload = JSON.stringify({
        user_id: staffId,
        patient_id: currentPatient.id,
        record: outpatientRecord,
      })
      navigator.sendBeacon(
        `${API_BASE_URL}/api/save-outpatient-record`,
        new Blob([payload], { type: 'application/json' })
      )
    }
  }, [outpatientRecord, staffId, currentPatient])

  useEffect(() => {
    const handler = () => saveOnUnloadRef.current()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  const handleSwitchTab = async (tab: 'dialog' | 'record') => {
    if (activeTab !== tab && staffId && currentPatient) {
      await saveOutpatientRecord({
        user_id: staffId,
        patient_id: currentPatient.id,
        record: outpatientRecord,
      })
    }
    setActiveTab(tab)
    if (tab === 'record') {
      // 切换到门诊病历时滚动到最上方
      requestAnimationFrame(() => {
        recordContentRef.current?.scrollTo({ top: 0 })
      })
    }
  }

  const resetOutpatientRecord = () => {
    setOutpatientRecord({
      chief_complaint: '',
      present_illness: '',
      past_history: '',
      physical_exam: '',
      auxiliary_exam: '',
      diagnosis: '',
      orders_medication: '',
      orders_exam: '',
      orders_advice: '',
    })
  }

  const loadOutpatientRecord = async (patientId: string) => {
    if (!staffId) return
    try {
      const res = await getOutpatientRecord(staffId, patientId)
      if (res.success && res.record) {
        setOutpatientRecord(res.record)
      }
    } catch (e) {
      console.error('加载病历失败:', e)
    }
  }

  const loadProgress = async () => {
    try {
      if (!staffId) {
        // 未登录时提供匿名默认数据
        setProgress({
          user_id: 'anonymous',
          competency_radar: { history_taking: 0, diagnosis: 0, communication: 0, efficiency: 0 },
          current_week: 1,
          current_day: 1,
          weekly_scores: [],
          unlocked_complexity: 1,
          weak_tags: [],
        })
        setWeekState({
          user_id: 'anonymous',
          week_number: 1,
          daily_patients: {},
          completed_patients: [],
          current_patient_index: 0,
        })
        return
      }
      const res = await getUserProgress(staffId)
      if (res.success && res.progress) {
        setProgress(res.progress)
      } else {
        // API 无数据时提供默认进度
        setProgress({
          user_id: staffId,
          competency_radar: { history_taking: 0, diagnosis: 0, communication: 0, efficiency: 0 },
          current_week: 1,
          current_day: 1,
          weekly_scores: [],
          unlocked_complexity: 1,
          weak_tags: [],
        })
      }
      const weekRes = await getClinicWeek(staffId)
      if (weekRes.success && weekRes.week_state) {
        setWeekState(weekRes.week_state)
      } else {
        setWeekState({
          user_id: staffId,
          week_number: 1,
          daily_patients: {},
          completed_patients: [],
          current_patient_index: 0,
        })
      }
    } catch (e) {
      console.error('加载进度失败:', e)
      // 网络错误时也提供默认数据，避免页面空白
      setProgress({
        user_id: staffId,
        competency_radar: { history_taking: 0, diagnosis: 0, communication: 0, efficiency: 0 },
        current_week: 1,
        current_day: 1,
        weekly_scores: [],
        unlocked_complexity: 1,
        weak_tags: [],
      })
      setWeekState({
        user_id: staffId,
        week_number: 1,
        daily_patients: {},
        completed_patients: [],
        current_patient_index: 0,
      })
    } finally {
      setLoading(false)
    }
  }

  const handleSelectDay = async (day: number) => {
    if (!progress) return
    // 如果选择的是已完成的日期，进入日总结
    const completedDays = getCompletedDays()
    if (completedDays.includes(day)) {
      setDailySummaryOpen(true)
      return
    }
    // 加载当天已生成的病例
    setGeneratedCases([])
    setLoading(true)
    let orderedCases: GeneratedCase[] = []
    try {
      if (staffId && progress) {
        const res = await fetchGeneratedCases(staffId, progress.current_week, day, (!selectedSpecialty || selectedSpecialty === '普通内科') ? undefined : selectedSpecialty)
        if (res.success && res.cases) {
          const filteredCases = res.cases.filter(c =>
            (!selectedSpecialty || selectedSpecialty === '普通内科') || !c.specialty || c.specialty === selectedSpecialty
          )
          // 按 weekState.daily_patients 的叫号顺序排列病例，确保 DailyQueue 顺序一致
          const dayKey = String(day)
          const todayIds = getDayPatientIds(dayKey)
          for (const id of todayIds) {
            const c = filteredCases.find(c => c.id === id)
            if (c) orderedCases.push(c)
          }
          // 将不在 todayIds 中的病例追加到末尾（兜底）
          for (const c of filteredCases) {
            if (!todayIds.includes(c.id)) orderedCases.push(c)
          }
        }
      }
    } catch (e) {
      console.error('加载已生成病例失败:', e)
    }
    // 若后端无病例，尝试从 localStorage 恢复
    if (orderedCases.length === 0) {
      // 如果 clinic_week_state 还未加载或已被重置（daily_patients 为空且 completed_patients 为空），说明是全新状态，不恢复缓存
      const isResetState = !weekState || (
        Object.keys(weekState.daily_patients || {}).length === 0 &&
        (weekState.completed_patients || []).length === 0
      )
      if (!isResetState) {
        const key = `vsp_generated_cases_${staffId}_${progress.current_week}_${day}_${selectedSpecialty}`
        try {
          const saved = localStorage.getItem(key)
          if (saved) {
            const parsed: GeneratedCase[] = JSON.parse(saved)
            // 过滤掉专科不匹配的脏数据
            const clean = parsed.filter(c =>
              (!selectedSpecialty || selectedSpecialty === '普通内科') || !c.specialty || c.specialty === selectedSpecialty
            )
            if (clean.length > 0) orderedCases = clean
          }
        } catch {}
      }
    } else {
      // 后端有数据，清除旧的 localStorage 缓存防止脏数据残留
      for (const sp of ['', '普通内科', '呼吸科', '心内科', '消化科', '肾内科', '血液科', '免疫科', '感染科']) {
        const staleKey = `vsp_generated_cases_${staffId}_${progress.current_week}_${day}_${sp}`
        try { localStorage.removeItem(staleKey) } catch {}
      }
    }
    setGeneratedCases(orderedCases)
    setLoading(false)
    // 进入当天的叫号队列
    setPhase('daily_queue')
  }

  // 兼容新旧格式获取某天某专科的病例 IDs
  const getDayPatientIds = (day: string | number): string[] => {
    if (!weekState) return []
    const dayData = weekState.daily_patients[String(day)]
    if (!dayData) return []
    if (Array.isArray(dayData)) {
      return selectedSpecialty ? [] : dayData
    }
    return selectedSpecialty ? (dayData[selectedSpecialty] || []) : []
  }

  const getCompletedDays = (): number[] => {
    if (!weekState || !progress) return []
    const completed: number[] = []
    for (let d = 1; d <= 5; d++) {
      const dayPatients = getDayPatientIds(d)
      const completedForDay = dayPatients.filter(id => weekState.completed_patients.includes(id))
      if (completedForDay.length >= 4) {
        completed.push(d)
      }
    }
    return completed
  }

  const handleCallNext = async () => {
    if (!staffId || !progress || !weekState) return

    // 先检查本地是否已有当天未完成的病例（直接从 generatedCases 中找，不依赖后端 daily_patients）
    const completedIds = weekState.completed_patients || []
    const pendingCase = generatedCases.find(c =>
      !completedIds.includes(c.id) &&
      ((!selectedSpecialty || selectedSpecialty === '普通内科') || c.specialty === selectedSpecialty)
    )

    if (pendingCase) {
      // 本地已有未完成病例，直接切换问诊页面，无需 loading
      resetOutpatientRecord()
      setCurrentPatient(pendingCase)
      loadOutpatientRecord(pendingCase.id)
      setVisitedPatientIds(prev => prev.includes(pendingCase.id) ? prev : [...prev, pendingCase.id])
      setSelectedCase(toPatientCase(pendingCase))
      setIsReviewMode(false)
      setHasRestarted(false)
      setPhase('encounter')

      // 异步恢复或新建会话（不阻塞 UI）
      try {
        const sessionRes = await getOutpatientSession(staffId, pendingCase.id)
        if (sessionRes.success && sessionRes.messages && sessionRes.messages.length > 0) {
          await resumeSession(sessionRes.messages, pendingCase.id)
        } else {
          await startSession()
        }
      } catch (e) {
        console.error('恢复会话失败:', e)
        await startSession()
      }
      return
    }

    // 本地没有未完成病例，从已审核病例池调取
    setLoading(true)
    try {
      let res = await scheduleNext({ user_id: staffId, specialty: selectedSpecialty || undefined })
      let newCase = res.case
      if (res.success && newCase) {
        setGeneratedCases(prev => {
          const exists = prev.find(c => c.id === newCase.id)
          return exists ? prev : [...prev, newCase]
        })
        resetOutpatientRecord()
        setCurrentPatient(newCase)
        loadOutpatientRecord(newCase.id)
        setVisitedPatientIds(prev => prev.includes(newCase.id) ? prev : [...prev, newCase.id])

        setSelectedCase(toPatientCase(newCase))
        setIsReviewMode(false)
        setHasRestarted(false)
        await startSession()
        setPhase('encounter')
      } else if (res.end_of_day) {
        setDailySummaryOpen(true)
      } else {
        alert(res.message || '叫号失败，请确认已选择专科并重启后端服务器')
      }
    } catch (e) {
      console.error('叫号失败:', e)
      alert('叫号失败: ' + (e instanceof Error ? e.message : '未知错误'))
    } finally {
      setLoading(false)
    }
  }

  const handlePopulateQueue = async () => {
    if (!staffId || !progress || isPopulating) return
    setIsPopulating(true)
    try {
      const res = await populateQueue({
        user_id: staffId,
        specialty: selectedSpecialty || undefined,
        week: progress.current_week,
        day: progress.current_day,
      })
      if (res.success && res.cases) {
        setGeneratedCases(prev => {
          const merged = [...prev]
          for (const c of res.cases!) {
            if (!merged.find(m => m.id === c.id)) merged.push(c)
          }
          return merged
        })
      } else {
        alert(res.message || '获取患者失败')
      }
    } catch (e) {
      console.error('获取患者失败:', e)
      alert('获取患者失败: ' + (e instanceof Error ? e.message : '未知错误'))
    } finally {
      setIsPopulating(false)
    }
  }

  const handleEndSession = async () => {
    // 保存病历（确保所有编辑都被持久化）
    if (currentPatient && staffId) {
      await saveOutpatientRecord({
        user_id: staffId,
        patient_id: currentPatient.id,
        record: outpatientRecord,
      })
    }
    // 先保存当前会话状态（以便下次恢复）
    if (currentPatient && isSessionActive) {
      await saveSessionState(currentPatient.id)
    }
    await endSession()
    // 标记该病人完成
    if (currentPatient && weekState) {
      const updated = { ...weekState }
      updated.completed_patients = [...updated.completed_patients, currentPatient.id]
      setWeekState(updated)
      // 持久化到后端
      try {
        await completePatient({ user_id: staffId, patient_id: currentPatient.id })
      } catch (e) {
        console.error('标记完成失败:', e)
      }
      // 更新后端进度
      if (staffId && structuredEvaluation) {
        try {
          // 从评估中提取分数（六维度映射到四象限胜任力）
          const scores: Record<string, number> = {
            history_taking: 60,
            diagnosis: 60,
            communication: 60,
            efficiency: 60,
          }
          const domainScores: Record<string, number> = {
            history_taking: 60,
            physical_exam: 60,
            auxiliary_exam: 60,
            diagnosis: 60,
            record_writing: 60,
            communication: 60,
          }
          // 如果有结构化评估，尝试提取 domain_scores
          if (structuredEvaluation.domain_scores) {
            const ds = structuredEvaluation.domain_scores
            if (ds['病史采集']) {
              scores.history_taking = (ds['病史采集'].raw / ds['病史采集'].max) * 100
              domainScores.history_taking = scores.history_taking
            }
            const diagScore = ds['诊断与处置'] ? (ds['诊断与处置'].raw / ds['诊断与处置'].max) * 100 : 60
            const bodyScore = ds['体格检查'] ? (ds['体格检查'].raw / ds['体格检查'].max) * 100 : 60
            const auxScore = ds['辅助检查'] ? (ds['辅助检查'].raw / ds['辅助检查'].max) * 100 : 60
            scores.diagnosis = diagScore * 0.6 + bodyScore * 0.2 + auxScore * 0.2
            domainScores.diagnosis = diagScore
            domainScores.physical_exam = bodyScore
            domainScores.auxiliary_exam = auxScore
            if (ds['医患沟通']) {
              scores.communication = (ds['医患沟通'].raw / ds['医患沟通'].max) * 100
              domainScores.communication = scores.communication
            }
            const recordScore = ds['病历书写'] ? (ds['病历书写'].raw / ds['病历书写'].max) * 100 : 60
            scores.efficiency = recordScore * 0.5 + diagScore * 0.5
            domainScores.record_writing = recordScore
          }
          await updateProgress({
            user_id: staffId,
            session_scores: scores,
            domain_scores: domainScores,
            weak_tags: structuredEvaluation.improvements?.slice(0, 3) || [],
          })
          await loadProgress()
        } catch (e) {
          console.error('更新进度失败:', e)
        }
      }
    }
    setIsReviewMode(false)
    // 自动调用 LLM 生成评估反馈并弹窗显示
    await handleGenerateEvaluation()
    setActiveTab('dialog')
    setPhase('daily_queue')
  }

  const handleSelectPatient = async (patient: GeneratedCase, isCompleted: boolean) => {
    setHasRestarted(false)
    // 先保存当前病人的病历（如果有且不同）
    if (currentPatient && staffId && currentPatient.id !== patient.id) {
      try {
        await saveOutpatientRecord({
          user_id: staffId,
          patient_id: currentPatient.id,
          record: outpatientRecord,
        })
      } catch (e) {
        console.error('切换病人时保存病历失败:', e)
      }
    }
    resetOutpatientRecord()
    setCurrentPatient(patient)
    loadOutpatientRecord(patient.id)
    setVisitedPatientIds(prev => prev.includes(patient.id) ? prev : [...prev, patient.id])
    setSelectedCase(toPatientCase(patient))
    setPhase('encounter')

    if (isCompleted) {
      // 已完成的病例：进入复习模式，不自动开始会话
      if (isSessionActive) {
        await endSession()
      }
      clearSessionState()
      if (staffId) {
        await saveOutpatientSession({
          user_id: staffId,
          patient_id: patient.id,
          messages: []
        })
      }
      setIsReviewMode(true)
      // 加载已保存的评估反馈
      if (staffId) {
        try {
          const evalRes = await getOutpatientEvaluation(staffId, patient.id)
          if (evalRes.success && evalRes.evaluation) {
            setStructuredEvaluation(evalRes.evaluation)
          } else {
            setStructuredEvaluation(null)
          }
        } catch (e) {
          console.error('加载历史评估失败:', e)
          setStructuredEvaluation(null)
        }
      }
      // 不自动 startSession，让用户手动点击"开始问诊"
    } else {
      // 未完成的病例：尝试恢复，否则新建
      try {
        const sessionRes = await getOutpatientSession(staffId || '', patient.id)
        if (sessionRes.success && sessionRes.messages && sessionRes.messages.length > 0) {
          await resumeSession(sessionRes.messages, patient.id)
        } else {
          await startSession()
        }
      } catch (e) {
        console.error('恢复会话失败:', e)
        await startSession()
      }
    }
  }

  const handleConsult = () => {
    setConsultOpen(true)
  }

  const handleReferral = () => {
    setReferralOpen(true)
  }

  const handleConfirmConsult = () => {
    setConsultOpen(false)
    // TODO: 实现会诊提示逻辑
    alert('会诊提示：建议关注患者家族史和既往用药史。')
  }

  const handleConfirmReferral = () => {
    setReferralOpen(false)
    // 转诊：直接结束当前病例，不计分
    if (currentPatient && weekState) {
      const updated = { ...weekState }
      updated.completed_patients = [...updated.completed_patients, currentPatient.id]
      setWeekState(updated)
      completePatient({ user_id: staffId, patient_id: currentPatient.id }).catch(e =>
        console.error('标记完成失败:', e)
      )
    }
    clearSessionState()
    setIsReviewMode(false)
    setActiveTab('dialog')
    setPhase('daily_queue')
  }

  const handleGenerateEvaluation = async () => {
    if (!currentPatient) {
      await generateEvaluation()
      return
    }
    let bodyExamSelections: string[] | undefined
    let auxiliaryExamSelections: string[] | undefined
    try {
      const bodyRaw = localStorage.getItem(`vsp_body_exam_visited_${currentPatient.id}`)
      if (bodyRaw) bodyExamSelections = JSON.parse(bodyRaw)
    } catch {}
    try {
      const auxRaw = localStorage.getItem(`vsp_aux_exam_${currentPatient.id}`)
      if (auxRaw) {
        const auxData = JSON.parse(auxRaw)
        auxiliaryExamSelections = auxData.selectedTests || []
      }
    } catch {}
    await generateEvaluation({
      bodyExamSelections,
      auxiliaryExamSelections,
      outpatientRecord: outpatientRecord as unknown as Record<string, string>,
    })
  }

  const handleConfirmRestart = async () => {
    setRestartConfirmOpen(false)
    setHasRestarted(true)
    if (!currentPatient || !staffId) return
    // 保存当前病历后再重新开始
    await saveOutpatientRecord({
      user_id: staffId,
      patient_id: currentPatient.id,
      record: outpatientRecord,
    })
    if (isSessionActive) {
      await endSession()
    }
    clearSessionState()
    // 将该病例从已完成列表中移除，恢复为未完成状态
    if (weekState) {
      const updated = { ...weekState }
      updated.completed_patients = updated.completed_patients.filter(id => id !== currentPatient.id)
      setWeekState(updated)
      try {
        await uncompletePatient({ user_id: staffId, patient_id: currentPatient.id })
      } catch (e) {
        console.error('恢复未完成状态失败:', e)
      }
    }
    await saveOutpatientSession({
      user_id: staffId,
      patient_id: currentPatient.id,
      messages: []
    })
    setIsReviewMode(false)
    await startSession()
  }

  const breadcrumbs = ['门诊']
  if (phase === 'daily_queue') breadcrumbs.push(`第${progress?.current_week || 1}周`)
  if (phase === 'encounter') breadcrumbs.push(`第${progress?.current_week || 1}周`, '问诊')

  return (
    <div className="outpatient-mode toon-outpatient">
      {/* 顶部面包屑 */}
      <div className="toon-breadcrumb">
        {breadcrumbs.map((crumb, i) => (
          <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {i > 0 && <span className="toon-breadcrumb-sep">/</span>}
            <span className={i === breadcrumbs.length - 1 ? 'toon-breadcrumb-current' : ''} style={{ fontWeight: i === breadcrumbs.length - 1 ? 800 : 400 }}>
              {crumb}
            </span>
          </span>
        ))}
      </div>

      {loading && (
        <div className="toon-loading-box">
          <div style={{ textAlign: 'center' }}>
            <div className="toon-spinner" />
            <p style={{ color: 'var(--toon-text-light)', fontSize: 14, fontWeight: 700 }}>加载门诊数据中...</p>
          </div>
        </div>
      )}

      {phase === 'week_overview' && progress && !loading && (
        <div style={{ padding: '0 24px 24px' }}>
          {onBack && (
            <div style={{ marginBottom: 16 }}>
              <button className="toon-btn toon-btn-ghost" onClick={onBack}>
                <ArrowLeft size={16} />
                返回首页
              </button>
            </div>
          )}
          <ClinicWeekCalendar
            weekNumber={progress.current_week}
            currentDay={progress.current_day}
            completedDays={getCompletedDays()}
            selectedSpecialty={selectedSpecialty}
            onSelectSpecialty={(s) => {
              setSelectedSpecialty(s)
              setGeneratedCases([])
              try { localStorage.setItem('vsp_specialty', s) } catch {}
            }}
            onSelectDay={handleSelectDay}
          />
        </div>
      )}

      {phase === 'daily_queue' && progress && weekState && (
        <div style={{ padding: '0 24px 24px' }}>
          <div style={{ marginBottom: 16 }}>
            <button className="toon-btn toon-btn-ghost" onClick={() => setPhase('week_overview')}>
              <ArrowLeft size={16} />
              返回周历
            </button>
          </div>
          <DailyQueue
            weekNumber={progress.current_week}
            day={progress.current_day}
            specialty={selectedSpecialty}
            queue={generatedCases}
            completedPatientIds={weekState.completed_patients}
            activePatientId={currentPatient?.id}
            visitedPatientIds={visitedPatientIds}
            onCallNext={handleCallNext}
            onSelectPatient={handleSelectPatient}
            onPopulateQueue={handlePopulateQueue}
            isPopulating={isPopulating}
          />
        </div>
      )}

      {phase === 'encounter' && (
        <div className="encounter-phase" style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {isReviewMode && (
            <div style={{
              background: '#6b7280',
              color: '#fff',
              padding: '10px 16px',
              borderRadius: 10,
              marginBottom: 12,
              fontSize: 14,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexShrink: 0,
            }}>
              <span style={{ fontSize: 16 }}>🔄</span>
              复习模式：该病例已完成，仅可查看评估反馈
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap', flexShrink: 0 }}>
            <button className="toon-btn toon-btn-ghost" onClick={async () => {
              // 返回队列时保存病历和会话进度，但不结束问诊
              if (currentPatient && staffId) {
                await saveOutpatientRecord({
                  user_id: staffId,
                  patient_id: currentPatient.id,
                  record: outpatientRecord,
                })
                if (isSessionActive) {
                  await saveSessionState(currentPatient.id)
                }
              }
              setIsReviewMode(false)
              setActiveTab('dialog')
              setPhase('daily_queue')
            }}>
              <ArrowLeft size={16} />
              返回列表
            </button>
            {isSessionActive && !hasRestarted && (
              <button
                className="toon-btn toon-btn-warning"
                onClick={() => setRestartConfirmOpen(true)}
              >
                重新开始
              </button>
            )}
            <button
              className={`toon-btn ${isSessionActive ? 'toon-btn-danger' : 'toon-btn-primary'}`}
              onClick={isSessionActive ? () => {
                const missing = Object.entries(outpatientRecord).filter(([_, v]) => !v.trim()).map(([k]) => k)
                if (missing.length > 0) {
                  setRecordIncompleteOpen(true)
                  setActiveTab('record')
                } else {
                  setEndConfirmOpen(true)
                }
              } : () => { startSession() }}
              disabled={isReviewMode}
            >
              {isSessionActive ? <Square size={16} /> : <Play size={16} />}
              {isSessionActive ? '结束问诊' : '开始问诊'}
            </button>
            <button
              className="toon-btn toon-btn-info"
              onClick={toggleListening}
              disabled={!isSessionActive || isPlayingTTS || isReviewMode}
            >
              {isListening ? <MicOff size={16} /> : <Mic size={16} />}
              {isPlayingTTS ? 'AI播报中...' : isListening ? '停止语音输入' : '开始语音输入'}
            </button>
            <button
              className="toon-btn toon-btn-ghost"
              onClick={() => setBodyExamOpen(true)}
              disabled={!currentPatient}
            >
              <Activity size={16} />
              查体
            </button>
            <button
              className="toon-btn toon-btn-ghost"
              onClick={() => setAuxExamOpen(true)}
              disabled={!currentPatient}
            >
              <FlaskConical size={16} />
              辅助检查
            </button>
            <button
              className={`toon-btn toon-btn-accent ${(isSessionActive || isGeneratingEvaluation) ? 'disabled' : ''}`}
              onClick={isReviewMode ? () => setIsEvaluationModalOpen(true) : handleGenerateEvaluation}
              disabled={isSessionActive || isGeneratingEvaluation}
            >
              <FileText size={16} />
              {isGeneratingEvaluation ? '生成中...' : '评估反馈'}
            </button>
            <SafetyNetButtons
              onConsult={handleConsult}
              onReferral={handleReferral}
              disabled={!isSessionActive}
            />
          </div>

          <div className="toon-encounter-grid" style={{ minHeight: 0 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
              <ChatInterface
                onSendMessage={sendMessage}
                disabled={!isSessionActive}
                placeholder={isSessionActive ? "请输入您的问题..." : "请点击'开始问诊'按钮开始"}
              />
              {isPlayingTTS && <span style={{ fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 700, flexShrink: 0 }}>🔊 AI播报中...</span>}
              <div className="toon-scene-container" style={{ flex: 1, minHeight: 0, borderRadius: 'var(--toon-radius)', overflow: 'hidden', border: '3px solid var(--toon-border)', position: 'relative' }}>
                <Canvas shadows camera={{ position: [0, 1.45, -8], fov: 65 }} style={{ background: 'linear-gradient(#e3dac7, #d4c8b0)' }}>
                  <Suspense fallback={null}>
                    <ClinicScene
                      patientName={currentPatient?.patient_name}
                      patientGender={currentPatient?.gender}
                      patientAge={currentPatient?.age}
                      outpatientRecord={outpatientRecord}
                    />
                    <SceneCamera
                      spawn={isTopView ? [0, 5.5, -2.2] : [-0.75, 1.0, -3.15]}
                      lookAt={isTopView ? [0, 0, -2.2] : [-0.75, 0.85, -1.8]}
                      enableLook={!isTopView && !examineOpen && !consultOpen && !referralOpen && !isEvaluationModalOpen && !endConfirmOpen && !restartConfirmOpen}
                    />
                  </Suspense>
                </Canvas>
                <button
                  className="toon-btn toon-btn-ghost"
                  onClick={() => setIsTopView(v => !v)}
                  style={{ position: 'absolute', top: 8, right: 8, padding: '6px 10px', fontSize: 12, zIndex: 2, background: 'rgba(255,255,255,0.85)' }}
                >
                  <Eye size={14} />
                  {isTopView ? '主视角' : '俯视图'}
                </button>
                <div style={{ position: 'absolute', bottom: 8, left: 8, fontSize: 11, color: 'rgba(255,255,255,0.7)', fontWeight: 600, pointerEvents: 'none', background: 'rgba(0,0,0,0.4)', padding: '4px 8px', borderRadius: 6 }}>
                  在画面内拖拽转动视角
                </div>
              </div>
            </div>

            <div className="toon-panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              {/* Tab 切换栏 */}
              <div style={{
                display: 'flex', gap: 4, marginBottom: 8, flexShrink: 0,
                background: 'var(--toon-accent)', borderRadius: 'var(--toon-radius)',
                padding: 4, border: '3px solid var(--toon-border)',
              }}>
                <button
                  onClick={() => handleSwitchTab('dialog')}
                  style={{
                    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    padding: '9px 12px', fontSize: 13, fontWeight: 800,
                    fontFamily: 'var(--toon-font)',
                    border: activeTab === 'dialog' ? '2px solid #1e3a8a' : '2px solid transparent',
                    borderRadius: 'var(--toon-radius-sm)',
                    background: activeTab === 'dialog'
                      ? 'linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)'
                      : 'transparent',
                    color: activeTab === 'dialog' ? '#fff' : 'var(--toon-text-light)',
                    cursor: 'pointer',
                    boxShadow: activeTab === 'dialog' ? '0 3px 8px rgba(30,64,175,0.35)' : 'none',
                    transition: 'all 0.15s ease',
                    letterSpacing: activeTab === 'dialog' ? 0.5 : 0,
                  }}
                >
                  <MessageSquare size={15} />
                  完整对话
                </button>
                <button
                  onClick={() => handleSwitchTab('record')}
                  style={{
                    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    padding: '9px 12px', fontSize: 13, fontWeight: 800,
                    fontFamily: 'var(--toon-font)',
                    border: activeTab === 'record' ? '2px solid #1e3a8a' : '2px solid transparent',
                    borderRadius: 'var(--toon-radius-sm)',
                    background: activeTab === 'record'
                      ? 'linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)'
                      : 'transparent',
                    color: activeTab === 'record' ? '#fff' : 'var(--toon-text-light)',
                    cursor: 'pointer',
                    boxShadow: activeTab === 'record' ? '0 3px 8px rgba(30,64,175,0.35)' : 'none',
                    transition: 'all 0.15s ease',
                    letterSpacing: activeTab === 'record' ? 0.5 : 0,
                  }}
                >
                  <ClipboardList size={15} />
                  门诊病历
                </button>
              </div>

              {activeTab === 'dialog' ? (
                <div ref={dialogContentRef} style={{ flex: 1, overflowY: 'auto', padding: 8, minHeight: 0 }}>
                  {messages.map((msg, index) => (
                    <div
                      key={index}
                      className={`toon-message ${msg.role === 'user' ? 'toon-message-user' : msg.role === 'system' ? 'toon-message-system' : 'toon-message-assistant'}`}
                    >
                      {msg.role !== 'system' && (
                        <span className={`toon-message-role ${msg.role === 'user' ? 'toon-message-role-user' : 'toon-message-role-assistant'}`}>
                          {msg.role === 'user' ? '医生' : '患者'}:
                        </span>
                      )}
                      <span>{msg.content}</span>
                      {'streaming' in msg && msg.streaming && <span className="typing">▊</span>}
                    </div>
                  ))}
                </div>
              ) : (
                <div ref={recordContentRef} style={{ flex: 1, overflowY: 'auto', padding: '4px 8px', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {/* 患者信息 */}
                  {currentPatient && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 16,
                      padding: '10px 16px',
                      background: '#fff',
                      border: '3px solid var(--toon-border)',
                      borderRadius: 'var(--toon-radius)',
                      boxShadow: 'var(--toon-shadow-sm)',
                      flexShrink: 0,
                    }}>
                      <span style={{ fontSize: 18, fontWeight: 800, fontFamily: 'var(--toon-font-display)', color: 'var(--toon-text)' }}>
                        {currentPatient.patient_name}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--toon-text-light)' }}>
                        {currentPatient.gender === 'male' ? '男' : currentPatient.gender === 'female' ? '女' : currentPatient.gender}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--toon-text-light)' }}>
                        {currentPatient.age}岁
                      </span>
                    </div>
                  )}
                  {/* 标准病历字段 */}
                  {([
                    { key: 'chief_complaint', label: '主诉' },
                    { key: 'present_illness', label: '现病史' },
                    { key: 'past_history', label: '既往史和其他病史' },
                    { key: 'physical_exam', label: '查体' },
                    { key: 'auxiliary_exam', label: '辅助检查' },
                    { key: 'diagnosis', label: '诊断' },
                  ] as const).map((field) => (
                    <div key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <label style={{ fontSize: 12, fontWeight: 800, color: 'var(--toon-text)', fontFamily: 'var(--toon-font)' }}>
                        {field.label}
                      </label>
                      {field.key === 'chief_complaint' ? (
                        <input
                          type="text"
                          value={outpatientRecord.chief_complaint}
                          onChange={(e) => setOutpatientRecord(prev => ({ ...prev, chief_complaint: e.target.value }))}
                          disabled={isReviewMode}
                          style={{
                            width: '100%', height: 34, padding: '0 10px', fontSize: 13, fontWeight: 600,
                            fontFamily: 'var(--toon-font)', lineHeight: 1,
                            border: '2px solid var(--toon-border)', borderRadius: 'var(--toon-radius-sm)',
                            background: isReviewMode ? '#f3f4f6' : '#fff',
                            color: 'var(--toon-text)',
                            outline: 'none', boxSizing: 'border-box',
                          }}
                        />
                      ) : (
                        <textarea
                          value={outpatientRecord[field.key as keyof OutpatientRecord]}
                          onChange={(e) => setOutpatientRecord(prev => ({ ...prev, [field.key]: e.target.value }))}
                          disabled={isReviewMode}
                          style={{
                            width: '100%', minHeight: 60, padding: '8px 10px', fontSize: 13, fontWeight: 600,
                            fontFamily: 'var(--toon-font)', lineHeight: 1.5,
                            border: '2px solid var(--toon-border)', borderRadius: 'var(--toon-radius-sm)',
                            background: isReviewMode ? '#f3f4f6' : '#fff',
                            color: 'var(--toon-text)', resize: 'vertical',
                            outline: 'none', boxSizing: 'border-box',
                          }}
                        />
                      )}
                    </div>
                  ))}
                  {([
                    { key: 'orders_medication', label: '处理-药品' },
                    { key: 'orders_exam', label: '处理-检查' },
                    { key: 'orders_advice', label: '处理-建议' },
                  ] as const).map((field) => (
                    <div key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <label style={{ fontSize: 12, fontWeight: 800, color: 'var(--toon-text)', fontFamily: 'var(--toon-font)' }}>
                        {field.label}
                      </label>
                      <textarea
                        value={outpatientRecord[field.key]}
                        onChange={(e) => setOutpatientRecord(prev => ({ ...prev, [field.key]: e.target.value }))}
                        disabled={isReviewMode}
                        style={{
                          width: '100%', minHeight: 60, padding: '8px 10px', fontSize: 13, fontWeight: 600,
                          fontFamily: 'var(--toon-font)', lineHeight: 1.5,
                          border: '2px solid var(--toon-border)', borderRadius: 'var(--toon-radius-sm)',
                          background: isReviewMode ? '#f3f4f6' : '#fff',
                          color: 'var(--toon-text)', resize: 'vertical',
                          outline: 'none', boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {examineOpen && (
        <ExamineOverlay
          selectedCase={selectedCase}
          messages={messages}
          onClose={() => setExamineOpen(false)}
          onEndAndEvaluate={() => {
            handleEndSession()
            setExamineOpen(false)
          }}
        />
      )}

      {bodyExamOpen && currentPatient && (
        <BodyExamOverlay
          regionalExam={currentPatient.regional_exam ?? null}
          patientName={currentPatient.patient_name}
          caseId={currentPatient.id}
          onClose={() => setBodyExamOpen(false)}
        />
      )}

      {auxExamOpen && currentPatient && (
        <AuxiliaryExamOverlay
          structuredAuxiliaryExam={currentPatient.structured_auxiliary_exam ?? null}
          patientName={currentPatient.patient_name}
          caseId={currentPatient.id}
          onClose={() => setAuxExamOpen(false)}
        />
      )}

      <EvaluationModal
        isOpen={isEvaluationModalOpen}
        onClose={() => setIsEvaluationModalOpen(false)}
        evaluation={evaluation}
        structured={structuredEvaluation}
        isLoading={isGeneratingEvaluation}
        variant="cartoon"
      />

      <ConsultModal
        isOpen={consultOpen}
        onClose={() => setConsultOpen(false)}
        onConfirm={handleConfirmConsult}
      />

      <ReferralModal
        isOpen={referralOpen}
        onClose={() => setReferralOpen(false)}
        onConfirm={handleConfirmReferral}
      />

      {/* 重新开始确认弹窗 */}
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

      {/* 门诊病历未完成提示弹窗 */}
      {recordIncompleteOpen && (
        <div className="toon-modal-overlay" onClick={() => setRecordIncompleteOpen(false)}>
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
                门诊病历未填写完整
              </h3>
            </div>
            <p style={{ fontSize: 14, color: 'var(--toon-text-light)', lineHeight: 1.6, marginBottom: 20, fontWeight: 700 }}>
              请先完成门诊病历的全部内容，再结束问诊。
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="toon-btn toon-btn-primary" onClick={() => setRecordIncompleteOpen(false)}>
                去填写病历
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 结束问诊确认弹窗 */}
      {endConfirmOpen && (
        <div className="toon-modal-overlay" onClick={() => setEndConfirmOpen(false)}>
          <div className="toon-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{
                width: 48, height: 48, borderRadius: 14,
                background: 'var(--toon-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: '3px solid var(--toon-border)', boxShadow: 'var(--toon-shadow-sm)', flexShrink: 0,
              }}>
                <span style={{ fontSize: 24 }}>🛑</span>
              </div>
              <h3 style={{ margin: 0, fontSize: 20, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
                结束问诊
              </h3>
            </div>
            <p style={{ fontSize: 14, color: 'var(--toon-text-light)', lineHeight: 1.6, marginBottom: 20, fontWeight: 700 }}>
              将结束此次问诊，并给出评分。是否确认？
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="toon-btn toon-btn-ghost" onClick={() => setEndConfirmOpen(false)}>
                取消
              </button>
              <button className="toon-btn toon-btn-danger" onClick={() => { setEndConfirmOpen(false); handleEndSession(); }}>
                确认
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 日总结弹窗 */}
      {dailySummaryOpen && progress && (
        <div className="toon-modal-overlay" onClick={() => setDailySummaryOpen(false)}>
          <div className="toon-modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: 22, margin: '0 0 16px', fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
              第 {progress.current_week} 周 · 周{progress.current_day === 6 ? '总结' : `${['', '一', '二', '三', '四', '五'][progress.current_day]}总结`}
            </h2>
            <div style={{ marginBottom: 20 }}>
              <h3 style={{ fontSize: 14, color: 'var(--toon-text-light)', marginBottom: 12, fontWeight: 700 }}>当前胜任力</h3>
              <CompetencyRadar radar={progress.competency_radar} />
            </div>
            {progress.weak_tags.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <h3 style={{ fontSize: 14, color: 'var(--toon-text-light)', marginBottom: 8, fontWeight: 700 }}>薄弱环节</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {progress.weak_tags.map((tag, i) => (
                    <span key={i} className="toon-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="toon-btn toon-btn-ghost" onClick={() => setDailySummaryOpen(false)}>
                关闭
              </button>
              <button
                className="toon-btn toon-btn-primary"
                onClick={() => {
                  setDailySummaryOpen(false)
                  setPhase('week_overview')
                  setGeneratedCases([])
                }}
              >
                返回周历
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
