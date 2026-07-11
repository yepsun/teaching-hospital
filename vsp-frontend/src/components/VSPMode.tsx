import { useState, useEffect, useRef } from 'react'
import type { User, PatientCase, ChatMessage } from '../types'
import CaseSelector from './CaseSelector'
import ChatInterface from './ChatInterface'
import EvaluationModal from './EvaluationModal'
import { useAudioPlayer } from '../hooks/useAudioPlayer'
import { Mic, MicOff, Play, Square, FileText, MessageSquare, User as UserIcon } from 'lucide-react'

const API_BASE_URL = 'http://localhost:8001'

interface VSPModeProps {
  user: User | null;
}

interface LocalMessage extends ChatMessage {
  streaming?: boolean;
}

function VSPMode({ user }: VSPModeProps) {
  const name = user?.name || ''
  const staffId = user?.staff_id || ''
  const [cases, setCases] = useState<PatientCase[]>([])
  const [selectedCase, setSelectedCase] = useState<PatientCase | null>(null)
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
      console.log('TTS播放完成回调触发')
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

  useEffect(() => {
    fetchCases()
    const preconnectTimer = setTimeout(() => { preconnectWebSocket() }, 2000)
    return () => { clearTimeout(preconnectTimer); clearPreconnect() }
  }, [])

  useEffect(() => {
    if (dialogContentRef.current) {
      dialogContentRef.current.scrollTop = dialogContentRef.current.scrollHeight
    }
  }, [messages])

  const fetchCases = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/cases`)
      const data = await response.json()
      setCases(data.cases)
      if (data.cases.length > 0) setSelectedCase(data.cases[0])
    } catch (error) {
      console.error('获取病例失败:', error)
    }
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
        if (preconnectWsRef.current && !isSessionActive) {
          preconnectWsRef.current.close()
          preconnectWsRef.current = null
        }
      }, 5 * 60 * 1000)
    } catch (error) {
      console.error('建立 WebSocket 预连接失败:', error)
    }
  }

  const clearPreconnect = () => {
    if (preconnectTimeoutRef.current) { clearTimeout(preconnectTimeoutRef.current); preconnectTimeoutRef.current = null }
    if (preconnectWsRef.current) { preconnectWsRef.current.close(); preconnectWsRef.current = null }
  }

  const clearSessionState = () => {
    if (wsRef.current) { wsRef.current.close(); wsRef.current = null }
    setIsListening(false); setIsRecording(false); setIsPlayingTTS(false)
    stopRecording(); clearQueue()
    setSessionId(null); sessionIdRef.current = null
    setIsSessionActive(false); setMessages([]); setEvaluation('')
    setIsEvaluationModalOpen(false); setIsGeneratingEvaluation(false)
    setConnectionStatus('disconnected')
    shouldRestartListeningRef.current = false
  }

  const startSession = async () => {
    if (!name || !selectedCase) return
    await resumeAudioContext(); clearSessionState(); clearPreconnect()
    try {
      const response = await fetch(`${API_BASE_URL}/api/start-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, case_id: selectedCase.id })
      })
      const data = await response.json()
      if (data.success) {
        setSessionId(data.session_id); setIsSessionActive(true)
        setMessages([{ role: 'system', content: '问诊已开始，请输入您的问题或点击语音输入。' }])
        connectWebSocket(data.session_id)
      } else { alert(data.message) }
    } catch (error) { console.error('开始会话失败:', error); alert('开始问诊失败') }
  }

  const connectWebSocket = (sid: string) => {
    const ws = new WebSocket(`${API_BASE_URL.replace('http', 'ws')}/ws/chat/${sid}`)
    wsRef.current = ws
    ws.onopen = () => { setConnectionStatus('connected') }
    ws.onmessage = (event: MessageEvent) => { handleWebSocketMessage(JSON.parse(event.data)) }
    ws.onclose = () => { setConnectionStatus('disconnected') }
    ws.onerror = () => { setConnectionStatus('error') }
  }

  const handleWebSocketMessage = (data: any) => {
    if (!sessionIdRef.current) return
    switch (data.type) {
      case 'user_message': break
      case 'sentence':
        setMessages(prev => {
          const lastMsg = prev[prev.length - 1]
          if (lastMsg && lastMsg.role === 'assistant' && lastMsg.streaming) {
            const updated = [...prev]
            updated[updated.length - 1] = { ...lastMsg, content: lastMsg.content + data.content }
            return updated
          }
          return [...prev, { role: 'assistant', content: data.content, streaming: true }]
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
      case 'tts_start': setIsPlayingTTS(true); clearQueue(); break
      case 'tts_chunk':
        if (isVoiceEnabledRef.current && data.audio) addAudioToQueue(data.audio, data.sample_rate)
        break
      case 'tts_end': break
      case 'tts_error':
        setIsPlayingTTS(false)
        if (shouldRestartListeningRef.current && isListeningRef.current) {
          shouldRestartListeningRef.current = false
          setTimeout(() => { if (isListeningRef.current && !isRecordingRef.current) startRecording() }, 30)
        }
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
    setIsListening(false); clearQueue(); setIsPlayingTTS(false); stopRecording()
    try {
      const response = await fetch(`${API_BASE_URL}/api/end-session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId })
      })
      const data = await response.json()
      if (data.success) {
        setIsSessionActive(false)
        setMessages(prev => [...prev, { role: 'system', content: '会话已结束，欢迎下次使用。' }])
        if (wsRef.current) wsRef.current.close()
        await saveHistory('')
      }
    } catch (error) { console.error('结束会话失败:', error) }
  }

  const generateEvaluation = async () => {
    if (!sessionId || !selectedCase) return
    setIsGeneratingEvaluation(true); setEvaluation(''); setStructuredEvaluation(null)
    setIsEvaluationModalOpen(true)
    try {
      const res = await fetch(`${API_BASE_URL}/api/evaluation-structured`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, scoring_prompt: selectedCase.scoring })
      })
      const data = await res.json()
      if (data.success && data.evaluation) {
        setStructuredEvaluation(data.evaluation)
        await saveHistory(data.evaluation.narrative || JSON.stringify(data.evaluation))
      } else if (data.raw_text) {
        setEvaluation(data.raw_text)
        await saveHistory(data.raw_text)
      } else {
        setEvaluation(`生成失败: ${data.message || '未知错误'}`)
      }
    } catch (error: any) {
      setEvaluation(`生成评估失败: ${error.message}`)
    } finally { setIsGeneratingEvaluation(false) }
  }

  const saveHistory = async (resultText: string) => {
    if (!name || !selectedCase) return
    const dialogText = messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => `${m.role === 'user' ? '医生' : '患者'}: ${m.content}`)
      .join('\n')
    try {
      import('../data/historyStore').then(({ saveVSPHistory }) => {
        saveVSPHistory({ name, staff_id: staffId, case_idx: selectedCase.name, department: selectedCase.department, dialog: dialogText, result: resultText })
      })
    } catch (error) { console.error('保存历史记录失败:', error) }
  }

  const transcriptBufferRef = useRef('')
  const lastTranscriptTimeRef = useRef(0)
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isProcessingTranscriptRef = useRef(false)
  const interimResultRef = useRef('')

  const startRecording = () => {
    if (isPlayingTTSRef.current) return
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      alert('您的浏览器不支持语音识别，请使用Chrome浏览器'); return
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRecognition()
    recognition.lang = 'zh-CN'; recognition.continuous = true; recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      setIsRecording(true); transcriptBufferRef.current = ''; interimResultRef.current = ''
      lastTranscriptTimeRef.current = Date.now(); isProcessingTranscriptRef.current = false
    }

    recognition.onresult = (event) => {
      if (isPlayingTTSRef.current) { recognition.stop(); return }
      let interimTranscript = '', finalTranscript = ''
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
            setMessages(prev => [...prev, { role: 'user', content: contentToSend }])
            sendMessage(contentToSend, true)
            transcriptBufferRef.current = ''; interimResultRef.current = ''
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

  const stopRecording = () => {
    if (mediaRecorderRef.current) { mediaRecorderRef.current.stop(); setIsRecording(false) }
  }

  const toggleListening = () => {
    if (isListening) {
      setIsListening(false); shouldRestartListeningRef.current = false; stopRecording()
    } else {
      setIsListening(true)
      if (!isRecording && !isPlayingTTS) startRecording()
    }
  }

  return (
    <div style={{ fontFamily: 'var(--toon-font)' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, padding: '24px', maxWidth: 1300, margin: '0 auto', alignItems: 'start' }}>
        {/* Left panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* User info */}
          <div className="toon-user-info" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <UserIcon size={24} />
            <span className="toon-user-name">{user?.name || '未登录'}</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--toon-text-light)' }}>({user?.personnel || ''})</span>
          </div>

          <CaseSelector
            cases={cases}
            selectedCase={selectedCase}
            setSelectedCase={(newCase: PatientCase | null) => {
              if (!isSessionActive && newCase?.id !== selectedCase?.id) clearSessionState()
              setSelectedCase(newCase)
            }}
            disabled={isSessionActive}
          />

          {/* Patient avatar */}
          <div style={{ display: 'flex', justifyContent: 'center', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div className="toon-avatar" style={{ width: 100, height: 100 }}>
              {selectedCase?.avatar ? (
                <img src={`data:image/jpeg;base64,${selectedCase.avatar}`} alt="患者头像" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <UserIcon size={60} color="#999" />
              )}
            </div>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--toon-text-light)', textTransform: 'uppercase', letterSpacing: 1 }}>患者</span>
          </div>

          {/* Control buttons */}
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              className={`toon-btn ${isSessionActive ? 'toon-btn-end' : 'toon-btn-primary'}`}
              onClick={isSessionActive ? endSession : startSession}
              disabled={!name && !isSessionActive}
              style={{ flex: 1, justifyContent: 'center', gap: 8 }}
            >
              {isSessionActive ? <Square size={20} /> : <Play size={20} />}
              {isSessionActive ? '停止问诊' : '开始问诊'}
            </button>
            <button
              className="toon-btn toon-btn-ghost"
              onClick={toggleListening}
              disabled={!isSessionActive || isPlayingTTS}
              style={{ flex: 1, justifyContent: 'center', gap: 8, opacity: !isSessionActive || isPlayingTTS ? 0.5 : 1 }}
            >
              {isListening ? <MicOff size={20} /> : <Mic size={20} />}
              {isPlayingTTS ? 'AI播报中...' : isListening ? '停止语音输入' : '开始语音输入'}
            </button>
          </div>
          {isPlayingTTS && <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--toon-text-light)' }}>🔊 AI播报中...</span>}

          <ChatInterface
            onSendMessage={sendMessage}
            disabled={!isSessionActive}
            placeholder={isSessionActive ? "请输入您的问题..." : "请点击'开始问诊'按钮开始"}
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
              <MessageSquare size={20} />
              完整对话
            </label>
            <div ref={dialogContentRef} style={{ padding: 12, overflowY: 'auto', minHeight: 300, maxHeight: 'calc(100vh - 400px)' }}>
              {messages.map((msg, index) => (
                <div key={index} style={{
                  marginBottom: 8, padding: '8px 14px',
                  borderRadius: 'var(--toon-radius)',
                  border: '2px solid var(--toon-border)',
                  background: msg.role === 'user' ? '#e3f2fd' : msg.role === 'system' ? '#fff3cd' : '#f1f3f4',
                  fontSize: 13, lineHeight: 1.5, fontWeight: 600,
                  fontFamily: 'var(--toon-font)',
                  boxShadow: 'var(--toon-shadow-sm)',
                }}>
                  {msg.role !== 'system' && (
                    <span style={{ fontWeight: 800, color: msg.role === 'user' ? '#1976d2' : '#388e3c', marginRight: 6 }}>
                      {msg.role === 'user' ? '医生' : '患者'}:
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
            {isGeneratingEvaluation ? '生成中...' : '评估反馈'}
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
    </div>
  )
}

export default VSPMode
