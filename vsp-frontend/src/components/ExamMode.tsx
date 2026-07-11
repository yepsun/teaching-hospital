import { useState, useEffect, useRef } from 'react'
import type { User, ExamCase } from '../types'
import ExamSelector from './ExamSelector'
import ChatInterface from './ChatInterface'
import EvaluationModal from './EvaluationModal'
import { useAudioPlayer } from '../hooks/useAudioPlayer'
import { Mic, MicOff, Play, Square, FileText, MessageSquare, SkipForward, Mic2, X, User as UserIcon } from 'lucide-react'

const API_BASE_URL = 'http://localhost:8001'

interface ExamModeProps {
  user: User | null;
}

interface LocalMessage {
  role: string;
  content: string;
  streaming?: boolean;
}

interface ExamResult {
  examIndex: number;
  examName: string;
  dialog: string;
  evaluation: string;
}

function ExamMode({ user }: ExamModeProps) {
  const studentName = user?.name || ''
  const [exams, setExams] = useState<ExamCase[]>([])
  const [selectedExams, setSelectedExams] = useState<number[]>([])
  const [currentExamIndex, setCurrentExamIndex] = useState(0)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [isSessionActive, setIsSessionActive] = useState(false)
  const [messages, setMessages] = useState<LocalMessage[]>([])
  const [evaluation, setEvaluation] = useState('')
  const [structuredEvaluation, setStructuredEvaluation] = useState<import('../types').StructuredEvaluation | null>(null)
  const [isGeneratingEvaluation, setIsGeneratingEvaluation] = useState(false)
  const [isEvaluationModalOpen, setIsEvaluationModalOpen] = useState(false)
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true)
  const [isRecording, setIsRecording] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState('disconnected')
  const [isPlayingTTS, setIsPlayingTTS] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [allExamsResults, setAllExamsResults] = useState<ExamResult[]>([])
  const [showVoiceConfirm, setShowVoiceConfirm] = useState(false)
  const [pendingStartSession, setPendingStartSession] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const mediaRecorderRef = useRef<import('../types').SpeechRecognition | null>(null)
  const isVoiceEnabledRef = useRef(isVoiceEnabled)
  const isPlayingTTSRef = useRef(isPlayingTTS)
  const isRecordingRef = useRef(isRecording)
  const isListeningRef = useRef(isListening)
  const shouldRestartListeningRef = useRef(false)
  const dialogContentRef = useRef<HTMLDivElement | null>(null)
  const sessionIdRef = useRef<string | null>(null)

  const preconnectWsRef = useRef<WebSocket | null>(null)
  const preconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { isVoiceEnabledRef.current = isVoiceEnabled }, [isVoiceEnabled])
  useEffect(() => { isPlayingTTSRef.current = isPlayingTTS }, [isPlayingTTS])
  useEffect(() => { isRecordingRef.current = isRecording }, [isRecording])
  useEffect(() => { sessionIdRef.current = sessionId }, [sessionId])
  useEffect(() => { isListeningRef.current = isListening }, [isListening])

  const { addAudioToQueue, clearQueue, resumeAudioContext, setOnPlaybackComplete } = useAudioPlayer()

  useEffect(() => {
    setOnPlaybackComplete(() => {
      setIsPlayingTTS(false); isPlayingTTSRef.current = false
      if (shouldRestartListeningRef.current && isListeningRef.current) {
        shouldRestartListeningRef.current = false
        setTimeout(() => {
          if (isListeningRef.current && !isRecordingRef.current && !isPlayingTTSRef.current) startRecording()
        }, 50)
      }
    })
  }, [setOnPlaybackComplete])

  useEffect(() => {
    fetchExams()
    const preconnectTimer = setTimeout(() => { preconnectWebSocket() }, 2000)
    return () => { clearTimeout(preconnectTimer); clearPreconnect() }
  }, [])

  useEffect(() => {
    if (dialogContentRef.current) dialogContentRef.current.scrollTop = dialogContentRef.current.scrollHeight
  }, [messages])

  const fetchExams = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/exams`)
      const data = await response.json(); setExams(data.exams)
    } catch (error) { console.error('获取考试题目失败:', error) }
  }

  const preconnectWebSocket = () => {
    if (preconnectWsRef.current || isSessionActive) return
    try {
      const ws = new WebSocket(`${API_BASE_URL.replace('http', 'ws')}/ws/chat/preconnect`)
      preconnectWsRef.current = ws
      ws.onopen = () => console.log('WebSocket 预连接已建立')
      ws.onclose = () => { preconnectWsRef.current = null }
      ws.onerror = () => { preconnectWsRef.current = null }
      if (preconnectTimeoutRef.current) clearTimeout(preconnectTimeoutRef.current)
      preconnectTimeoutRef.current = setTimeout(() => {
        if (preconnectWsRef.current && !isSessionActive) { preconnectWsRef.current.close(); preconnectWsRef.current = null }
      }, 5 * 60 * 1000)
    } catch (error) { console.error('建立 WebSocket 预连接失败:', error) }
  }

  const clearPreconnect = () => {
    if (preconnectTimeoutRef.current) { clearTimeout(preconnectTimeoutRef.current); preconnectTimeoutRef.current = null }
    if (preconnectWsRef.current) { preconnectWsRef.current.close(); preconnectWsRef.current = null }
  }

  const clearSessionState = () => {
    if (wsRef.current) { wsRef.current.close(); wsRef.current = null }
    setIsListening(false); isListeningRef.current = false
    setIsRecording(false); isRecordingRef.current = false
    setIsPlayingTTS(false); isPlayingTTSRef.current = false
    stopRecording(); clearQueue()
    setSessionId(null); sessionIdRef.current = null
    setIsSessionActive(false); setMessages([]); setEvaluation('')
    setIsEvaluationModalOpen(false); setIsGeneratingEvaluation(false)
    setConnectionStatus('disconnected'); setCurrentExamIndex(0); setAllExamsResults([])
    shouldRestartListeningRef.current = false
  }

  const startSession = async () => {
    if (!studentName || selectedExams.length === 0) return
    setPendingStartSession(true); setShowVoiceConfirm(true)
  }

  const handleVoiceConfirm = async (useVoice: boolean) => {
    setShowVoiceConfirm(false); setPendingStartSession(false)
    setIsVoiceEnabled(useVoice)
    await resumeAudioContext(); clearSessionState(); clearPreconnect()
    const firstExamId = selectedExams[0]
    try {
      const response = await fetch(`${API_BASE_URL}/api/start-exam-session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: user?.name || studentName, staff_id: user?.staff_id || '', exam_id: firstExamId })
      })
      const data = await response.json()
      if (data.success) {
        setSessionId(data.session_id); setIsSessionActive(true)
        setMessages([{ role: 'system', content: `考试开始，第 1/${selectedExams.length} 题` }])
        if (useVoice) { setIsListening(true); isListeningRef.current = true }
        connectWebSocket(data.session_id, true)
      } else { alert(data.message) }
    } catch (error) { console.error('开始答题会话失败:', error); alert('开始答题失败') }
  }

  const connectWebSocket = (sid: string, autoSendStart = false) => {
    const ws = new WebSocket(`${API_BASE_URL.replace('http', 'ws')}/ws/exam/${sid}`)
    wsRef.current = ws
    ws.onopen = () => {
      setConnectionStatus('connected')
      if (autoSendStart) {
        setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN) {
            const enableTTS = isVoiceEnabledRef.current && isListeningRef.current
            ws.send(JSON.stringify({ message: '开始', enable_voice: enableTTS }))
          }
        }, 30)
      }
    }
    ws.onmessage = (event: MessageEvent) => { handleWebSocketMessage(JSON.parse(event.data)) }
    ws.onclose = () => { setConnectionStatus('disconnected') }
    ws.onerror = () => { setConnectionStatus('error') }
  }

  const handleWebSocketMessage = (data: any) => {
    if (!sessionIdRef.current) return
    switch (data.type) {
      case 'user_message':
        if (data.content === '开始') break
        break
      case 'sentence':
        setMessages(prev => {
          const lastMsg = prev[prev.length - 1]
          if (lastMsg && lastMsg.role === 'assistant' && lastMsg.streaming) {
            const updated = [...prev]; updated[updated.length - 1] = { ...lastMsg, content: lastMsg.content + data.content }
            return updated
          }
          return [...prev, { role: 'assistant', content: data.content, streaming: true }]
        })
        break
      case 'complete':
        setMessages(prev => { const updated = [...prev]; const lastIdx = updated.length - 1; if (lastIdx >= 0 && updated[lastIdx].streaming) updated[lastIdx] = { ...updated[lastIdx], streaming: false }; return updated })
        break
      case 'error': setMessages(prev => [...prev, { role: 'system', content: `错误: ${data.content}` }]); break
      case 'tts_prepare':
        if (isListeningRef.current) shouldRestartListeningRef.current = true
        if (isRecordingRef.current) stopRecording()
        break
      case 'tts_start': setIsPlayingTTS(true); isPlayingTTSRef.current = true; clearQueue(); break
      case 'tts_chunk': if (isVoiceEnabledRef.current && data.audio) addAudioToQueue(data.audio, data.sample_rate); break
      case 'tts_end': break
      case 'tts_error':
        setIsPlayingTTS(false); isPlayingTTSRef.current = false
        if (isListeningRef.current) { setTimeout(() => { if (isListeningRef.current && !isRecordingRef.current) startRecording() }, 30) }
        break
    }
  }

  const sendMessage = (message: string, skipLocalDisplay = false) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return
    if (!skipLocalDisplay) setMessages(prev => [...prev, { role: 'user', content: message }])
    const enableTTS = isVoiceEnabled && isListeningRef.current
    wsRef.current.send(JSON.stringify({ message, enable_voice: enableTTS }))
  }

  const endSession = async () => {
    if (!sessionId) return
    setIsListening(false); isListeningRef.current = false; clearQueue()
    setIsPlayingTTS(false); isPlayingTTSRef.current = false; stopRecording()
    try {
      const response = await fetch(`${API_BASE_URL}/api/end-exam-session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId })
      })
      const data = await response.json()
      if (data.success) {
        setIsSessionActive(false)
        setMessages(prev => [...prev, { role: 'system', content: '考试会话已结束' }])
        if (wsRef.current) wsRef.current.close()
        await saveHistory('')
      }
    } catch (error) { console.error('结束考试会话失败:', error) }
  }

  const nextExam = async () => {
    if (currentExamIndex + 1 >= selectedExams.length) { alert('所有题目已完成'); return }
    const dialogText = messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => `${m.role === 'user' ? '学生' : '考官'}: ${m.content}`).join('\n')
    const currentExam = exams.find(e => e.id === selectedExams[currentExamIndex])
    setAllExamsResults(prev => [...prev, { examIndex: currentExamIndex, examName: currentExam?.name || `题目${currentExamIndex + 1}`, dialog: dialogText, evaluation: '' }])
    setIsListening(false); isListeningRef.current = false; clearQueue()
    setIsPlayingTTS(false); isPlayingTTSRef.current = false; stopRecording()
    if (wsRef.current) wsRef.current.close()
    const nextIndex = currentExamIndex + 1; const nextExamId = selectedExams[nextIndex]
    try {
      const response = await fetch(`${API_BASE_URL}/api/start-exam-session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: user?.name || studentName, staff_id: user?.staff_id || '', exam_id: nextExamId })
      })
      const data = await response.json()
      if (data.success) {
        setSessionId(data.session_id); setCurrentExamIndex(nextIndex)
        setMessages([{ role: 'system', content: `第 ${nextIndex + 1}/${selectedExams.length} 题` }])
        connectWebSocket(data.session_id, true)
      }
    } catch (error) { console.error('开始下一题失败:', error) }
  }

  const generateEvaluation = async () => {
    if (!sessionId) return
    const currentExam = exams.find(e => e.id === selectedExams[currentExamIndex])
    if (!currentExam) return
    setIsGeneratingEvaluation(true); setEvaluation(''); setStructuredEvaluation(null); setIsEvaluationModalOpen(true)
    try {
      const res = await fetch(`${API_BASE_URL}/api/evaluation-structured`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, scoring_prompt: currentExam.scoring })
      })
      const data = await res.json()
      if (data.success && data.evaluation) {
        setStructuredEvaluation(data.evaluation)
        await saveHistory(data.evaluation.narrative || JSON.stringify(data.evaluation))
      } else if (data.raw_text) { setEvaluation(data.raw_text); await saveHistory(data.raw_text) }
      else { setEvaluation(`生成失败: ${data.message || '未知错误'}`) }
    } catch (error: any) { setEvaluation(`生成评估失败: ${error.message}`) }
    finally { setIsGeneratingEvaluation(false) }
  }

  const saveHistory = async (resultText: string) => {
    if (!studentName || selectedExams.length === 0) return
    const currentExam = exams.find(e => e.id === selectedExams[currentExamIndex])
    if (!currentExam) return
    const dialogText = messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => `${m.role === 'user' ? '学生' : '考官'}: ${m.content}`).join('\n')
    try {
      import('../data/historyStore').then(({ saveExamHistory }) => {
        saveExamHistory({ name: user?.name || studentName, staff_id: user?.staff_id || '', exam_idx: currentExam.name, dialog: dialogText, result: resultText })
      })
    } catch (error) { console.error('保存考试历史记录失败:', error) }
  }

  const transcriptBufferRef = useRef('')
  const lastTranscriptTimeRef = useRef(0)
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isProcessingTranscriptRef = useRef(false)
  const interimResultRef = useRef('')

  const startRecording = () => {
    if (isPlayingTTSRef.current) return
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) { alert('您的浏览器不支持语音识别，请使用Chrome浏览器'); return }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRecognition()
    recognition.lang = 'zh-CN'; recognition.continuous = true; recognition.interimResults = true; recognition.maxAlternatives = 1
    recognition.onstart = () => { setIsRecording(true); transcriptBufferRef.current = ''; interimResultRef.current = ''; lastTranscriptTimeRef.current = Date.now(); isProcessingTranscriptRef.current = false }
    recognition.onresult = (event) => {
      if (isPlayingTTSRef.current) { recognition.stop(); return }
      let interimTranscript = '', finalTranscript = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) finalTranscript += transcript; else interimTranscript += transcript
      }
      if (finalTranscript) {
        transcriptBufferRef.current += finalTranscript; lastTranscriptTimeRef.current = Date.now()
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
        silenceTimerRef.current = setTimeout(() => {
          if (transcriptBufferRef.current.trim() && !isProcessingTranscriptRef.current) {
            isProcessingTranscriptRef.current = true
            const contentToSend = transcriptBufferRef.current.trim()
            setMessages(prev => [...prev, { role: 'user', content: contentToSend }])
            sendMessage(contentToSend, true); transcriptBufferRef.current = ''; interimResultRef.current = ''
            recognition.stop()
          }
        }, 1000)
      }
      if (interimTranscript) { lastTranscriptTimeRef.current = Date.now(); interimResultRef.current = interimTranscript }
    }
    recognition.onerror = (event) => {
      setIsRecording(false)
      if (transcriptBufferRef.current.trim() && !isProcessingTranscriptRef.current) {
        const contentToSend = transcriptBufferRef.current.trim()
        setMessages(prev => [...prev, { role: 'user', content: contentToSend }])
        sendMessage(contentToSend, true); transcriptBufferRef.current = ''
      }
      if (isListeningRef.current && event.error !== 'aborted') {
        setTimeout(() => { if (isListeningRef.current && !isRecordingRef.current && !isPlayingTTSRef.current) startRecording() }, 500)
      }
    }
    recognition.onend = () => {
      setIsRecording(false)
      if (transcriptBufferRef.current.trim() && !isProcessingTranscriptRef.current && !isPlayingTTSRef.current) {
        const contentToSend = transcriptBufferRef.current.trim()
        setMessages(prev => [...prev, { role: 'user', content: contentToSend }])
        sendMessage(contentToSend, true); transcriptBufferRef.current = ''; interimResultRef.current = ''
      }
      if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null }
      if (isListeningRef.current && !isPlayingTTSRef.current) {
        isProcessingTranscriptRef.current = false
        setTimeout(() => { if (isListeningRef.current && !isRecordingRef.current && !isPlayingTTSRef.current) startRecording() }, 30)
      }
    }
    recognition.start(); mediaRecorderRef.current = recognition
  }

  const stopRecording = () => { if (mediaRecorderRef.current) { mediaRecorderRef.current.stop(); setIsRecording(false) } }

  const toggleListening = () => {
    if (isListening) { setIsListening(false); isListeningRef.current = false; shouldRestartListeningRef.current = false; stopRecording() }
    else { setIsListening(true); isListeningRef.current = true; if (!isRecording && !isPlayingTTS) startRecording() }
  }

  return (
    <div style={{ fontFamily: 'var(--toon-font)' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, padding: '24px', maxWidth: 1300, margin: '0 auto', alignItems: 'start' }}>
        {/* Left panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="toon-user-info" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <UserIcon size={24} />
            <span className="toon-user-name">{user?.name || '未登录'}</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--toon-text-light)' }}>({user?.personnel || ''})</span>
          </div>

          <ExamSelector exams={exams} selectedExams={selectedExams} setSelectedExams={setSelectedExams} disabled={isSessionActive} />

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              className={`toon-btn ${isSessionActive ? 'toon-btn-end' : 'toon-btn-primary'}`}
              onClick={isSessionActive ? endSession : startSession}
              disabled={!studentName && !isSessionActive}
              style={{ flex: 1, justifyContent: 'center', gap: 8 }}
            >
              {isSessionActive ? <Square size={20} /> : <Play size={20} />}
              {isSessionActive ? '结束考试' : '开始答题'}
            </button>
            <button
              className="toon-btn toon-btn-ghost"
              onClick={toggleListening}
              disabled={!isSessionActive || isPlayingTTS}
              style={{ flex: 1, justifyContent: 'center', gap: 8, opacity: !isSessionActive || isPlayingTTS ? 0.5 : 1 }}
            >
              {isListening ? <MicOff size={20} /> : <Mic size={20} />}
              {isPlayingTTS ? '考官播报中...' : isListening ? '停止语音输入' : '开始语音输入'}
            </button>
          </div>

          {isSessionActive && (
            <div style={{
              textAlign: 'center', padding: '8px 14px', background: 'var(--toon-accent)',
              border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
              fontWeight: 800, fontSize: 14, boxShadow: 'var(--toon-shadow-sm)',
            }}>
              当前: 第 {currentExamIndex + 1}/{selectedExams.length} 题
            </div>
          )}

          {isPlayingTTS && <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--toon-text-light)' }}>🔊 考官播报中...</span>}

          {isSessionActive && currentExamIndex < selectedExams.length - 1 && (
            <button className="toon-btn toon-btn-accent" onClick={nextExam} style={{ justifyContent: 'center', gap: 8 }}>
              <SkipForward size={20} /> 下一题
            </button>
          )}

          <ChatInterface
            onSendMessage={sendMessage}
            disabled={!isSessionActive}
            placeholder={isSessionActive ? "请输入您的回答..." : "请点击'开始答题'按钮开始"}
          />
        </div>

        {/* Right panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{
            border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
            overflow: 'hidden', display: 'flex', flexDirection: 'column',
            boxShadow: 'var(--toon-shadow-sm)', background: '#fff',
          }}>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 800,
              padding: '12px 16px', borderBottom: '3px solid var(--toon-border)',
              background: 'var(--toon-accent)', color: 'var(--toon-text)',
            }}>
              <MessageSquare size={20} /> 完整对话
            </label>
            <div ref={dialogContentRef} style={{ padding: 12, overflowY: 'auto', minHeight: 300, maxHeight: 'calc(100vh - 400px)' }}>
              {messages.map((msg, index) => (
                <div key={index} style={{
                  marginBottom: 8, padding: '8px 14px',
                  borderRadius: 'var(--toon-radius)', border: '2px solid var(--toon-border)',
                  background: msg.role === 'user' ? '#e3f2fd' : msg.role === 'system' ? '#fff3cd' : '#f1f3f4',
                  fontSize: 13, lineHeight: 1.5, fontWeight: 600,
                  fontFamily: 'var(--toon-font)', boxShadow: 'var(--toon-shadow-sm)',
                }}>
                  {msg.role !== 'system' && (
                    <span style={{ fontWeight: 800, color: msg.role === 'user' ? '#1976d2' : '#388e3c', marginRight: 6 }}>
                      {msg.role === 'user' ? '学生' : '考官'}:
                    </span>
                  )}
                  <span>{msg.content}</span>
                  {msg.streaming && <span className="typing">▊</span>}
                </div>
              ))}
            </div>
          </div>

          <button
            className="toon-btn toon-btn-accent"
            onClick={generateEvaluation}
            disabled={isSessionActive || !sessionId || isGeneratingEvaluation}
            style={{ justifyContent: 'center', gap: 8 }}
          >
            <FileText size={20} />
            {isGeneratingEvaluation ? '生成中...' : '考官评估'}
          </button>
        </div>
      </div>

      <EvaluationModal
        isOpen={isEvaluationModalOpen}
        onClose={() => setIsEvaluationModalOpen(false)}
        evaluation={evaluation}
        structured={structuredEvaluation}
        isLoading={isGeneratingEvaluation}
        variant="cartoon"
      />

      {/* Voice confirm dialog */}
      {showVoiceConfirm && (
        <div className="toon-overlay" onClick={() => handleVoiceConfirm(false)}>
          <div className="toon-dialog" onClick={(e) => e.stopPropagation()}>
            <div style={{ textAlign: 'center' }}>
              <Mic2 size={32} color="var(--toon-primary)" />
              <h3 style={{ margin: '12px 0 8px', fontFamily: 'var(--toon-font-display)', fontSize: 20 }}>语音对话确认</h3>
              <p style={{ fontSize: 14, color: 'var(--toon-text-light)', fontWeight: 600, marginBottom: 20 }}>
                是否开启语音对话模式？
              </p>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                <button className="toon-btn toon-btn-primary" onClick={() => handleVoiceConfirm(true)} style={{ gap: 8 }}>
                  <Mic2 size={18} /> 开启语音
                </button>
                <button className="toon-btn toon-btn-ghost" onClick={() => handleVoiceConfirm(false)} style={{ gap: 8 }}>
                  <X size={18} /> 暂不开启
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default ExamMode
