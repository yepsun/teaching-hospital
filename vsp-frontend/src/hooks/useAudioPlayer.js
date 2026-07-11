import { useRef, useCallback } from 'react'

export function useAudioPlayer() {
  const audioContextRef = useRef(null)
  const audioQueueRef = useRef([])
  const isPlayingRef = useRef(false)
  const onPlaybackCompleteRef = useRef(null)
  const totalDurationRef = useRef(0)
  const playedDurationRef = useRef(0)
  // 用于累积音频数据
  const pendingAudioDataRef = useRef([])
  const playbackTimeoutRef = useRef(null)

  // 初始化AudioContext - 使用固定采样率22050Hz以匹配TTS输出
  const initAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: 22050
      })
    }
    return audioContextRef.current
  }, [])

  // 将base64 PCM数据转换为Int16Array
  const base64ToPcmData = useCallback((base64Data) => {
    const binaryString = atob(base64Data)
    const len = binaryString.length
    const bytes = new Uint8Array(len)
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i)
    }
    return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
  }, [])

  // 将多个PCM数据合并成一个AudioBuffer
  const mergePcmDataToAudioBuffer = useCallback((pcmDataArray, sampleRate = 22050) => {
    // 计算总长度
    const totalLength = pcmDataArray.reduce((sum, pcm) => sum + pcm.length, 0)
    
    // 创建合并后的Int16Array
    const mergedPcm = new Int16Array(totalLength)
    let offset = 0
    for (const pcm of pcmDataArray) {
      mergedPcm.set(pcm, offset)
      offset += pcm.length
    }
    
    // 创建AudioBuffer
    const audioContext = initAudioContext()
    const audioBuffer = audioContext.createBuffer(1, mergedPcm.length, sampleRate)
    const channelData = audioBuffer.getChannelData(0)

    // 将16-bit PCM转换为float (-1.0 to 1.0)
    for (let i = 0; i < mergedPcm.length; i++) {
      channelData[i] = mergedPcm[i] / 32768.0
    }

    // 应用淡入效果，消除第一个音的噪音
    const fadeInSamples = Math.min(1000, Math.floor(channelData.length * 0.05)) // 最多1000个样本或5%的长度
    for (let i = 0; i < fadeInSamples; i++) {
      const fadeFactor = i / fadeInSamples
      channelData[i] *= fadeFactor
    }

    return audioBuffer
  }, [initAudioContext])

  // 播放音频缓冲区
  const playAudioBuffer = useCallback((audioBuffer) => {
    return new Promise((resolve, reject) => {
      try {
        const audioContext = initAudioContext()
        
        if (audioContext.state === 'suspended') {
          audioContext.resume()
        }
        
        const source = audioContext.createBufferSource()
        source.buffer = audioBuffer
        source.connect(audioContext.destination)
        
        source.onended = () => {
          resolve()
        }
        
        source.onerror = (e) => {
          console.error('音频播放错误:', e)
          reject(e)
        }
        
        source.start(0)
      } catch (error) {
        console.error('创建音频源失败:', error)
        reject(error)
      }
    })
  }, [initAudioContext])

  // 播放累积的音频数据
  const playPendingAudio = useCallback(async () => {
    if (pendingAudioDataRef.current.length === 0) {
      isPlayingRef.current = false
      // 播放完成，触发回调
      if (onPlaybackCompleteRef.current) {
        console.log('TTS播放完成，触发回调')
        onPlaybackCompleteRef.current()
      }
      return
    }

    const pcmDataArray = pendingAudioDataRef.current
    pendingAudioDataRef.current = []
    
    try {
      const audioBuffer = mergePcmDataToAudioBuffer(pcmDataArray, 22050)
      totalDurationRef.current = audioBuffer.duration
      console.log(`播放合并音频: ${totalDurationRef.current.toFixed(2)}秒, 片段数: ${pcmDataArray.length}`)
      
      await playAudioBuffer(audioBuffer)
      
      playedDurationRef.current += totalDurationRef.current
      
      // 继续检查是否有新数据
      if (pendingAudioDataRef.current.length > 0) {
        await playPendingAudio()
      } else {
        isPlayingRef.current = false
        if (onPlaybackCompleteRef.current) {
          console.log('TTS播放完成，触发回调')
          onPlaybackCompleteRef.current()
        }
      }
    } catch (error) {
      console.error('播放音频失败:', error)
      isPlayingRef.current = false
    }
  }, [mergePcmDataToAudioBuffer, playAudioBuffer])

  // 处理音频队列 - 累积数据并播放
  const processQueue = useCallback(async () => {
    if (isPlayingRef.current) {
      return
    }

    isPlayingRef.current = true
    playedDurationRef.current = 0
    
    await playPendingAudio()
  }, [playPendingAudio])

  // 添加音频到队列
  const addAudioToQueue = useCallback((audioBase64, sampleRate = 22050) => {
    console.log('添加音频到队列, sampleRate:', sampleRate, '数据长度:', audioBase64.length)
    
    // 转换为PCM数据并累积
    const pcmData = base64ToPcmData(audioBase64)
    pendingAudioDataRef.current.push(pcmData)
    
    // 如果不在播放中，开始播放
    if (!isPlayingRef.current) {
      processQueue()
    }
  }, [base64ToPcmData, processQueue])

  // 清空队列
  const clearQueue = useCallback(() => {
    audioQueueRef.current = []
    pendingAudioDataRef.current = []
    isPlayingRef.current = false
    totalDurationRef.current = 0
    playedDurationRef.current = 0
    if (playbackTimeoutRef.current) {
      clearTimeout(playbackTimeoutRef.current)
      playbackTimeoutRef.current = null
    }
  }, [])

  // 设置播放完成回调
  const setOnPlaybackComplete = useCallback((callback) => {
    onPlaybackCompleteRef.current = callback
  }, [])

  // 恢复音频上下文
  const resumeAudioContext = useCallback(async () => {
    const audioContext = initAudioContext()
    if (audioContext.state === 'suspended') {
      await audioContext.resume()
      console.log('AudioContext已恢复')
    }
  }, [initAudioContext])

  return {
    addAudioToQueue,
    clearQueue,
    resumeAudioContext,
    setOnPlaybackComplete,
    isPlaying: () => isPlayingRef.current,
    getTotalDuration: () => totalDurationRef.current,
    getPlayedDuration: () => playedDurationRef.current
  }
}
