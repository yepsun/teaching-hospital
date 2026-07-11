import { useState, useEffect, useRef, useCallback } from 'react'
import type { PatientCase, ChatMessage, StructuredEvaluation, WsMessage, SpeechRecognition as SRType, SpeechRecognitionEvent as SREvent, SpeechRecognitionErrorEvent as SRErrorEvent } from '../types'
import { useAudioPlayer } from './useAudioPlayer'

const API_BASE_URL = 'http://localhost:8001'

interface LocalMessage extends ChatMessage {
  streaming?: boolean;
}

interface UseVSPSessionOptions {
  userName: string;
  staffId: string;
  selectedCase: PatientCase | null;
  mode?: 'outpatient' | 'emergency';
  getElapsedMinutes?: () => number;
}

export function useVSPSession({ userName, staffId, selectedCase, mode = 'outpatient', getElapsedMinutes }: UseVSPSessionOptions) {
  const [isSessionActive, setIsSessionActive] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [messages, setMessages] = useState<LocalMessage[]>([])
  const [evaluation, setEvaluation] = useState('')
  const [structuredEvaluation, setStructuredEvaluation] = useState<StructuredEvaluation | null>(null)
  const [isGeneratingEvaluation, setIsGeneratingEvaluation] = useState(false)
  const [isEvaluationModalOpen, setIsEvaluationModalOpen] = useState(false)
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true)
  const [isRecording, setIsRecording] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState('disconnected')
  const [isPlayingTTS, setIsPlayingTTS] = useState(false)
  const [isListening, setIsListening] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const mediaRecorderRef = useRef<SRType | null>(null)
  const isVoiceEnabledRef = useRef(isVoiceEnabled)
  const isPlayingTTSRef = useRef(isPlayingTTS)
  const isRecordingRef = useRef(isRecording)
  const isListeningRef = useRef(isListening)
  const shouldRestartListeningRef = useRef(false)
  const sessionIdRef = useRef<string | null>(null)

  const { addAudioToQueue, clearQueue, resumeAudioContext, setOnPlaybackComplete } = useAudioPlayer()

  useEffect(() => { isVoiceEnabledRef.current = isVoiceEnabled }, [isVoiceEnabled])
  useEffect(() => { isPlayingTTSRef.current = isPlayingTTS }, [isPlayingTTS])
  useEffect(() => { isRecordingRef.current = isRecording }, [isRecording])
  useEffect(() => { sessionIdRef.current = sessionId }, [sessionId])
  useEffect(() => { isListeningRef.current = isListening }, [isListening])

  useEffect(() => {
    setOnPlaybackComplete(() => {
      setIsPlayingTTS(false)
      isPlayingTTSRef.current = false
      if (shouldRestartListeningRef.current && isListeningRef.current) {
        shouldRestartListeningRef.current = false
        setTimeout(() => {
          if (isListeningRef.current && !isRecordingRef.current && !isPlayingTTSRef.current) {
            startRecording()
          }
        }, 50)
      }
    })
  }, [setOnPlaybackComplete])

  const handleWebSocketMessage = useCallback((data: WsMessage) => {
    if (!sessionIdRef.current) return

    switch (data.type) {
      case 'user_message':
        break
      case 'sentence':
        setMessages(prev => {
          const lastMsg = prev[prev.length - 1]
          if (lastMsg && lastMsg.role === 'assistant' && lastMsg.streaming) {
            const updated = [...prev]
            updated[updated.length - 1] = { ...lastMsg, content: lastMsg.content + (data.content || '') }
            return updated
          }
          return [...prev, { role: 'assistant', content: data.content || '', streaming: true }]
        })
        break
      case 'complete':
        setMessages(prev => {
          const updated = [...prev]
          const lastIdx = updated.length - 1
          if (lastIdx >= 0 && updated[lastIdx].streaming) {
            updated[lastIdx] = { ...updated[lastIdx], streaming: false }
          }
          return updated
        })
        break
      case 'error':
        setMessages(prev => [...prev, { role: 'system', content: `错误: ${data.content}` }])
        break
      case 'tts_prepare':
        if (isListeningRef.current) shouldRestartListeningRef.current = true
        if (isRecordingRef.current) stopRecording()
        break
      case 'tts_start':
        setIsPlayingTTS(true)
        clearQueue()
        break
      case 'tts_chunk':
        if (isVoiceEnabledRef.current && data.audio) {
          addAudioToQueue(data.audio, data.sample_rate)
        }
        break
      case 'tts_end':
        break
      case 'tts_error':
        setIsPlayingTTS(false)
        if (shouldRestartListeningRef.current && isListeningRef.current) {
          shouldRestartListeningRef.current = false
          setTimeout(() => {
            if (isListeningRef.current && !isRecordingRef.current) startRecording()
          }, 30)
        }
        break
    }
  }, [addAudioToQueue, clearQueue])

  const connectWebSocket = useCallback((sid: string) => {
    const ws = new WebSocket(`${API_BASE_URL.replace('http', 'ws')}/ws/chat/${sid}`)
    wsRef.current = ws
    ws.onopen = () => setConnectionStatus('connected')
    ws.onmessage = (event: MessageEvent) => {
      const data = JSON.parse(event.data) as WsMessage
      handleWebSocketMessage(data)
    }
    ws.onclose = () => setConnectionStatus('disconnected')
    ws.onerror = () => setConnectionStatus('error')
  }, [handleWebSocketMessage])

  const clearSessionState = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    setIsListening(false)
    setIsRecording(false)
    setIsPlayingTTS(false)
    stopRecording()
    clearQueue()
    setSessionId(null)
    sessionIdRef.current = null
    setIsSessionActive(false)
    setMessages([])
    setEvaluation('')
    setIsEvaluationModalOpen(false)
    setIsGeneratingEvaluation(false)
    setConnectionStatus('disconnected')
    shouldRestartListeningRef.current = false
  }, [clearQueue])

  const startSession = useCallback(async (preserveMessages?: LocalMessage[]) => {
    if (!userName || !selectedCase) return
    await resumeAudioContext()
    clearSessionState()
    try {
      const response = await fetch(`${API_BASE_URL}/api/start-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: userName, case_id: selectedCase.id, mode })
      })
      const data = await response.json()
      if (data.success) {
        setSessionId(data.session_id)
        setIsSessionActive(true)
        if (preserveMessages && preserveMessages.length > 0) {
          setMessages([...preserveMessages, { role: 'system', content: '问诊已恢复，请继续。' }])
        } else {
          setMessages([{ role: 'system', content: '问诊已开始，请输入您的问题或点击语音输入。' }])
        }
        connectWebSocket(data.session_id)
      } else {
        alert(data.message)
      }
    } catch (error) {
      console.error('开始会话失败:', error)
      alert('开始问诊失败')
    }
  }, [userName, selectedCase, mode, resumeAudioContext, clearSessionState, connectWebSocket])

  const resumeSession = useCallback(async (previousMessages: Array<{ role: string; content: string }>, patientId: string) => {
    if (!userName || !staffId) return
    await resumeAudioContext()
    clearSessionState()
    try {
      const response = await fetch(`${API_BASE_URL}/api/resume-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: staffId, user_name: userName, patient_id: patientId })
      })
      const data = await response.json()
      if (data.success) {
        setSessionId(data.session_id)
        setIsSessionActive(true)
        // 恢复之前的消息 + 添加恢复提示
        const restored = previousMessages.length > 0
          ? [...previousMessages, { role: 'system', content: '已恢复上次问诊进度，请继续。' }]
          : [{ role: 'system', content: '问诊已开始，请输入您的问题或点击语音输入。' }]
        setMessages(restored as LocalMessage[])
        connectWebSocket(data.session_id)
      } else {
        // 恢复失败， fallback 到普通 startSession
        await startSession()
      }
    } catch (error) {
      console.error('恢复会话失败:', error)
      await startSession()
    }
  }, [userName, staffId, resumeAudioContext, clearSessionState, connectWebSocket, startSession])

  const saveSessionState = useCallback(async (patientId: string) => {
    if (!staffId || !sessionIdRef.current) return
    const msgs = messages.filter(m => m.role === 'user' || m.role === 'assistant').map(m => ({ role: m.role, content: m.content }))
    try {
      await fetch(`${API_BASE_URL}/api/save-outpatient-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: staffId, patient_id: patientId, session_id: sessionIdRef.current, messages: msgs })
      })
    } catch (error) {
      console.error('保存会话状态失败:', error)
    }
  }, [staffId, messages])

  const sendMessage = useCallback((message: string, skipLocalDisplay = false) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return
    const elapsed = getElapsedMinutes ? getElapsedMinutes() : undefined
    if (!skipLocalDisplay) {
      setMessages(prev => [...prev, { role: 'user', content: message, elapsed_minutes: elapsed }])
    }
    const enableTTS = isVoiceEnabled && isListeningRef.current
    wsRef.current.send(JSON.stringify({ message, enable_voice: enableTTS }))
  }, [isVoiceEnabled, getElapsedMinutes])

  const endSession = useCallback(async () => {
    const sid = sessionIdRef.current
    if (!sid) return
    setIsListening(false)
    clearQueue()
    setIsPlayingTTS(false)
    stopRecording()
    try {
      const response = await fetch(`${API_BASE_URL}/api/end-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sid })
      })
      const data = await response.json()
      if (data.success) {
        setIsSessionActive(false)
        setMessages(prev => [...prev, { role: 'system', content: '会话已结束，欢迎下次使用。' }])
        if (wsRef.current) wsRef.current.close()
        await saveHistory('')
      }
    } catch (error) {
      console.error('结束会话失败:', error)
    }
  }, [clearQueue])

  const generateEvaluation = useCallback(async (opts?: {
    bodyExamSelections?: string[];
    auxiliaryExamSelections?: string[];
    outpatientRecord?: Record<string, string>;
    conversationLog?: LocalMessage[];
    timelineEvents?: Array<{ trigger: string; description: string; required_action?: { time_window_minutes: number; keywords: string[]; score: number; description: string } }>;
    criticalActionStates?: Record<string, { triggered_at: number; completed: boolean; completed_at?: number; missed: boolean }>;
  }) => {
    const sid = sessionIdRef.current
    if (!sid || !selectedCase) return
    setIsGeneratingEvaluation(true)
    setEvaluation('')
    setStructuredEvaluation(null)
    setIsEvaluationModalOpen(true)
    try {
      const payload: Record<string, any> = {
        session_id: sid,
        scoring_prompt: selectedCase.scoring
      }
      if (opts?.bodyExamSelections?.length) {
        payload.body_exam_selections = opts.bodyExamSelections
      }
      if (opts?.auxiliaryExamSelections?.length) {
        payload.auxiliary_exam_selections = opts.auxiliaryExamSelections
      }
      if (opts?.outpatientRecord && Object.values(opts.outpatientRecord).some(v => v)) {
        payload.outpatient_record = opts.outpatientRecord
      }
      if (opts?.conversationLog && opts.conversationLog.length > 0) {
        payload.conversation_log = opts.conversationLog.map(m => ({
          role: m.role,
          content: m.content,
          elapsed_minutes: m.elapsed_minutes
        }))
      }
      if (opts?.timelineEvents && opts.timelineEvents.length > 0) {
        payload.timeline_events = opts.timelineEvents.map(e => ({
          trigger: e.trigger,
          description: e.description,
          required_action: e.required_action
        }))
      }
      if (opts?.criticalActionStates && Object.keys(opts.criticalActionStates).length > 0) {
        payload.critical_action_states = opts.criticalActionStates
      }
      const res = await fetch(`${API_BASE_URL}/api/evaluation-structured`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      const data = await res.json()
      if (data.success && data.evaluation) {
        setStructuredEvaluation(data.evaluation)
        await saveHistory(data.evaluation.narrative || JSON.stringify(data.evaluation))
        // 持久化结构化评估到后端
        if (staffId && selectedCase) {
          try {
            const isEmergency = mode === 'emergency'
            const url = `${API_BASE_URL}/api/save-${isEmergency ? 'emergency' : 'outpatient'}-evaluation`
            const payload = isEmergency
              ? { user_id: staffId, case_id: String(selectedCase.id), evaluation: data.evaluation }
              : { user_id: staffId, patient_id: String(selectedCase.id), evaluation: data.evaluation }
            await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            })
          } catch (e) {
            console.error('保存结构化评估失败:', e)
          }
        }
      } else if (data.raw_text) {
        setEvaluation(data.raw_text)
        await saveHistory(data.raw_text)
      } else {
        setEvaluation(`生成失败: ${data.message || '未知错误'}`)
      }
    } catch (error: any) {
      setEvaluation(`生成评估失败: ${error.message}`)
    } finally {
      setIsGeneratingEvaluation(false)
    }
  }, [selectedCase])

  const saveHistory = useCallback(async (resultText: string) => {
    if (!userName || !selectedCase) return
    const dialogText = messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => `${m.role === 'user' ? '医生' : '患者'}: ${m.content}`)
      .join('\n')
    try {
      await fetch(`${API_BASE_URL}/api/save-history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: userName,
          staff_id: staffId,
          case_idx: selectedCase.name,
          dialog: dialogText,
          result: resultText
        })
      })
    } catch (error) {
      console.error('保存历史记录失败:', error)
    }
  }, [userName, staffId, selectedCase, messages])

  const transcriptBufferRef = useRef('')
  const lastTranscriptTimeRef = useRef(0)
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isProcessingTranscriptRef = useRef(false)
  const interimResultRef = useRef('')

  const startRecording = useCallback(() => {
    if (isPlayingTTSRef.current) return
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      alert('您的浏览器不支持语音识别，请使用Chrome浏览器')
      return
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRecognition()
    recognition.lang = 'zh-CN'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      setIsRecording(true)
      transcriptBufferRef.current = ''
      interimResultRef.current = ''
      lastTranscriptTimeRef.current = Date.now()
      isProcessingTranscriptRef.current = false
    }

    recognition.onresult = (event: SREvent) => {
      if (isPlayingTTSRef.current) {
        recognition.stop()
        return
      }
      let interimTranscript = ''
      let finalTranscript = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) finalTranscript += transcript
        else interimTranscript += transcript
      }
      if (finalTranscript) {
        transcriptBufferRef.current += finalTranscript
        lastTranscriptTimeRef.current = Date.now()
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
        silenceTimerRef.current = setTimeout(() => {
          if (transcriptBufferRef.current.trim() && !isProcessingTranscriptRef.current) {
            isProcessingTranscriptRef.current = true
            const contentToSend = transcriptBufferRef.current.trim()
            const elapsed = getElapsedMinutes ? getElapsedMinutes() : undefined
            setMessages(prev => [...prev, { role: 'user', content: contentToSend, elapsed_minutes: elapsed }])
            sendMessage(contentToSend, true)
            transcriptBufferRef.current = ''
            interimResultRef.current = ''
            recognition.stop()
          }
        }, 1000)
      }
      if (interimTranscript) {
        lastTranscriptTimeRef.current = Date.now()
        interimResultRef.current = interimTranscript
      }
    }

    recognition.onerror = (event: SRErrorEvent) => {
      setIsRecording(false)
      if (transcriptBufferRef.current.trim() && !isProcessingTranscriptRef.current) {
        const contentToSend = transcriptBufferRef.current.trim()
        const elapsed = getElapsedMinutes ? getElapsedMinutes() : undefined
        setMessages(prev => [...prev, { role: 'user', content: contentToSend, elapsed_minutes: elapsed }])
        sendMessage(contentToSend, true)
        transcriptBufferRef.current = ''
      }
      if (isListeningRef.current && event.error !== 'aborted') {
        setTimeout(() => {
          if (isListeningRef.current && !isRecordingRef.current && !isPlayingTTSRef.current) {
            startRecording()
          }
        }, 500)
      }
    }

    recognition.onend = () => {
      setIsRecording(false)
      if (transcriptBufferRef.current.trim() && !isProcessingTranscriptRef.current && !isPlayingTTSRef.current) {
        const contentToSend = transcriptBufferRef.current.trim()
        const elapsed = getElapsedMinutes ? getElapsedMinutes() : undefined
        setMessages(prev => [...prev, { role: 'user', content: contentToSend, elapsed_minutes: elapsed }])
        sendMessage(contentToSend, true)
        transcriptBufferRef.current = ''
        interimResultRef.current = ''
      }
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current)
        silenceTimerRef.current = null
      }
      if (isListeningRef.current && !isPlayingTTSRef.current) {
        isProcessingTranscriptRef.current = false
        setTimeout(() => {
          if (isListeningRef.current && !isRecordingRef.current && !isPlayingTTSRef.current) {
            startRecording()
          }
        }, 30)
      }
    }

    recognition.start()
    mediaRecorderRef.current = recognition
  }, [sendMessage])

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
    }
  }, [])

  const toggleListening = useCallback(() => {
    setIsListening(prev => {
      const next = !prev
      if (!next) {
        shouldRestartListeningRef.current = false
        stopRecording()
      } else if (!isRecording && !isPlayingTTS) {
        startRecording()
      }
      return next
    })
  }, [isRecording, isPlayingTTS, startRecording, stopRecording])

  return {
    sessionId,
    isSessionActive,
    messages,
    setMessages,
    isVoiceEnabled,
    setIsVoiceEnabled,
    isRecording,
    isPlayingTTS,
    isListening,
    connectionStatus,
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
    startRecording,
    stopRecording,
  }
}
