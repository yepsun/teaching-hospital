import { useState, useRef } from 'react'
import { Send } from 'lucide-react'

function ChatInterface({ onSendMessage, disabled, placeholder }) {
  const [message, setMessage] = useState('')
  const textareaRef = useRef(null)

  const handleSubmit = () => {
    if (!message.trim() || disabled) return

    onSendMessage(message.trim())
    setMessage('')

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const handleInput = (e) => {
    const target = e.target
    target.style.height = 'auto'
    target.style.height = target.scrollHeight + 'px'
  }

  return (
    <div>
      <label className="toon-section-label">
        <Send size={18} />
        输入区（与患者对话）
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <textarea
          ref={textareaRef}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={handleKeyDown}
          onInput={handleInput}
          placeholder={placeholder}
          disabled={disabled}
          className="toon-input"
          rows={1}
          style={{ resize: 'none', flex: 1 }}
        />
        <button
          onClick={handleSubmit}
          disabled={disabled || !message.trim()}
          className="toon-btn toon-btn-primary"
          style={{ padding: '10px 16px' }}
        >
          <Send size={18} />
          发送
        </button>
      </div>
    </div>
  )
}

export default ChatInterface
