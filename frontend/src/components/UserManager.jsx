import { useState, useEffect } from 'react'
import { Save, X, FileText, User, Briefcase, Shield, Lock, Trash2, ArrowLeft } from 'lucide-react'

const API_BASE_URL = 'http://localhost:8001'

const PERSONNEL_OPTIONS = ['高年资住院医', '博士后', '博士', '硕士', '基地规培生', '医学生', '主治医', '副主任医师', '主任医师', '其他']

function UserManager({ user, onBack }) {
  const [users, setUsers] = useState([])
  const [selectedUser, setSelectedUser] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [showClearModal, setShowClearModal] = useState(false)
  const [clearTarget, setClearTarget] = useState({ outpatient: true, emergency: true })
  const [message, setMessage] = useState({ type: '', text: '' })

  const [isNewUser, setIsNewUser] = useState(false)
  const [formData, setFormData] = useState({
    id: '', name: '', staff_id: '', personnel: '', password: '',
    auth_outpatient: 'yes', auth_emergency: 'yes', auth_ward: 'yes', auth_exam: 'yes',
    auth_VSP_edit: 'no', auth_outpatient_edit: 'no', auth_emergency_edit: 'no', auth_exam_edit: 'no', auth_ward_edit: 'no', auth_administrator: 'no'
  })

  useEffect(() => { fetchUsers() }, [])

  const fetchUsers = async () => {
    try { setLoading(true); const r = await fetch(`${API_BASE_URL}/api/users`); const d = await r.json(); setUsers(d.users || []) }
    catch (e) { showMessage('error', '获取用户列表失败') } finally { setLoading(false) }
  }

  const fetchUserDetail = async (userId) => {
    try {
      setLoading(true); const r = await fetch(`${API_BASE_URL}/api/users/${userId}`); const d = await r.json()
      if (d.success && d.user) {
        setSelectedUser(d.user)
        setFormData({
          id: d.user.id, name: d.user.name || '', staff_id: d.user.staff_id || '',
          personnel: d.user.personnel || '', password: d.user.password || '',
          auth_outpatient: d.user.auth_outpatient || 'yes', auth_emergency: d.user.auth_emergency || 'yes', auth_ward: d.user.auth_ward || 'yes',
          auth_exam: d.user.auth_exam || 'yes', auth_VSP_edit: d.user.auth_VSP_edit || 'no', auth_outpatient_edit: d.user.auth_outpatient_edit || 'no', auth_emergency_edit: d.user.auth_emergency_edit || 'no',
          auth_exam_edit: d.user.auth_exam_edit || 'no', auth_ward_edit: d.user.auth_ward_edit || 'no',
          auth_administrator: d.user.auth_administrator || 'no'
        })
      } else { showMessage('error', d.message || '获取用户详情失败') }
    } catch (e) { showMessage('error', '获取用户详情失败') } finally { setLoading(false) }
  }

  const handleSave = async () => {
    try {
      if (isNewUser && (!formData.name || !formData.staff_id || !formData.password)) {
        showMessage('error', '姓名、工号和密码为必填项')
        return
      }
      setSaving(true)
      if (isNewUser) {
        const r = await fetch(`${API_BASE_URL}/api/register`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: formData.name, staff_id: formData.staff_id, personnel: formData.personnel, password: formData.password })
        })
        const d = await r.json()
        if (d.success) {
          showMessage('success', '添加成功')
          setIsNewUser(false)
          await fetchUsers()
          // Find the new user by staff_id and load details
          const updated = await fetch(`${API_BASE_URL}/api/users`).then(r => r.json())
          const newUser = (updated.users || []).find(u => u.staff_id === formData.staff_id)
          if (newUser) fetchUserDetail(newUser.id)
        } else {
          showMessage('error', d.message || '添加失败')
        }
      } else {
        const r = await fetch(`${API_BASE_URL}/api/users/${formData.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formData) })
        const d = await r.json()
        if (d.success) { showMessage('success', '保存成功'); fetchUsers() } else showMessage('error', d.message || '保存失败')
      }
    } catch (e) { showMessage('error', '保存失败') } finally { setSaving(false) }
  }

  const handleClearRecords = () => {
    if (!selectedUser) return
    setClearTarget({ outpatient: true, emergency: true })
    setShowClearModal(true)
  }

  const handleConfirmClear = async () => {
    if (!selectedUser) return
    if (!clearTarget.outpatient && !clearTarget.emergency) {
      showMessage('error', '请至少选择一项清除对象')
      return
    }
    setShowClearModal(false)
    try {
      setClearing(true)
      const r = await fetch(`${API_BASE_URL}/api/users/${selectedUser.id}/clear-records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clear_outpatient: clearTarget.outpatient,
          clear_emergency: clearTarget.emergency,
        }),
      })
      const d = await r.json()
      if (d.success) {
        // 清除前端 localStorage 中该用户的所有缓存
        const keysToRemove = []
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)
          if (key && key.startsWith('vsp_')) {
            keysToRemove.push(key)
          }
        }
        keysToRemove.forEach(key => localStorage.removeItem(key))
        showMessage('success', d.message || '已清除该用户的专科使用记录')
      } else {
        showMessage('error', d.message || '清除失败')
      }
    } catch (e) {
      showMessage('error', '清除失败')
    } finally {
      setClearing(false)
    }
  }

  const showMessage = (type, text) => { setMessage({ type, text }); setTimeout(() => setMessage({ type: '', text: '' }), 3000) }

  const truncateText = (text, maxLength = 20) => { if (!text) return '-'; return text.length <= maxLength ? text : text.substring(0, maxLength) + '...' }

  const handleUserClick = (userItem) => { setIsNewUser(false); fetchUserDetail(userItem.id) }
  const handleAddUser = () => {
    setSelectedUser({ id: 'new' })
    setIsNewUser(true)
    setFormData({ id: '', name: '', staff_id: '', personnel: '', password: '', auth_outpatient: 'yes', auth_emergency: 'yes', auth_ward: 'yes', auth_exam: 'yes', auth_VSP_edit: 'no', auth_outpatient_edit: 'no', auth_emergency_edit: 'no', auth_exam_edit: 'no', auth_ward_edit: 'no', auth_administrator: 'no' })
  }
  const handleCloseDetail = () => { setSelectedUser(null); setIsNewUser(false); setFormData({ id: '', name: '', staff_id: '', personnel: '', password: '', auth_outpatient: 'yes', auth_emergency: 'yes', auth_ward: 'yes', auth_exam: 'yes', auth_VSP_edit: 'no', auth_outpatient_edit: 'no', auth_emergency_edit: 'no', auth_exam_edit: 'no', auth_ward_edit: 'no', auth_administrator: 'no' }) }
  const handleInputChange = (field, value) => { setFormData(prev => ({ ...prev, [field]: value })) }

  const panelStyle = { background: '#fff', border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)', boxShadow: 'var(--toon-shadow-sm)' }
  const thStyle = { padding: '8px 8px', textAlign: 'left', fontWeight: 800, fontSize: 11, color: 'var(--toon-text-light)', textTransform: 'uppercase' }
  const tdStyle = { padding: '6px 8px', fontWeight: 600, fontSize: 12, color: 'var(--toon-text)' }

  return (
    <div style={{ fontFamily: 'var(--toon-font)', padding: 24 }}>
      {message.text && (
        <div style={{ marginBottom: 16, padding: '10px 16px', borderRadius: 'var(--toon-radius)', border: '3px solid var(--toon-border)', fontWeight: 700, fontSize: 14, background: message.type === 'success' ? '#d4edda' : '#f8d7da', color: message.type === 'success' ? '#155724' : '#721c24', boxShadow: 'var(--toon-shadow-sm)' }}>
          {message.text}
        </div>
      )}

      {onBack && (
        <div style={{ marginBottom: 16 }}>
          <button className="toon-btn toon-btn-ghost" onClick={onBack}>
            <ArrowLeft size={16} />
            返回首页
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: selectedUser ? '1fr 1fr' : '1fr', gap: 24, alignItems: 'start' }}>
        {/* Users table */}
        <div style={{ ...panelStyle, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>用户列表</h3>
            <button className="toon-btn toon-btn-primary" onClick={handleAddUser} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><User size={16} />添加用户</button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ background: 'var(--toon-bg)', borderBottom: '2px solid var(--toon-border)' }}><th style={thStyle}>ID</th><th style={thStyle}>姓名</th><th style={thStyle}>工号</th><th style={thStyle}>身份</th><th style={thStyle}>门诊</th><th style={thStyle}>急诊</th><th style={thStyle}>Game</th><th style={thStyle}>Exam</th><th style={thStyle}>V_E</th><th style={thStyle}>O_E</th><th style={thStyle}>Em_E</th><th style={thStyle}>E_E</th><th style={thStyle}>G_E</th><th style={thStyle}>Adm</th></tr></thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id} style={{ borderBottom: '1px solid #f0f0f0', background: selectedUser?.id === u.id ? 'var(--toon-accent)' : '#fff' }}>
                    <td style={tdStyle}><button onClick={() => handleUserClick(u)} style={{ background: 'none', border: 'none', color: 'var(--toon-primary)', fontWeight: 800, cursor: 'pointer', fontFamily: 'var(--toon-font)', fontSize: 12, textDecoration: 'underline' }}>{u.id}</button></td>
                    <td style={tdStyle}>{truncateText(u.name, 8)}</td>
                    <td style={tdStyle}>{truncateText(u.staff_id, 10)}</td>
                    <td style={tdStyle}>{truncateText(u.personnel, 8)}</td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_outpatient === 'yes' ? '#d4edda' : '#f8d7da', color: u.auth_outpatient === 'yes' ? '#155724' : '#721c24' }}>{u.auth_outpatient}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_emergency === 'yes' ? '#d4edda' : '#f8d7da', color: u.auth_emergency === 'yes' ? '#155724' : '#721c24' }}>{u.auth_emergency}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_ward === 'yes' ? '#d4edda' : '#f8d7da', color: u.auth_ward === 'yes' ? '#155724' : '#721c24' }}>{u.auth_ward}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_exam === 'yes' ? '#d4edda' : '#f8d7da', color: u.auth_exam === 'yes' ? '#155724' : '#721c24' }}>{u.auth_exam}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_VSP_edit === 'yes' ? '#cce5ff' : '#f8d7da', color: u.auth_VSP_edit === 'yes' ? '#004085' : '#721c24' }}>{u.auth_VSP_edit}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_outpatient_edit === 'yes' ? '#cce5ff' : '#f8d7da', color: u.auth_outpatient_edit === 'yes' ? '#004085' : '#721c24' }}>{u.auth_outpatient_edit}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_emergency_edit === 'yes' ? '#cce5ff' : '#f8d7da', color: u.auth_emergency_edit === 'yes' ? '#004085' : '#721c24' }}>{u.auth_emergency_edit}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_exam_edit === 'yes' ? '#cce5ff' : '#f8d7da', color: u.auth_exam_edit === 'yes' ? '#004085' : '#721c24' }}>{u.auth_exam_edit}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_ward_edit === 'yes' ? '#cce5ff' : '#f8d7da', color: u.auth_ward_edit === 'yes' ? '#004085' : '#721c24' }}>{u.auth_ward_edit}</span></td>
                    <td style={tdStyle}><span style={{ padding: '2px 6px', borderRadius: 8, fontSize: 10, fontWeight: 700, background: u.auth_administrator === 'yes' ? '#fff3cd' : '#f8d7da', color: u.auth_administrator === 'yes' ? '#856404' : '#721c24' }}>{u.auth_administrator}</span></td>
                  </tr>
                ))}
                {users.length === 0 && <tr><td colSpan={14} style={{ ...tdStyle, textAlign: 'center', padding: 20, color: 'var(--toon-text-light)' }}>{loading ? '加载中...' : '暂无数据'}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        {/* User detail panel */}
        {selectedUser && (
          <div style={{ ...panelStyle, overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}><User size={18} />{isNewUser ? '添加用户' : `用户详情 (ID: ${selectedUser.id})`}</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="toon-btn toon-btn-primary" onClick={handleSave} disabled={saving} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><Save size={16} />{saving ? '保存中...' : (isNewUser ? '确认添加' : '保存修改')}</button>
                {!isNewUser && <button className="toon-btn toon-btn-danger" onClick={handleClearRecords} disabled={clearing} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><Trash2 size={16} />{clearing ? '清除中...' : '清除专科记录'}</button>}
                <button className="toon-btn toon-btn-ghost" onClick={handleCloseDetail} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><X size={16} />退出</button>
              </div>
            </div>
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="toon-form-group"><label><User size={14} /> 姓名</label><input type="text" className="toon-input" value={formData.name} onChange={(e) => handleInputChange('name', e.target.value)} /></div>
                <div className="toon-form-group"><label><Briefcase size={14} /> 工号</label><input type="text" className="toon-input" value={formData.staff_id} onChange={(e) => handleInputChange('staff_id', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="toon-form-group"><label><Shield size={14} /> 身份</label>
                  <select className="toon-select" value={formData.personnel} onChange={(e) => handleInputChange('personnel', e.target.value)}>
                    <option value="">请选择身份</option>
                    {PERSONNEL_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                  </select>
                </div>
                <div className="toon-form-group"><label><Lock size={14} /> 密码</label><input type="text" className="toon-input" value={formData.password} onChange={(e) => handleInputChange('password', e.target.value)} placeholder={isNewUser ? '请输入密码' : '留空则不修改'} /></div>
              </div>

              <div style={{ borderTop: '2px solid var(--toon-border)', paddingTop: 12, marginTop: 4 }}>
                <h4 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 800, color: 'var(--toon-text-light)', textTransform: 'uppercase', letterSpacing: 1 }}>访问权限</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                  {[
                    { key: 'auth_outpatient', label: '门诊访问' }, { key: 'auth_emergency', label: '急诊访问' }, { key: 'auth_ward', label: '病房访问' }, { key: 'auth_exam', label: 'Exam访问' },
                    { key: 'auth_VSP_edit', label: '病例编辑' }, { key: 'auth_outpatient_edit', label: '门诊病例编辑' }, { key: 'auth_emergency_edit', label: '急诊病例编辑' }, { key: 'auth_exam_edit', label: 'Exam编辑' }, { key: 'auth_ward_edit', label: '病房编辑' },
                  ].map(({ key, label }) => (
                    <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--toon-text-light)' }}>{label}</label>
                      <select className="toon-select" value={formData[key]} onChange={(e) => handleInputChange(key, e.target.value)} style={{ padding: '6px 10px', fontSize: 12 }}>
                        <option value="yes">yes</option><option value="no">no</option>
                      </select>
                    </div>
                  ))}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--toon-text-light)' }}>管理员</label>
                    <select className="toon-select" value={formData.auth_administrator} onChange={(e) => handleInputChange('auth_administrator', e.target.value)} style={{ padding: '6px 10px', fontSize: 12 }}>
                      <option value="yes">yes</option><option value="no">no</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clear Records Modal */}
      {showClearModal && selectedUser && (
        <div className="toon-modal-overlay" onClick={() => setShowClearModal(false)}>
          <div className="toon-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420, width: '90vw' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontFamily: 'var(--toon-font-display)', fontWeight: 800, color: 'var(--toon-text)' }}>
                清除专科记录
              </h3>
              <button onClick={() => setShowClearModal(false)} style={{ width: 32, height: 32, borderRadius: '50%', border: '2px solid var(--toon-border)', background: '#f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>

            <p style={{ margin: '0 0 14px', fontSize: 13, fontWeight: 700, color: 'var(--toon-text-light)', lineHeight: 1.5 }}>
              请选择要清除的记录类型（可多选）。此操作不可恢复！
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
              {[
                { key: 'outpatient', label: '门诊记录', desc: '包括门诊周进度、生成病例、会话、病历、评估' },
                { key: 'emergency', label: '急诊记录', desc: '包括急诊会话、病历、评估' },
              ].map(({ key, label, desc }) => (
                <label
                  key={key}
                  htmlFor={`clear-${key}`}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 10,
                    padding: 12, borderRadius: 'var(--toon-radius)',
                    border: `3px solid ${clearTarget[key] ? 'var(--toon-primary)' : 'var(--toon-border)'}`,
                    background: clearTarget[key] ? '#eff6ff' : '#fff',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    id={`clear-${key}`}
                    type="checkbox"
                    checked={clearTarget[key]}
                    onChange={() => setClearTarget(prev => ({ ...prev, [key]: !prev[key] }))}
                    style={{ marginTop: 2, width: 18, height: 18, accentColor: 'var(--toon-primary)', cursor: 'pointer' }}
                  />
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--toon-text)' }}>{label}</div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--toon-text-light)', marginTop: 2 }}>{desc}</div>
                  </div>
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="toon-btn toon-btn-ghost" onClick={() => setShowClearModal(false)}>
                取消
              </button>
              <button
                className="toon-btn toon-btn-danger"
                disabled={clearing || (!clearTarget.outpatient && !clearTarget.emergency)}
                onClick={handleConfirmClear}
              >
                {clearing ? '清除中...' : '确认清除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default UserManager
