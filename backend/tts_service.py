import dashscope
from dashscope.audio.tts_v2 import SpeechSynthesizer, AudioFormat, ResultCallback
from config import get_settings
import logging
import base64
import re
import asyncio
import threading
import queue

settings = get_settings()
dashscope.api_key = settings.dashscope_api_key

logger = logging.getLogger(__name__)


class TTSCallback(ResultCallback):
    """TTS回调类 - 用于接收音频数据"""
    
    def __init__(self, audio_queue, stop_event):
        super(TTSCallback, self).__init__()
        self.audio_queue = audio_queue
        self.stop_event = stop_event
        self.audio_data_list = []
    
    def on_open(self):
        logger.info('TTS started.')
    
    def on_complete(self):
        logger.info('TTS completed.')
    
    def on_error(self, response):
        logger.error(f'TTS failed: {str(response)}')
    
    def on_close(self):
        logger.info('TTS closed.')
    
    def on_data(self, result: bytes):
        if self.stop_event.is_set():
            return
        try:
            self.audio_queue.put_nowait(result)
            self.audio_data_list.append(result)
        except queue.Full:
            logger.warning('音频队列已满')


class TTSService:
    """TTS服务类 - 使用DashScope CosyVoice语音合成"""
    
    def __init__(self):
        # 使用CosyVoice模型
        self.model = 'cosyvoice-v2'
        # 默认音色，可以从数据库或配置中读取
        self.default_voice = 'longxiaoxia_v2'
    
    def _split_text_to_fragments(self, text: str, max_fragment_length: int = 50):
        """
        将文本分割成适合流式合成的片段
        优化策略：
        1. 优先按句子分割，保持语义完整
        2. 短句子合并，减少请求次数
        3. 长句子按逗号分割，确保流畅度
        """
        if not text or not text.strip():
            return []
        
        # 清理文本
        text = text.strip()
        
        # 首先按句子结束符分割
        sentence_pattern = r'([。！？\?；;])'
        parts = re.split(sentence_pattern, text)
        
        fragments = []
        current_fragment = ""
        
        i = 0
        while i < len(parts):
            part = parts[i].strip() if i < len(parts) else ""
            
            # 添加标点符号
            if i + 1 < len(parts) and parts[i + 1] in "。！？?；;":
                part += parts[i + 1]
                i += 1
            
            if not part:
                i += 1
                continue
            
            # 如果当前片段加上新内容不超过最大长度，合并
            if len(current_fragment) + len(part) <= max_fragment_length:
                current_fragment += part
            else:
                # 保存当前片段
                if current_fragment.strip():
                    fragments.append(current_fragment.strip())
                
                # 如果单句太长，按逗号分割
                if len(part) > max_fragment_length:
                    comma_parts = re.split(r'([，,])', part)
                    current_fragment = ""
                    for cp in comma_parts:
                        if len(current_fragment) + len(cp) <= max_fragment_length:
                            current_fragment += cp
                        else:
                            if current_fragment.strip():
                                fragments.append(current_fragment.strip())
                            current_fragment = cp
                else:
                    current_fragment = part
            
            i += 1
        
        # 添加最后一个片段
        if current_fragment.strip():
            fragments.append(current_fragment.strip())
        
        return fragments
    
    async def synthesize_streaming(self, text: str, voice: str = None):
        """
        流式TTS合成 - 极速响应优化
        优化点：
        1. 更大的文本片段，减少请求次数
        2. 零延迟队列处理
        3. 更快的音频传输
        """
        try:
            # 增大片段长度，减少分割次数
            fragments = self._split_text_to_fragments(text, max_fragment_length=80)
            
            if not fragments:
                logger.warning("TTS: 没有有效的文本片段")
                yield {"type": "tts_end"}
                return
            
            logger.info(f"开始TTS流式合成, 共{len(fragments)}个片段")
            
            # 创建音频队列（更大容量减少阻塞）
            audio_queue = queue.Queue(maxsize=500)
            stop_event = threading.Event()
            
            # 在后台线程中执行TTS合成
            def run_tts():
                try:
                    # 创建TTS回调
                    callback = TTSCallback(audio_queue, stop_event)
                    
                    # 创建SpeechSynthesizer
                    synthesizer = SpeechSynthesizer(
                        model=self.model,
                        voice=voice or self.default_voice,
                        format=AudioFormat.PCM_22050HZ_MONO_16BIT,
                        callback=callback,
                    )
                    
                    # 流式发送文本片段
                    for idx, frag in enumerate(fragments):
                        if frag and frag.strip():
                            if idx == 0:
                                logger.info(f"TTS首片段: {frag[:40]}...")
                            synthesizer.streaming_call(frag)
                    
                    # 发送完成信号
                    synthesizer.streaming_complete()
                    
                    # 最小等待时间
                    import time
                    time.sleep(0.1)
                    
                    logger.info("TTS合成完成")
                    # 放入结束标记
                    try:
                        audio_queue.put_nowait(None)
                    except:
                        pass
                        
                except Exception as e:
                    logger.error(f"TTS合成线程错误: {e}")
                    try:
                        audio_queue.put_nowait(None)
                    except:
                        pass
            
            # 启动TTS线程
            tts_thread = threading.Thread(target=run_tts, daemon=True)
            tts_thread.start()
            
            # 立即发送开始标记，不等待
            yield {"type": "tts_start"}
            
            # 从队列中读取音频数据并发送 - 极速处理
            total_audio_bytes = 0
            chunk_count = 0
            empty_count = 0
            
            while True:
                try:
                    # 减少超时时间，更快响应
                    audio_data = audio_queue.get(timeout=0.05)
                    empty_count = 0
                    
                    if audio_data is None:
                        break
                    
                    audio_base64 = base64.b64encode(audio_data).decode('utf-8')
                    total_audio_bytes += len(audio_data)
                    chunk_count += 1
                    
                    # 只在开始时记录日志
                    if chunk_count <= 2:
                        logger.info(f"发送音频块 {chunk_count}, 大小: {len(audio_data)} bytes")
                    
                    yield {
                        "type": "tts_chunk",
                        "audio": audio_base64,
                        "format": "pcm",
                        "sample_rate": 22050,
                    }
                    
                    # 最小延迟，极速发送
                    await asyncio.sleep(0.001)
                    
                except queue.Empty:
                    empty_count += 1
                    # 如果线程已结束且队列为空，或者连续空队列次数过多
                    if (not tts_thread.is_alive() and audio_queue.empty()) or empty_count > 30:
                        break
                    await asyncio.sleep(0.005)
                    continue
            
            logger.info(f"TTS流式合成完成, 共{chunk_count}个音频块")
            yield {"type": "tts_end"}
            
        except Exception as e:
            logger.error(f"TTS流式合成失败: {e}")
            yield {"type": "tts_error", "error": str(e)}


tts_service = TTSService()
