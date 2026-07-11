import { useState, useEffect, useRef, useCallback } from 'react'
import { BookOpen, MapPin, RotateCcw, Play, CheckCircle, Scroll, Compass, Award, AlertTriangle, ChevronLeft, ChevronRight, Maximize2, Minimize2, Sword, Shield, User, Pause, Activity, FlaskConical, ArrowLeft } from 'lucide-react'
import {
  fetchAdventures as apiFetchAdventures,
  startAdventure as apiStartAdventure,
  adventureAction as apiAdventureAction,
  saveAdventureSession as apiSaveAdventureSession,
  getAdventureSession as apiGetAdventureSession,
  checkAdventureCompleted as apiCheckAdventureCompleted,
  resetAdventure as apiResetAdventure,
  getAdventureEvaluation as apiGetAdventureEvaluation,
} from '../api/adventureApi'
import EvaluationModal from './EvaluationModal'

function AdventureMode({ user, onBack }) {
  const name = user?.name || ''
  const staffId = user?.staff_id || ''
  const [adventures, setAdventures] = useState([])
  const [selectedAdventure, setSelectedAdventure] = useState(null)

  const [currentNode, setCurrentNode] = useState(null)
  const [nodeData, setNodeData] = useState(null)
  const [openingText, setOpeningText] = useState('')
  const [totalScore, setTotalScore] = useState(0)
  const [maxScore, setMaxScore] = useState(0)
  const [choicesHistory, setChoicesHistory] = useState([])
  const [visitedNodes, setVisitedNodes] = useState([])
  const [stateVariables, setStateVariables] = useState(null)
  const [isCompleted, setIsCompleted] = useState(false)
  const [endingKind, setEndingKind] = useState(null)

  const [isGameActive, setIsGameActive] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [gameLog, setGameLog] = useState([])
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showOpening, setShowOpening] = useState(false)
  const [showOpeningText, setShowOpeningText] = useState(false)
  const [showGameLog, setShowGameLog] = useState(false)

  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [maxReachedIndex, setMaxReachedIndex] = useState(0)
  const [answeredQuestions, setAnsweredQuestions] = useState([])

  const [questionStartTime, setQuestionStartTime] = useState(null)

  const [showContinueDialog, setShowContinueDialog] = useState(false)
  const [pendingGameData, setPendingGameData] = useState(null)

  const [showEndGameConfirm, setShowEndGameConfirm] = useState(false)

  const [showChoiceFeedback, setShowChoiceFeedback] = useState(false)
  const [choiceFeedbackData, setChoiceFeedbackData] = useState(null)
  const [pendingNodeData, setPendingNodeData] = useState(null)

  const [recentSave, setRecentSave] = useState(null)
  const [showSaveDetail, setShowSaveDetail] = useState(false)

  const [gameMode, setGameMode] = useState('immersive')
  const [completedAdventures, setCompletedAdventures] = useState({})

  const [showEvaluation, setShowEvaluation] = useState(false)
  const [evaluationData, setEvaluationData] = useState(null)
  const [isEvaluating, setIsEvaluating] = useState(false)

  const logEndRef = useRef(null)
  const fullscreenRef = useRef(null)

  const checkAdventureCompleted = useCallback(async (adventureId) => {
    if (!name) return
    try {
      const data = await apiCheckAdventureCompleted({ name, adventure_id: adventureId })
      setCompletedAdventures(prev => ({ ...prev, [adventureId]: data.completed }))
    } catch (error) { console.error('检查完成状态失败:', error) }
  }, [name])

  const fetchAdventures = useCallback(async () => {
    try {
      const data = await apiFetchAdventures()
      setAdventures(data.adventures)
      if (data.adventures.length > 0) setSelectedAdventure(data.adventures[0])
    } catch (error) { console.error('获取冒险游戏失败:', error) }
  }, [])

  const fetchRecentSave = useCallback(async (userName) => {
    if (!userName || userName.trim().length === 0) { setRecentSave(null); return }
    try {
      const { getRecentAdventureSave } = await import('../data/historyStore')
      const record = getRecentAdventureSave(userName.trim())
      setRecentSave(record)
    } catch { setRecentSave(null) }
  }, [])

  useEffect(() => { fetchAdventures() }, [fetchAdventures])

  useEffect(() => {
    if (logEndRef.current) logEndRef.current.scrollIntoView({ behavior: 'smooth' })
  }, [gameLog])

  useEffect(() => {
    if (name) fetchRecentSave(name)
    else { setRecentSave(null); setShowSaveDetail(false) }
  }, [name, fetchRecentSave])

  useEffect(() => {
    if (name && selectedAdventure) checkAdventureCompleted(selectedAdventure.id)
  }, [name, selectedAdventure, checkAdventureCompleted])

  useEffect(() => {
    const handleFullscreenChange = () => { setIsFullscreen(!!document.fullscreenElement) }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await fullscreenRef.current?.requestFullscreen()
      else await document.exitFullscreen()
    } catch (error) { console.error('全屏切换失败:', error) }
  }

  const saveToBackend = async (overrides = {}) => {
    if (!name || !selectedAdventure || !isGameActive) return
    try {
      await apiSaveAdventureSession({
        name,
        staff_id: staffId,
        adventure_id: selectedAdventure.id,
        current_node: overrides.current_node ?? currentNode,
        total_score: overrides.total_score ?? totalScore,
        max_score: overrides.max_score ?? maxScore,
        choices_history: JSON.stringify(overrides.choices_history ?? choicesHistory),
        visited_nodes: JSON.stringify(overrides.visited_nodes ?? visitedNodes),
        state_variables: JSON.stringify(overrides.state_variables ?? stateVariables ?? {}),
        game_mode: overrides.game_mode ?? gameMode,
        completed: overrides.completed ?? isCompleted
      })
    } catch (error) { console.error('后端存档失败:', error) }
  }

  const doEndGame = async () => {
    if (name && selectedAdventure && isGameActive && !isCompleted) {
      try {
        await saveToBackend({ completed: false })
        const { saveAdventureHistory } = await import('../data/historyStore')
        saveAdventureHistory({
          name, staff_id: staffId, adventure_id: selectedAdventure.id,
          current_node: currentNode, status: 'abandoned', total_score: totalScore,
          choices_history: JSON.stringify(choicesHistory),
          visited_nodes: JSON.stringify(visitedNodes), game_mode: gameMode
        })
      } catch (error) { console.error('保存游戏失败:', error) }
    }
    setCurrentNode(null); setNodeData(null); setOpeningText('')
    setTotalScore(0); setChoicesHistory([]); setVisitedNodes([])
    setIsCompleted(false); setEndingKind(null); setIsGameActive(false)
    setGameLog([]); setShowOpening(false)
    setShowOpeningText(false); setShowGameLog(false)
    setCurrentQuestionIndex(0); setGameMode('immersive')
    setMaxScore(0); setStateVariables(null)
    setEvaluationData(null); setShowEvaluation(false)
    if (name) await fetchRecentSave(name)
    setMaxReachedIndex(0); setAnsweredQuestions([])
    setQuestionStartTime(null)
    if (document.fullscreenElement) document.exitFullscreen()
  }

  const clearGameState = async () => {
    if (isGameActive && !isCompleted) { setShowEndGameConfirm(true); return }
    await doEndGame()
  }

  const confirmEndGame = async () => { setShowEndGameConfirm(false); await doEndGame() }
  const cancelEndGame = () => { setShowEndGameConfirm(false) }

  const handleCloseChoiceFeedback = () => {
    setShowChoiceFeedback(false)
    if (pendingNodeData) {
      setNodeData(pendingNodeData)
      if (pendingNodeData.type === 'question') {
        const newIndex = pendingNodeData.index
        setCurrentQuestionIndex(newIndex)
        setMaxReachedIndex(prev => Math.max(prev, newIndex))
        setQuestionStartTime(Date.now())
        setGameLog(prev => [...prev, { type: 'question', nodeName: currentNode, scene: pendingNodeData.scene, title: pendingNodeData.title, index: pendingNodeData.index, isNew: !visitedNodes.includes(currentNode) }])
      } else if (pendingNodeData.type === 'ending') {
        setGameLog(prev => [...prev, { type: 'ending', title: pendingNodeData.title, text: pendingNodeData.text, endingKind: pendingNodeData.ending_kind }])
      }
    }
    setChoiceFeedbackData(null); setPendingNodeData(null)
  }

  const startGame = async () => {
    if (!name || !selectedAdventure) return
    setIsLoading(true)
    try {
      const data = await apiStartAdventure({
        name,
        adventure_id: selectedAdventure.id,
        game_mode: gameMode
      })
      if (data.success) {
        let actualGameMode = data.game_mode || gameMode
        if (actualGameMode === 'scoring' && !data.has_completed_before) {
          actualGameMode = 'immersive'
          setGameMode('immersive')
        }

        // 检查后端是否存在未完成的进行中存档
        const backendSession = await apiGetAdventureSession(name, selectedAdventure.id)
        if (backendSession.exists && !backendSession.session?.completed && backendSession.session?.current_node !== data.current_node) {
          const s = backendSession.session
          const continueData = {
            success: true,
            current_node: s.current_node,
            node_data: selectedAdventure.script?.nodes?.[s.current_node],
            opening_text: selectedAdventure.script?.opening?.text || '',
            total_score: s.total_score,
            max_score: s.max_score,
            state_variables: s.state_variables,
            choices_history: s.choices_history,
            visited_nodes: s.visited_nodes,
            completed: false,
            game_mode: s.game_mode || actualGameMode,
            has_completed_before: data.has_completed_before,
            message: '继续游戏'
          }
          setPendingGameData(continueData)
          setShowContinueDialog(true)
          setIsLoading(false)
          return
        }

        await initializeGame({ ...data, game_mode: actualGameMode, has_completed_before: data.has_completed_before })
      } else { alert(data.message) }
    } catch (error) { console.error('开始游戏失败:', error); alert('开始游戏失败') }
    finally { setIsLoading(false) }
  }

  const initializeGame = async (data) => {
    setCurrentNode(data.current_node); setNodeData(data.node_data)
    setOpeningText(data.opening_text); setTotalScore(data.total_score)
    setMaxScore(data.max_score || 0)
    setStateVariables(data.state_variables || { day: 1, hour: 0, vitals: {}, labs: {}, flags: {} })
    setChoicesHistory(data.choices_history || []); setVisitedNodes(data.visited_nodes || [])
    setIsGameActive(true); setIsCompleted(data.completed)
    if (data.game_mode) setGameMode(data.game_mode)
    const initialLog = []
    if (data.opening_text) initialLog.push({ type: 'opening', content: data.opening_text })
    if (data.node_data && data.node_data.type === 'question') {
      initialLog.push({ type: 'question', nodeName: data.current_node, scene: data.node_data.scene, title: data.node_data.title, index: data.node_data.index })
    }
    setGameLog(initialLog)
    await fullscreenRef.current?.requestFullscreen()
    setShowOpening(true)
    if (data.node_data && data.node_data.index) { setCurrentQuestionIndex(data.node_data.index); setMaxReachedIndex(data.node_data.index) }
    else { setCurrentQuestionIndex(0); setMaxReachedIndex(0) }
    setQuestionStartTime(Date.now())
  }

  const handleContinueGame = async () => { setShowContinueDialog(false); if (pendingGameData) { await initializeGame(pendingGameData); setPendingGameData(null) } }

  const handleRestartGame = async () => {
    setShowContinueDialog(false); setIsLoading(true)
    try {
      const data = await apiResetAdventure({ name, adventure_id: selectedAdventure.id, game_mode: gameMode })
      if (data.success) {
        const { abandonAdventureHistory } = await import('../data/historyStore')
        abandonAdventureHistory(name, selectedAdventure.id)
        await initializeGame(data)
      } else { alert(data.message) }
    } catch (error) { console.error('重置游戏失败:', error); alert('重置游戏失败') }
    finally { setIsLoading(false); setPendingGameData(null) }
  }

  const handleCancelDialog = () => { setShowContinueDialog(false); setPendingGameData(null) }

  const handleChoice = async (choiceCode) => {
    if (!isGameActive || isCompleted || isLoading) return
    if (answeredQuestions.includes(currentQuestionIndex)) return
    setIsLoading(true)
    const endTime = Date.now()
    const timeSpent = questionStartTime ? Math.round((endTime - questionStartTime) / 1000) : 0
    const choiceDetail = { questionIndex: currentQuestionIndex, questionTitle: nodeData?.title || '', choiceCode, choiceText: nodeData?.choices?.find(c => c.code === choiceCode)?.text || '', timeSpent, timestamp: new Date().toISOString() }
    try {
      const data = await apiAdventureAction({
        name,
        staff_id: staffId,
        adventure_id: selectedAdventure.id,
        choice_code: choiceCode,
        current_node: currentNode,
        total_score: totalScore,
        choices_history: JSON.stringify([...choicesHistory, choiceDetail]),
        visited_nodes: JSON.stringify(visitedNodes),
        game_mode: gameMode
      })
      if (data.success) {
        if (data.choice_result) {
          setGameLog(prev => [...prev, { type: 'choice', choiceCode: data.choice_result.code, choiceText: data.choice_result.text, score: data.choice_result.score, feedback: data.choice_result.feedback, redFlags: data.choice_result.red_flags }])
        }
        const currentIndex = nodeData?.index || 0
        setAnsweredQuestions(prev => [...prev, currentIndex])
        setCurrentNode(data.current_node); setTotalScore(data.total_score)
        if (data.max_score !== undefined) setMaxScore(data.max_score)
        if (data.state_variables) setStateVariables(data.state_variables)
        setChoicesHistory(data.choices_history || []); setVisitedNodes(data.visited_nodes || [])
        setIsCompleted(data.completed); setEndingKind(data.ending_kind)
        if (data.completed && selectedAdventure) {
          setCompletedAdventures(prev => ({ ...prev, [selectedAdventure.id]: true }))
          import('../data/historyStore').then(({ saveAdventureHistory }) => {
            saveAdventureHistory({ name, staff_id: staffId, adventure_id: selectedAdventure.id, current_node: data.current_node, status: 'completed', total_score: data.total_score, choices_history: JSON.stringify(data.choices_history || []), visited_nodes: JSON.stringify(data.visited_nodes || []), game_mode: gameMode })
          })
          // 评分模式结束时自动请求评估
          if (gameMode === 'scoring') {
            fetchEvaluation()
          }
        }
        if (data.choice_result && !data.completed && gameMode === 'scoring') {
          setChoiceFeedbackData(data.choice_result); setPendingNodeData(data.node_data)
          setShowChoiceFeedback(true)
        } else {
          setNodeData(data.node_data)
          if (data.node_data) {
            if (data.node_data.type === 'question') {
              const newIndex = data.node_data.index
              setCurrentQuestionIndex(newIndex); setMaxReachedIndex(prev => Math.max(prev, newIndex))
              setQuestionStartTime(Date.now())
              setGameLog(prev => [...prev, { type: 'question', nodeName: data.current_node, scene: data.node_data.scene, title: data.node_data.title, index: data.node_data.index, isNew: !visitedNodes.includes(data.current_node) }])
            } else if (data.node_data.type === 'ending') {
              setGameLog(prev => [...prev, { type: 'ending', title: data.node_data.title, text: data.node_data.text, endingKind: data.node_data.ending_kind }])
            }
          }
        }
      } else { alert(data.message) }
    } catch (error) { console.error('执行选择失败:', error) }
    finally { setIsLoading(false) }
  }

  const fetchEvaluation = async () => {
    if (!name || !selectedAdventure) return
    setIsEvaluating(true)
    try {
      const data = await apiGetAdventureEvaluation({
        name,
        staff_id: staffId,
        adventure_id: selectedAdventure.id
      })
      if (data.success) {
        setEvaluationData(data.evaluation)
        setShowEvaluation(true)
      } else {
        console.error('评估生成失败:', data.message)
      }
    } catch (error) { console.error('获取评估失败:', error) }
    finally { setIsEvaluating(false) }
  }

  const handleShowEvaluation = () => {
    if (evaluationData) setShowEvaluation(true)
    else fetchEvaluation()
  }

  const resetGame = async () => {
    if (!name || !selectedAdventure) return
    setIsLoading(true)
    try {
      const data = await apiResetAdventure({ name, adventure_id: selectedAdventure.id, game_mode: gameMode })
      if (data.success) {
        const { abandonAdventureHistory } = await import('../data/historyStore')
        abandonAdventureHistory(name, selectedAdventure.id)
        setCurrentNode(data.current_node); setNodeData(data.node_data)
        setOpeningText(data.opening_text); setTotalScore(0)
        setMaxScore(data.max_score || 0)
        setStateVariables(data.state_variables || { day: 1, hour: 0, vitals: {}, labs: {}, flags: {} })
        setChoicesHistory([]); setVisitedNodes([data.current_node])
        setIsCompleted(false); setEndingKind(null); setIsGameActive(true)
        setAnsweredQuestions([])
        setEvaluationData(null); setShowEvaluation(false)
        if (data.node_data && data.node_data.index) { setCurrentQuestionIndex(data.node_data.index); setMaxReachedIndex(data.node_data.index) }
        const initialLog = []
        if (data.opening_text) initialLog.push({ type: 'opening', content: data.opening_text })
        if (data.node_data && data.node_data.type === 'question') {
          initialLog.push({ type: 'question', nodeName: data.current_node, scene: data.node_data.scene, title: data.node_data.title, index: data.node_data.index })
        }
        setGameLog(initialLog)
      } else { alert(data.message) }
    } catch (error) { console.error('重置游戏失败:', error) }
    finally { setIsLoading(false) }
  }

  const getScoreColor = (score) => {
    if (score >= 20) return '#10b981'
    if (score >= 10) return '#f59e0b'
    if (score >= 0) return '#6b7280'
    return '#ef4444'
  }

  const getEndingIcon = (kind) => {
    if (kind === 'best') return '🏆'
    if (kind === 'good') return '⭐'
    if (kind === 'bad') return '⚠️'
    return '🏁'
  }

  const enterGameMode = () => { setShowOpening(false) }

  const pauseGame = async () => {
    if (!name || !selectedAdventure || !isGameActive) return
    setIsLoading(true)
    try {
      await saveToBackend()
      const { saveAdventureHistory } = await import('../data/historyStore')
      saveAdventureHistory({ name, staff_id: staffId, adventure_id: selectedAdventure.id, current_node: currentNode, status: isCompleted ? 'completed' : 'in_progress', total_score: totalScore, choices_history: JSON.stringify(choicesHistory), visited_nodes: JSON.stringify(visitedNodes), game_mode: gameMode })
      if (document.fullscreenElement) await document.exitFullscreen()
      setIsGameActive(false); setCurrentNode(null); setNodeData(null)
      setOpeningText(''); setTotalScore(0); setChoicesHistory([])
      setVisitedNodes([]); setIsCompleted(false); setEndingKind(null)
      setGameLog([]); setShowOpening(false)
      setShowOpeningText(false); setShowGameLog(false)
      setCurrentQuestionIndex(0); setMaxReachedIndex(0)
      setAnsweredQuestions([]); setQuestionStartTime(null)
      setStateVariables(null); setEvaluationData(null); setShowEvaluation(false)
      await fetchRecentSave(name)
    } catch (error) { console.error('暂停游戏失败:', error); alert('暂停游戏失败') }
    finally { setIsLoading(false) }
  }

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (showOpening && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); enterGameMode() }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showOpening])

  const goToPreviousQuestion = () => {
    if (currentQuestionIndex > 1) {
      const newIndex = currentQuestionIndex - 1; setCurrentQuestionIndex(newIndex)
      const historyLog = gameLog.filter(log => log.type === 'question')
      const targetLog = historyLog.find(log => log.index === newIndex)
      if (targetLog) setNodeData(prev => ({ ...prev, index: targetLog.index, title: targetLog.title, scene: targetLog.scene }))
    }
  }

  const goToNextQuestion = () => {
    if (currentQuestionIndex < maxReachedIndex) {
      const newIndex = currentQuestionIndex + 1; setCurrentQuestionIndex(newIndex)
      const historyLog = gameLog.filter(log => log.type === 'question')
      const targetLog = historyLog.find(log => log.index === newIndex)
      if (targetLog) setNodeData(prev => ({ ...prev, index: targetLog.index, title: targetLog.title, scene: targetLog.scene }))
    }
  }

  const isCurrentQuestionAnswered = () => answeredQuestions.includes(currentQuestionIndex)

  const renderOpeningScreen = () => (
    <div className="fullscreen-adventure opening-screen" onClick={enterGameMode} style={{ fontFamily: 'var(--toon-font)' }}>
      <div className="fs-opening-content">
        <div className="fs-opening-header">
          <Shield size={48} />
          <span className="fs-player-name-large">{name}</span>
        </div>
        <div className="fs-opening-title">
          <Sword size={32} />
          <h1>{selectedAdventure?.name}</h1>
        </div>
        <div className="fs-opening-text">
          <div className="fs-opening-label">📖 开场</div>
          <div className="fs-opening-body">{openingText}</div>
        </div>
        <div className="fs-opening-hint">
          <span className="fs-hint-icon">👆</span>
          <span>点击屏幕或按空格/回车键开始冒险</span>
        </div>
      </div>
      <button className="fs-exit-btn fs-opening-exit" onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }} title="退出全屏">
        <Minimize2 size={20} />
      </button>
    </div>
  )

  const renderFullscreenGame = () => (
    <div className="fullscreen-adventure" style={{ fontFamily: 'var(--toon-font)' }}>
      <div className="fs-status-bar">
        <div className="fs-player-info">
          <Shield size={20} />
          <span className="fs-player-name">{name}</span>
        </div>
        <div className="fs-game-title">
          <Sword size={18} />
          <span>{selectedAdventure?.name}</span>
        </div>
        <div className="fs-stats">
          {gameMode === 'scoring' && (
            <div className="fs-stat">
              <Award size={18} />
              <span className="fs-stat-value" style={{ color: getScoreColor(totalScore) }}>{totalScore}分</span>
            </div>
          )}
          {gameMode === 'immersive' && (
            <div className="fs-stat" style={{ backgroundColor: '#f3f4f6', padding: '4px 12px', borderRadius: '12px' }}>
              <span style={{ fontSize: '12px', color: '#6b7280' }}>沉浸模式</span>
            </div>
          )}
          <div className="fs-stat">
            <MapPin size={18} />
            <span className="fs-stat-value">{visitedNodes.length}</span>
          </div>
          <button className="fs-exit-btn" onClick={toggleFullscreen} title="退出全屏">
            <Minimize2 size={20} />
          </button>
        </div>
      </div>

      {/* 运行时状态面板：生命体征 / 化验 / 时间 */}
      {stateVariables && (
        <div className="fs-state-panel" style={{
          display: 'flex', gap: '12px', padding: '8px 16px', margin: '0 16px',
          background: '#f8fafc', border: '2px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
          alignItems: 'center', flexWrap: 'wrap', fontSize: '13px', fontWeight: 700
        }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--toon-text-light)' }}>
            <Activity size={14} /> 生命体征
          </span>
          {stateVariables.vitals && typeof stateVariables.vitals === 'object' && !Array.isArray(stateVariables.vitals) && Object.entries(stateVariables.vitals).map(([k, v]) => (
            <span key={k} style={{ background: '#fff', padding: '2px 8px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              {k === 'bp' ? '血压' : k === 'hr' ? '心率' : k === 'rr' ? '呼吸' : k === 'spo2' ? 'SpO₂' : k === 'temp' ? '体温' : k}: {v}
            </span>
          ))}
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--toon-text-light)', marginLeft: 8 }}>
            <FlaskConical size={14} /> 化验
          </span>
          {stateVariables.labs && typeof stateVariables.labs === 'object' && !Array.isArray(stateVariables.labs) && Object.entries(stateVariables.labs).map(([k, v]) => (
            <span key={k} style={{ background: '#fff', padding: '2px 8px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              {k}: {v}
            </span>
          ))}
          <span style={{ marginLeft: 'auto', color: 'var(--toon-text-light)' }}>
            第 {stateVariables.day} 天 {String(stateVariables.hour || 0).padStart(2, '0')}:00
          </span>
        </div>
      )}

      {showOpeningText && (
        <div className="fs-opening-modal" onClick={() => setShowOpeningText(false)}>
          <div className="fs-opening-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="fs-opening-modal-header">
              <BookOpen size={24} />
              <h3>📖 开场题干</h3>
              <button className="fs-opening-modal-close" onClick={() => setShowOpeningText(false)} title="关闭"><Minimize2 size={20} /></button>
            </div>
            <div className="fs-opening-modal-body"><div className="fs-opening-modal-text">{openingText}</div></div>
            <div className="fs-opening-modal-footer">
              <button className="fs-btn fs-btn-close" onClick={() => setShowOpeningText(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {showGameLog && (
        <div className="fs-game-log-modal" onClick={() => setShowGameLog(false)}>
          <div className="fs-game-log-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="fs-game-log-modal-header">
              <Scroll size={24} />
              <h3>📜 冒险日志</h3>
              <button className="fs-game-log-modal-close" onClick={() => setShowGameLog(false)} title="关闭"><Minimize2 size={20} /></button>
            </div>
            <div className="fs-game-log-modal-body">
              {gameLog.length === 0 ? (
                <div className="fs-game-log-empty">
                  <MapPin size={48} />
                  <p>冒险日志为空，开始你的冒险吧！</p>
                </div>
              ) : (
                <div className="fs-game-log-list">
                  {gameLog.map((log, index) => (
                    <div key={index} className={`fs-game-log-entry fs-log-${log.type}`}>
                      {log.type === 'opening' && (
                        <>
                          <div className="fs-log-entry-header"><span className="fs-log-icon">📖</span><span className="fs-log-title">开场</span></div>
                          <div className="fs-log-entry-content">{log.content}</div>
                        </>
                      )}
                      {log.type === 'question' && (
                        <>
                          <div className="fs-log-entry-header"><span className="fs-log-icon">❓</span><span className="fs-log-title">第 {log.index} 关: {log.title}</span></div>
                          <div className="fs-log-entry-scene">{log.scene}</div>
                        </>
                      )}
                      {log.type === 'choice' && (
                        <>
                          <div className="fs-log-entry-header">
                            <span className={`fs-log-icon ${log.score >= 0 ? 'positive' : 'negative'}`}>{log.score >= 0 ? '✓' : '✗'}</span>
                            <span className="fs-log-title">选择 {log.choiceCode}</span>
                            <span className={`fs-log-score ${log.score >= 0 ? 'positive' : 'negative'}`}>{log.score > 0 ? '+' : ''}{log.score}</span>
                          </div>
                          <div className="fs-log-entry-choice">{log.choiceText}</div>
                          <div className={`fs-log-entry-feedback ${log.score >= 0 ? 'positive' : 'negative'}`}>{log.feedback}</div>
                        </>
                      )}
                      {log.type === 'ending' && (
                        <>
                          <div className="fs-log-entry-header"><span className="fs-log-icon">{getEndingIcon(log.endingKind)}</span><span className="fs-log-title">{log.title}</span></div>
                          <div className="fs-log-entry-ending">{log.text}</div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="fs-game-log-modal-footer">
              <button className="fs-btn fs-btn-close" onClick={() => setShowGameLog(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {nodeData && nodeData.type === 'question' && !isCompleted && (
        <div className="fs-nav-bar">
          <button className="fs-opening-text-btn" onClick={() => setShowOpeningText(true)} title="查看开场题干">
            <BookOpen size={18} /><span>开场</span>
          </button>
          <button className="fs-nav-btn" onClick={goToPreviousQuestion} disabled={currentQuestionIndex <= 1} title="上一题">
            <ChevronLeft size={24} /><span>后退</span>
          </button>
          <div className="fs-nav-indicator">
            <span className="fs-nav-current">第 {nodeData?.index || currentQuestionIndex} 关</span>
            <span className="fs-nav-progress">{isCurrentQuestionAnswered() ? '✓ 已完成' : '○ 当前'}</span>
          </div>
          <button className="fs-nav-btn" onClick={goToNextQuestion} disabled={currentQuestionIndex >= maxReachedIndex} title="下一题">
            <span>前进</span><ChevronRight size={24} />
          </button>
          <button className="fs-game-log-btn" onClick={() => setShowGameLog(true)} title="查看冒险日志">
            <Scroll size={18} /><span>日志</span>
          </button>
        </div>
      )}

      <div className="fs-game-area">
        <div className="fs-scene-panel">
          {nodeData && nodeData.type === 'question' && !isCompleted && (
            <>
              <div className="fs-scene-header">
                <span className="fs-level-badge">第 {nodeData.index} 关</span>
                <h2 className="fs-scene-title">{nodeData.title}</h2>
              </div>
              <div className="fs-scene-content"><div className="fs-scene-text">{nodeData.scene}</div></div>
            </>
          )}
          {isCompleted && (
            <div className="fs-ending-panel">
              <div className="fs-ending-icon">{getEndingIcon(endingKind)}</div>
              <h2 className="fs-ending-title">{nodeData?.title || '游戏结束'}</h2>
              <div className="fs-final-score">最终得分: {totalScore} / {maxScore}</div>
              <p className="fs-ending-text">{nodeData?.text}</p>
            </div>
          )}
        </div>

        <div className="fs-choices-panel">
          {nodeData && nodeData.type === 'question' && !isCompleted && (
            <>
              <div className="fs-choices-header">
                <Compass size={24} /><span>你的选择</span>
                {isCurrentQuestionAnswered() && <span className="fs-answered-badge">已回答</span>}
              </div>
              <div className="fs-choices-list">
                {Array.isArray(nodeData.choices) && nodeData.choices.map((choice, index) => (
                  <button
                    key={index}
                    className={`fs-choice-btn ${isCurrentQuestionAnswered() ? 'answered' : ''}`}
                    onClick={() => handleChoice(choice.code)}
                    disabled={isLoading || isCurrentQuestionAnswered()}
                  >
                    <span className="fs-choice-letter">{String.fromCharCode(65 + index)}</span>
                    <span className="fs-choice-text">{choice.text}</span>
                    {isCurrentQuestionAnswered() ? <CheckCircle size={20} className="fs-choice-check" /> : <ChevronRight size={20} className="fs-choice-arrow" />}
                  </button>
                ))}
              </div>
              {isCurrentQuestionAnswered() && (
                <div className="fs-answered-notice"><CheckCircle size={18} /><span>本题已回答，请使用导航按钮查看其他题目</span></div>
              )}
            </>
          )}
          {isCompleted && (
            <div className="fs-completion-actions">
              <button className="fs-btn fs-btn-restart" onClick={resetGame}><RotateCcw size={20} />再玩一次</button>
              {gameMode === 'scoring' && (
                <button className="fs-btn fs-btn-primary" onClick={handleShowEvaluation} disabled={isEvaluating}>
                  <Award size={20} />{isEvaluating ? '生成中...' : '查看评估报告'}
                </button>
              )}
              <button className="fs-btn fs-btn-end" onClick={clearGameState}><CheckCircle size={20} />结束游戏</button>
            </div>
          )}
        </div>
      </div>

      {showChoiceFeedback && choiceFeedbackData && (
        <div className="fs-choice-feedback-overlay">
          <div className="fs-choice-feedback-dialog" style={{ border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius-lg)', boxShadow: 'var(--toon-shadow-lg)' }}>
            <div className="fs-choice-feedback-header">
              <div className={`fs-choice-feedback-icon ${choiceFeedbackData.score >= 0 ? 'positive' : 'negative'}`}>{choiceFeedbackData.score >= 0 ? '✓' : '✗'}</div>
              <h3>选择反馈</h3>
              <div className={`fs-choice-feedback-score ${choiceFeedbackData.score >= 0 ? 'positive' : 'negative'}`}>{choiceFeedbackData.score > 0 ? '+' : ''}{choiceFeedbackData.score} 分</div>
            </div>
            <div className="fs-choice-feedback-content">
              <div className="fs-choice-feedback-section">
                <label>你的选择：</label>
                <div className="fs-choice-feedback-choice"><span className="fs-feedback-choice-code">{choiceFeedbackData.code}</span><span className="fs-feedback-choice-text">{choiceFeedbackData.text}</span></div>
              </div>
              <div className="fs-choice-feedback-section">
                <label>反馈评价：</label>
                <div className={`fs-choice-feedback-text ${choiceFeedbackData.score >= 0 ? 'positive' : 'negative'}`}>{choiceFeedbackData.feedback}</div>
              </div>
              {choiceFeedbackData.red_flags && choiceFeedbackData.red_flags.length > 0 && (
                <div className="fs-choice-feedback-section red-flags-section">
                  <label><AlertTriangle size={16} /> 红旗事件：</label>
                  <div className="fs-red-flags-list">{choiceFeedbackData.red_flags.map((flag, index) => <span key={index} className="fs-red-flag-item">{flag}</span>)}</div>
                </div>
              )}
            </div>
            <div className="fs-choice-feedback-footer">
              <button className="fs-btn fs-btn-continue" onClick={handleCloseChoiceFeedback}><ChevronRight size={18} />继续下一题</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  // ---- Non-fullscreen UI (cartoon style) ----
  const panelStyle = {
    background: '#fff',
    border: '3px solid var(--toon-border)',
    borderRadius: 'var(--toon-radius)',
    padding: 20,
    boxShadow: 'var(--toon-shadow-sm)',
  }

  return (
    <div ref={fullscreenRef} style={{ fontFamily: 'var(--toon-font)' }}>
      {/* Continue/Restart dialog */}
      {showContinueDialog && (
        <div className="toon-overlay">
          <div className="toon-dialog">
            <h3 style={{ fontFamily: 'var(--toon-font-display)', margin: '0 0 12px' }}>发现未完成的游戏</h3>
            <p style={{ fontWeight: 600, marginBottom: 16 }}>您之前有一个进行中的游戏，当前在第 <strong>{pendingGameData?.node_data?.index || '?'}</strong> 关</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="toon-btn toon-btn-primary" onClick={handleContinueGame} style={{ gap: 6 }}><Play size={18} />继续游戏</button>
              <button className="toon-btn toon-btn-accent" onClick={handleRestartGame} style={{ gap: 6 }}><RotateCcw size={18} />重新开始</button>
              <button className="toon-btn toon-btn-ghost" onClick={handleCancelDialog} style={{ gap: 6 }}><Minimize2 size={18} />取消</button>
            </div>
          </div>
        </div>
      )}

      {/* End game confirm */}
      {showEndGameConfirm && (
        <div className="toon-overlay">
          <div className="toon-dialog">
            <h3 style={{ fontFamily: 'var(--toon-font-display)', margin: '0 0 12px' }}>⚠️ 确认结束游戏</h3>
            <p style={{ fontWeight: 600, marginBottom: 8 }}>游戏尚未结束，此操作将终止游戏，不可继续。</p>
            <p style={{ fontWeight: 600, marginBottom: 16 }}>你确认要结束游戏吗？</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="toon-btn toon-btn-end" onClick={confirmEndGame} style={{ gap: 6 }}><CheckCircle size={18} />确认结束</button>
              <button className="toon-btn toon-btn-ghost" onClick={cancelEndGame} style={{ gap: 6 }}><Minimize2 size={18} />取消</button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen opening screen */}
      {isFullscreen && isGameActive && showOpening && renderOpeningScreen()}

      {/* Fullscreen game */}
      {isFullscreen && isGameActive && !showOpening && renderFullscreenGame()}

      {/* Non-fullscreen setup UI */}
      {(!isFullscreen || !isGameActive) && (
        <div style={{ padding: '24px', maxWidth: 1300, margin: '0 auto' }}>
          {onBack && (
            <div style={{ marginBottom: 16 }}>
              <button className="toon-btn toon-btn-ghost" onClick={onBack}>
                <ArrowLeft size={16} />
                返回首页
              </button>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
          {/* Left panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="toon-user-info" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <User size={24} />
              <span className="toon-user-name">{user?.name || '未登录'}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--toon-text-light)' }}>({user?.personnel || ''})</span>
            </div>

            <div>
              <label className="toon-section-label"><BookOpen size={18} />选择剧本：</label>
              <select
                className="toon-select"
                value={selectedAdventure?.id || ''}
                onChange={(e) => {
                  const adventure = adventures.find(a => a.id === parseInt(e.target.value))
                  if (!isGameActive && adventure?.id !== selectedAdventure?.id) clearGameState()
                  setSelectedAdventure(adventure); setGameMode('immersive')
                }}
                disabled={isGameActive}
              >
                {adventures.map((adventure, index) => (
                  <option key={adventure.id} value={adventure.id}>剧本{index + 1}：{adventure.name}</option>
                ))}
              </select>
            </div>

            {/* Game mode selection */}
            {!isGameActive && selectedAdventure && (
              <div>
                <label className="toon-section-label"><Award size={18} />游戏模式：</label>
                <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                  <label style={{
                    display: 'flex', alignItems: 'center', gap: 8, padding: '10px 15px',
                    borderRadius: 'var(--toon-radius)', cursor: 'pointer',
                    border: `3px solid ${gameMode === 'immersive' ? 'var(--toon-primary)' : 'var(--toon-border)'}`,
                    background: gameMode === 'immersive' ? '#d1fae5' : '#fff',
                    boxShadow: gameMode === 'immersive' ? 'var(--toon-shadow-sm)' : 'none',
                    transition: 'all 0.2s', fontWeight: 600,
                  }}>
                    <input type="radio" name="gameMode" value="immersive" checked={gameMode === 'immersive'} onChange={(e) => setGameMode(e.target.value)} style={{ cursor: 'pointer' }} />
                    <span style={{ color: gameMode === 'immersive' ? '#047857' : 'var(--toon-text)' }}>沉浸模式</span>
                    <span style={{ fontSize: 11, color: 'var(--toon-text-light)' }}>(无反馈，无得分)</span>
                  </label>
                  <label style={{
                    display: 'flex', alignItems: 'center', gap: 8, padding: '10px 15px',
                    borderRadius: 'var(--toon-radius)', cursor: completedAdventures[selectedAdventure.id] ? 'pointer' : 'not-allowed',
                    border: `3px solid ${gameMode === 'scoring' ? '#f59e0b' : 'var(--toon-border)'}`,
                    background: gameMode === 'scoring' ? '#fef3c7' : '#fff',
                    boxShadow: gameMode === 'scoring' ? 'var(--toon-shadow-sm)' : 'none',
                    opacity: completedAdventures[selectedAdventure.id] ? 1 : 0.5, transition: 'all 0.2s', fontWeight: 600,
                  }}>
                    <input type="radio" name="gameMode" value="scoring" checked={gameMode === 'scoring'}
                      onChange={(e) => { if (completedAdventures[selectedAdventure.id]) setGameMode(e.target.value) }}
                      disabled={!completedAdventures[selectedAdventure.id]}
                      style={{ cursor: completedAdventures[selectedAdventure.id] ? 'pointer' : 'not-allowed' }}
                    />
                    <span style={{ color: gameMode === 'scoring' ? '#b45309' : 'var(--toon-text)' }}>评分模式</span>
                    <span style={{ fontSize: 11, color: 'var(--toon-text-light)' }}>
                      {completedAdventures[selectedAdventure.id] ? '(有反馈，有得分)' : '(需先完成一次沉浸模式)'}
                    </span>
                  </label>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {!isGameActive ? (
                <button className="toon-btn toon-btn-primary" onClick={startGame} disabled={!name || isLoading} style={{ gap: 8, flex: 1, justifyContent: 'center' }}>
                  <Play size={20} />{isLoading ? '加载中...' : '开始冒险'}
                </button>
              ) : (
                <>
                  <button className="toon-btn toon-btn-end" onClick={clearGameState} disabled={isLoading} style={{ gap: 8 }}><CheckCircle size={20} />结束游戏</button>
                  <button className="toon-btn toon-btn-ghost" onClick={pauseGame} disabled={isLoading} style={{ gap: 8 }}><Pause size={20} />暂停游戏</button>
                  <button className="toon-btn toon-btn-accent" onClick={toggleFullscreen} title="继续冒险" style={{ gap: 8 }}><Maximize2 size={20} />继续冒险</button>
                </>
              )}
            </div>

            {/* Recent save */}
            {!isGameActive && name && recentSave && (
              <div onClick={() => setShowSaveDetail(true)} style={{ ...panelStyle, cursor: 'pointer' }}>
                <h4 style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 800, color: 'var(--toon-text)' }}>最近存档（点击查看详情）</h4>
                <div style={{ display: 'flex', gap: 12, fontSize: 13, fontWeight: 600 }}>
                  <span>{recentSave.adventure_slug}</span>
                  <span className="toon-badge" style={{
                    background: recentSave.status === 'completed' ? '#d4edda' : recentSave.status === 'in_progress' ? '#cce5ff' : '#f8d7da',
                    color: recentSave.status === 'completed' ? '#155724' : recentSave.status === 'in_progress' ? '#004085' : '#721c24',
                  }}>
                    {recentSave.status === 'completed' ? '已完成' : recentSave.status === 'in_progress' ? '进行中' : recentSave.status === 'abandoned' ? '已放弃' : recentSave.status}
                  </span>
                  <span style={{ color: 'var(--toon-text-light)' }}>{recentSave.created_at}</span>
                </div>
              </div>
            )}

            {/* Game status panel */}
            {isGameActive && (
              <div style={{ ...panelStyle, textAlign: 'center' }}>
                {gameMode === 'scoring' && (
                  <div>
                    <Award size={48} color={getScoreColor(totalScore)} />
                    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--toon-text-light)', marginTop: 4 }}>当前得分</div>
                    <div style={{ fontSize: 36, fontWeight: 800, color: getScoreColor(totalScore), fontFamily: 'var(--toon-font-display)' }}>{totalScore}</div>
                  </div>
                )}
                {gameMode === 'immersive' && (
                  <div style={{ padding: 20 }}>
                    <span style={{ fontSize: 14, color: 'var(--toon-text-light)', fontWeight: 700 }}>沉浸模式</span>
                  </div>
                )}
                {isCompleted && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 48 }}>{getEndingIcon(endingKind)}</div>
                    <h3 style={{ fontWeight: 800, fontFamily: 'var(--toon-font-display)' }}>{nodeData?.title || '游戏结束'}</h3>
                    <div style={{ fontSize: 16, fontWeight: 800, margin: '8px 0' }}>最终得分: {totalScore} / {maxScore}</div>
                    <p style={{ fontSize: 14, color: 'var(--toon-text-light)', fontWeight: 600 }}>{nodeData?.text}</p>
                    <button className="toon-btn toon-btn-primary" onClick={resetGame} style={{ gap: 8, marginTop: 12 }}><RotateCcw size={20} />再玩一次</button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right panel: Adventure log */}
          <div style={{
            border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
            overflow: 'hidden', display: 'flex', flexDirection: 'column',
            boxShadow: 'var(--toon-shadow-sm)', background: '#fff',
          }}>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '12px 16px', borderBottom: '3px solid var(--toon-border)',
              background: 'var(--toon-accent)',
            }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 800, color: 'var(--toon-text)' }}>
                <Scroll size={20} />
                {showSaveDetail && recentSave ? '存档详情' : '冒险日志'}
              </label>
              {showSaveDetail && recentSave && (
                <button onClick={() => setShowSaveDetail(false)} style={{ fontSize: 12, fontWeight: 800, color: 'var(--toon-primary)', cursor: 'pointer', background: 'none', border: 'none' }}>返回</button>
              )}
              {!showSaveDetail && visitedNodes.length > 0 && (
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--toon-text-light)' }}>已探索 {visitedNodes.length} 个节点</span>
              )}
            </div>
            <div style={{ padding: 12, overflowY: 'auto', minHeight: 300, maxHeight: 'calc(100vh - 300px)' }}>
              {showSaveDetail && recentSave ? (
                <div>
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', gap: 10, marginBottom: 6 }}>
                      <span style={{ fontWeight: 800 }}>{recentSave.adventure_slug}</span>
                      <span className="toon-badge" style={{
                        background: recentSave.status === 'completed' ? '#d4edda' : recentSave.status === 'in_progress' ? '#cce5ff' : '#f8d7da',
                        color: recentSave.status === 'completed' ? '#155724' : recentSave.status === 'in_progress' ? '#004085' : '#721c24',
                      }}>
                        {recentSave.status === 'completed' ? '已完成' : recentSave.status === 'in_progress' ? '进行中' : '已放弃'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--toon-text-light)', fontWeight: 600 }}>
                      <span>得分: {recentSave.score}</span>
                      <span style={{ marginLeft: 12 }}>存档时间: {recentSave.created_at}</span>
                    </div>
                  </div>
                  {recentSave.log_data?.choices?.length > 0 ? (
                    recentSave.log_data.choices.map((choice, index) => (
                      <div key={index} style={{ ...panelStyle, marginBottom: 8, padding: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13, marginBottom: 4 }}>
                          <span>第 {choice.questionIndex || index + 1} 题</span>
                          <span>选择: {choice.choiceCode}</span>
                        </div>
                        {choice.choiceText && <div style={{ fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 600 }}>{choice.choiceText}</div>}
                        {choice.timeSpent > 0 && <div style={{ fontSize: 11, color: 'var(--toon-text-light)', marginTop: 2 }}>用时: {choice.timeSpent}秒</div>}
                      </div>
                    ))
                  ) : (
                    <div style={{ textAlign: 'center', padding: 40, color: 'var(--toon-text-light)' }}>
                      <MapPin size={48} />
                      <p style={{ fontWeight: 700, marginTop: 8 }}>该存档没有详细记录</p>
                    </div>
                  )}
                </div>
              ) : gameLog.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: 'var(--toon-text-light)' }}>
                  <MapPin size={48} />
                  <p style={{ fontWeight: 700, marginTop: 8 }}>输入姓名并开始冒险，你的旅程将记录在这里...</p>
                </div>
              ) : (
                <>
                  {gameLog.map((log, index) => (
                    <div key={index} style={{ marginBottom: 10, ...panelStyle, padding: 12 }}>
                      {log.type === 'opening' && (
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}><span>📖</span><span style={{ fontWeight: 800, fontSize: 13 }}>开场</span></div>
                          <div style={{ fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 600 }}>{log.content}</div>
                        </div>
                      )}
                      {log.type === 'question' && (
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                            <span>❓</span><span style={{ fontWeight: 800, fontSize: 13 }}>第 {log.index} 关: {log.title}</span>
                            {log.isNew && <span className="toon-badge" style={{ background: 'var(--toon-primary)', color: '#fff', fontSize: 10 }}>新</span>}
                          </div>
                          <div style={{ fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 600 }}>{log.scene}</div>
                        </div>
                      )}
                      {log.type === 'choice' && (
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                            <span style={{ fontWeight: 800, fontSize: 13 }}>你选择了 {log.choiceCode}:</span>
                            <span style={{ fontSize: 13, fontWeight: 600 }}>{log.choiceText}</span>
                          </div>
                          {gameMode === 'scoring' && (
                            <>
                              <div style={{ fontSize: 13, fontWeight: 600, color: log.score >= 0 ? '#10b981' : '#ef4444' }}>{log.feedback}</div>
                              <div style={{ fontWeight: 800, fontSize: 13, color: log.score >= 0 ? '#10b981' : '#ef4444' }}>得分: {log.score > 0 ? '+' : ''}{log.score}</div>
                              {log.redFlags?.length > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4, color: '#ef4444', fontSize: 12, fontWeight: 600 }}>
                                  <AlertTriangle size={14} /><span>红旗事件: {log.redFlags.join(', ')}</span>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                      {log.type === 'ending' && (
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span>{getEndingIcon(log.endingKind)}</span><span style={{ fontWeight: 800 }}>{log.title}</span></div>
                          <div style={{ fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 600, marginTop: 4 }}>{log.text}</div>
                        </div>
                      )}
                    </div>
                  ))}
                  <div ref={logEndRef} />
                </>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* 结构化评估报告弹窗 */}
      {showEvaluation && evaluationData && (
        <EvaluationModal
          isOpen={showEvaluation}
          structured={evaluationData}
          evaluation=""
          isLoading={isEvaluating}
          variant="cartoon"
          onClose={() => setShowEvaluation(false)}
        />
      )}
    </div>
  )
}

export default AdventureMode
