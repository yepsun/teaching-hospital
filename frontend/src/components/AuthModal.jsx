import { useState } from 'react'
import { User, Lock, IdCard, UserCircle, X, Check } from 'lucide-react'

const API_BASE_URL = 'http://localhost:8001'

const PERSONNEL_OPTIONS = [
  '高年资住院医',
  '博士后',
  '博士',
  '硕士',
  '基地规培生',
  '医学生',
  '主治医',
  '副主任医师',
  '主任医师',
  '其他'
]

function AuthModal({ isOpen, onClose, onLoginSuccess, requireAuth = false }) {
  const [isLoginMode, setIsLoginMode] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })

  // 登录表单
  const [loginStaffId, setLoginStaffId] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  // 注册表单
  const [registerName, setRegisterName] = useState('')
  const [registerStaffId, setRegisterStaffId] = useState('')
  const [registerPersonnel, setRegisterPersonnel] = useState('')
  const [registerPassword, setRegisterPassword] = useState('')
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState('')

  if (!isOpen) return null

  const handleLogin = async (e) => {
    e.preventDefault()
    if (!loginStaffId) {
      setMessage({ type: 'error', text: '请输入工号' })
      return
    }

    setIsLoading(true)
    setMessage({ type: '', text: '' })

    try {
      const response = await fetch(`${API_BASE_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staff_id: loginStaffId,
          password: loginPassword
        })
      })
      const data = await response.json()

      if (data.success && data.user) {
        setMessage({ type: 'success', text: '登录成功！' })
        // 保存用户信息到 localStorage
        localStorage.setItem('user', JSON.stringify(data.user))
        // 先调用onLoginSuccess设置用户状态
        onLoginSuccess(data.user)
        // 立即关闭弹窗
        onClose()
      } else {
        setMessage({ type: 'error', text: data.message || '登录失败' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: '登录失败，请检查网络连接' })
    } finally {
      setIsLoading(false)
    }
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    if (!registerName || !registerStaffId || !registerPersonnel) {
      setMessage({ type: 'error', text: '请填写所有必填项' })
      return
    }
    if (registerPassword !== registerConfirmPassword) {
      setMessage({ type: 'error', text: '两次输入的密码不一致' })
      return
    }

    setIsLoading(true)
    setMessage({ type: '', text: '' })

    try {
      const response = await fetch(`${API_BASE_URL}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: registerName,
          staff_id: registerStaffId,
          personnel: registerPersonnel,
          password: registerPassword
        })
      })
      const data = await response.json()

      if (data.success) {
        setMessage({ type: 'success', text: '注册成功！请登录' })
        // 清空注册表单，切换到登录模式
        setTimeout(() => {
          setRegisterName('')
          setRegisterStaffId('')
          setRegisterPersonnel('')
          setRegisterPassword('')
          setRegisterConfirmPassword('')
          setIsLoginMode(true)
          setMessage({ type: '', text: '' })
        }, 1500)
      } else {
        setMessage({ type: 'error', text: data.message || '注册失败' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: '注册失败，请检查网络连接' })
    } finally {
      setIsLoading(false)
    }
  }

  const switchMode = () => {
    setIsLoginMode(!isLoginMode)
    setMessage({ type: '', text: '' })
  }

  return (
    <div className="toon-overlay">
      <div className="toon-dialog" style={{ maxWidth: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h3 style={{ margin: 0 }}>{isLoginMode ? '用户登录' : '用户注册'}</h3>
          {!requireAuth && (
            <button
              onClick={onClose}
              style={{
                background: 'none', border: '2px solid var(--toon-border)',
                borderRadius: '50%', width: 32, height: 32,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', color: 'var(--toon-text)',
                boxShadow: 'var(--toon-shadow-sm)',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {isLoginMode ? (
          <form onSubmit={handleLogin}>
            <div className="toon-form-group">
              <label><IdCard size={16} /> 工号</label>
              <input type="text" className="toon-input" value={loginStaffId}
                onChange={(e) => setLoginStaffId(e.target.value)}
                placeholder="请输入工号" disabled={isLoading} />
            </div>
            <div className="toon-form-group">
              <label><Lock size={16} /> 密码</label>
              <input type="password" className="toon-input" value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="请输入密码（可为空）" disabled={isLoading} />
            </div>
            <button type="submit" className="toon-btn toon-btn-primary" disabled={isLoading}
              style={{ width: '100%', justifyContent: 'center', padding: '12px', fontSize: 16 }}>
              {isLoading ? '登录中...' : '登录'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister}>
            <div className="toon-form-group">
              <label><User size={16} /> 姓名</label>
              <input type="text" className="toon-input" value={registerName}
                onChange={(e) => setRegisterName(e.target.value)}
                placeholder="请输入姓名" disabled={isLoading} />
            </div>
            <div className="toon-form-group">
              <label><IdCard size={16} /> 工号</label>
              <input type="text" className="toon-input" value={registerStaffId}
                onChange={(e) => setRegisterStaffId(e.target.value)}
                placeholder="请输入工号" disabled={isLoading} />
            </div>
            <div className="toon-form-group">
              <label><UserCircle size={16} /> 身份</label>
              <select className="toon-select" value={registerPersonnel}
                onChange={(e) => setRegisterPersonnel(e.target.value)} disabled={isLoading}>
                <option value="">请选择身份</option>
                {PERSONNEL_OPTIONS.map(option => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </div>
            <div className="toon-form-group">
              <label><Lock size={16} /> 密码</label>
              <input type="password" className="toon-input" value={registerPassword}
                onChange={(e) => setRegisterPassword(e.target.value)}
                placeholder="请输入密码（可为空）" disabled={isLoading} />
            </div>
            <div className="toon-form-group">
              <label><Check size={16} /> 确认密码</label>
              <input type="password" className="toon-input" value={registerConfirmPassword}
                onChange={(e) => setRegisterConfirmPassword(e.target.value)}
                placeholder="请再次输入密码" disabled={isLoading} />
            </div>
            <button type="submit" className="toon-btn toon-btn-accent" disabled={isLoading}
              style={{ width: '100%', justifyContent: 'center', padding: '12px', fontSize: 16 }}>
              {isLoading ? '注册中...' : '注册'}
            </button>
          </form>
        )}

        {message.text && (
          <div style={{
            marginTop: 12, padding: '10px 14px', borderRadius: 'var(--toon-radius)',
            border: '3px solid var(--toon-border)',
            background: message.type === 'success' ? '#d4edda' : '#f8d7da',
            color: message.type === 'success' ? '#155724' : '#721c24',
            fontWeight: 700, fontSize: 13, fontFamily: 'var(--toon-font)',
            boxShadow: 'var(--toon-shadow-sm)',
          }}>
            {message.text}
          </div>
        )}

        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13, fontWeight: 600, color: 'var(--toon-text-light)' }}>
          {isLoginMode ? (
            <>首次使用？ <button onClick={switchMode}
              style={{ background: 'none', border: 'none', color: 'var(--toon-primary)', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'var(--toon-font)' }}>
              立即注册</button></>
          ) : (
            <>已有账号？ <button onClick={switchMode}
              style={{ background: 'none', border: 'none', color: 'var(--toon-primary)', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'var(--toon-font)' }}>
              立即登录</button></>
          )}
        </div>
      </div>
    </div>
  )
}

export default AuthModal
