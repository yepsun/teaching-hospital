import { useState, useEffect } from 'react'
import { User, Check, X } from 'lucide-react'

function NameInput({ name, setName, validateName, isNameValid, disabled, label = "用户姓名：", placeholder = "请输入使用者姓名" }) {
  const [isValidating, setIsValidating] = useState(false)
  const [hasValidated, setHasValidated] = useState(false)

  useEffect(() => {
    const timeoutId = setTimeout(async () => {
      if (name) {
        setIsValidating(true)
        await validateName(name)
        setIsValidating(false)
        setHasValidated(true)
      } else {
        setHasValidated(false)
      }
    }, 500)
    return () => clearTimeout(timeoutId)
  }, [name])

  const effectiveIsValid = isNameValid

  return (
    <div style={{ marginBottom: 12 }}>
      <label className="toon-section-label">
        <User size={18} />
        {label}
      </label>
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className="toon-input"
          style={{
            borderColor: hasValidated ? (effectiveIsValid ? 'var(--toon-success)' : 'var(--toon-secondary)') : undefined,
            paddingRight: 40,
          }}
        />
        {hasValidated && !isValidating && (
          <span style={{
            position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
            color: effectiveIsValid ? 'var(--toon-success)' : 'var(--toon-secondary)',
          }}>
            {effectiveIsValid ? <Check size={18} /> : <X size={18} />}
          </span>
        )}
        {isValidating && (
          <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 12, fontWeight: 700, color: 'var(--toon-text-light)' }}>
            验证中...
          </span>
        )}
      </div>
      {hasValidated && !effectiveIsValid && name && (
        <span style={{ display: 'block', marginTop: 4, fontSize: 12, fontWeight: 700, color: 'var(--toon-secondary)', fontFamily: 'var(--toon-font)' }}>
          姓名不在数据库中
        </span>
      )}
    </div>
  )
}

export default NameInput
