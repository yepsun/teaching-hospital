import { useState, useEffect } from 'react'
import { Save, X, Plus, FileText, Stethoscope, Mic, Key, Building } from 'lucide-react'

const API_BASE_URL = 'http://localhost:8001'

function VSPEditor({ user }) {
  const [cases, setCases] = useState([])
  const [selectedCase, setSelectedCase] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })

  const [formData, setFormData] = useState({
    id: '', case: '', disease: '', avatar: '', key_info: '',
    voice: '', fixed_prompt: '', fixed_scoring: '', department: 'outpatient'
  })

  useEffect(() => { fetchCases() }, [])

  const fetchCases = async () => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/vsp-cases`)
      const data = await response.json()
      setCases(data.cases || [])
    } catch (error) { showMessage('error', '获取病例列表失败') }
    finally { setLoading(false) }
  }

  const fetchCaseDetail = async (caseId) => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/vsp-cases/${caseId}`)
      const data = await response.json()
      if (data.success && data.case) {
        setSelectedCase(data.case)
        setFormData({
          id: data.case.id, case: data.case.case || '', disease: data.case.disease || '',
          avatar: data.case.avatar || '', key_info: data.case.key_info || '',
          voice: data.case.voice || 'longxiaoxia_v2', fixed_prompt: data.case.fixed_prompt || '',
          fixed_scoring: data.case.fixed_scoring || '', department: data.case.department || 'outpatient'
        })
      } else { showMessage('error', data.message || '获取病例详情失败') }
    } catch (error) { showMessage('error', '获取病例详情失败') }
    finally { setLoading(false) }
  }

  const handleSave = async () => {
    try {
      setSaving(true)
      const response = await fetch(`${API_BASE_URL}/api/vsp-cases/${formData.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formData)
      })
      const data = await response.json()
      if (data.success) { showMessage('success', '保存成功'); fetchCases() }
      else { showMessage('error', data.message || '保存失败') }
    } catch (error) { showMessage('error', '保存失败') }
    finally { setSaving(false) }
  }

  const showMessage = (type, text) => {
    setMessage({ type, text })
    setTimeout(() => setMessage({ type: '', text: '' }), 3000)
  }

  const truncateText = (text, maxLength = 50) => {
    if (!text) return '-'
    if (text.length <= maxLength) return text
    return text.substring(0, maxLength) + '...'
  }

  const handleCaseClick = (caseItem) => { fetchCaseDetail(caseItem.id) }

  const handleCloseDetail = () => {
    setSelectedCase(null)
    setFormData({ id: '', case: '', disease: '', avatar: '', key_info: '', voice: '', fixed_prompt: '', fixed_scoring: '', department: 'outpatient' })
  }

  const handleInputChange = (field, value) => { setFormData(prev => ({ ...prev, [field]: value })) }

  const handleAddNew = () => {
    const newCase = { id: 'new', case: '', disease: '', avatar: '', key_info: '', voice: 'longxiaoxia_v2', fixed_prompt: '', fixed_scoring: '', department: 'outpatient' }
    setSelectedCase(newCase); setFormData(newCase)
  }

  const handleCreate = async () => {
    try {
      setSaving(true)
      const response = await fetch(`${API_BASE_URL}/api/vsp-cases`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ case: formData.case, disease: formData.disease, key_info: formData.key_info, voice: formData.voice, department: formData.department || 'outpatient' })
      })
      const data = await response.json()
      if (data.success) { showMessage('success', '创建成功'); fetchCases(); setSelectedCase(null) }
      else { showMessage('error', data.message || '创建失败') }
    } catch (error) { showMessage('error', '创建失败') }
    finally { setSaving(false) }
  }

  const isNewCase = selectedCase?.id === 'new'

  const panelStyle = {
    background: '#fff', border: '3px solid var(--toon-border)',
    borderRadius: 'var(--toon-radius)', boxShadow: 'var(--toon-shadow-sm)',
  }

  return (
    <div style={{ fontFamily: 'var(--toon-font)', padding: 24 }}>
      {message.text && (
        <div style={{
          marginBottom: 16, padding: '10px 16px', borderRadius: 'var(--toon-radius)',
          border: '3px solid var(--toon-border)', fontWeight: 700, fontSize: 14,
          background: message.type === 'success' ? '#d4edda' : '#f8d7da',
          color: message.type === 'success' ? '#155724' : '#721c24',
          boxShadow: 'var(--toon-shadow-sm)',
        }}>
          {message.text}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: selectedCase ? '1fr 1fr' : '1fr', gap: 24, alignItems: 'start' }}>
        {/* Table */}
        <div style={{ ...panelStyle, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>VSP病例列表</h3>
            <button onClick={handleAddNew} style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px',
              border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)',
              background: 'var(--toon-primary)', color: '#fff', fontWeight: 800, fontSize: 13,
              cursor: 'pointer', boxShadow: 'var(--toon-shadow-sm)', fontFamily: 'var(--toon-font)',
            }}>
              <Plus size={16} /> 新增
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: 'var(--toon-bg)', borderBottom: '2px solid var(--toon-border)' }}>
                  <th style={thStyle}>ID</th><th style={thStyle}>病例</th><th style={thStyle}>疾病</th>
                  <th style={thStyle}>头像</th><th style={thStyle}>关键信息</th><th style={thStyle}>语音</th><th style={thStyle}>科室</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((caseItem) => (
                  <tr key={caseItem.id} style={{
                    borderBottom: '1px solid #f0f0f0',
                    background: selectedCase?.id === caseItem.id ? 'var(--toon-accent)' : '#fff',
                  }}>
                    <td style={tdStyle}>
                      <button onClick={() => handleCaseClick(caseItem)} style={{
                        background: 'none', border: 'none', color: 'var(--toon-primary)',
                        fontWeight: 800, cursor: 'pointer', fontSize: 13, fontFamily: 'var(--toon-font)',
                        textDecoration: 'underline',
                      }}>{caseItem.id}</button>
                    </td>
                    <td style={tdStyle} title={caseItem.case}>{truncateText(caseItem.case, 30)}</td>
                    <td style={tdStyle} title={caseItem.disease}>{truncateText(caseItem.disease, 20)}</td>
                    <td style={tdStyle}>
                      {caseItem.avatar ? (
                        <img src={`data:image/jpeg;base64,${caseItem.avatar}`} alt="" style={{ width: 36, height: 36, borderRadius: '50%', border: '2px solid var(--toon-border)', objectFit: 'cover' }} />
                      ) : <span style={{ color: 'var(--toon-text-light)', fontSize: 12 }}>无</span>}
                    </td>
                    <td style={tdStyle} title={caseItem.key_info}>{truncateText(caseItem.key_info, 40)}</td>
                    <td style={tdStyle}>{caseItem.voice}</td>
                    <td style={tdStyle}>{caseItem.department === 'emergency' ? '急诊' : '门诊'}</td>
                  </tr>
                ))}
                {cases.length === 0 && (
                  <tr><td colSpan={7} style={{ ...tdStyle, textAlign: 'center', color: 'var(--toon-text-light)' }}>{loading ? '加载中...' : '暂无数据'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detail panel */}
        {selectedCase && (
          <div style={{ ...panelStyle, overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={18} />{isNewCase ? '新增病例' : `病例详情 (ID: ${selectedCase.id})`}
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="toon-btn toon-btn-primary" onClick={isNewCase ? handleCreate : handleSave} disabled={saving} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}>
                  <Save size={16} />{saving ? (isNewCase ? '创建中...' : '保存中...') : (isNewCase ? '创建' : '保存修改')}
                </button>
                <button className="toon-btn toon-btn-ghost" onClick={handleCloseDetail} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}>
                  <X size={16} />退出
                </button>
              </div>
            </div>
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="toon-form-group">
                  <label><Stethoscope size={14} /> 疾病</label>
                  <input type="text" className="toon-input" value={formData.disease} onChange={(e) => handleInputChange('disease', e.target.value)} placeholder="请输入疾病名称" />
                </div>
                <div className="toon-form-group">
                  <label><Mic size={14} /> 语音</label>
                  <input type="text" className="toon-input" value={formData.voice} onChange={(e) => handleInputChange('voice', e.target.value)} placeholder="请输入语音模型" />
                </div>
              </div>
              <div className="toon-form-group">
                <label><Building size={14} /> 科室</label>
                <select className="toon-select" value={formData.department} onChange={(e) => handleInputChange('department', e.target.value)}>
                  <option value="outpatient">门诊</option>
                  <option value="emergency">急诊</option>
                </select>
              </div>
              <div className="toon-form-group">
                <label><FileText size={14} /> 病例内容</label>
                <textarea className="toon-input" value={formData.case} onChange={(e) => handleInputChange('case', e.target.value)} placeholder="请输入病例内容" rows={8} style={{ resize: 'vertical' }} />
              </div>
              <div className="toon-form-group">
                <label><Key size={14} /> 关键信息</label>
                <textarea className="toon-input" value={formData.key_info} onChange={(e) => handleInputChange('key_info', e.target.value)} placeholder="请输入关键信息" rows={8} style={{ resize: 'vertical' }} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const thStyle = {
  padding: '10px 12px', textAlign: 'left', fontWeight: 800, fontSize: 12,
  color: 'var(--toon-text-light)', textTransform: 'uppercase', letterSpacing: 0.5,
}

const tdStyle = {
  padding: '8px 12px', fontWeight: 600, color: 'var(--toon-text)',
  maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
}

export default VSPEditor
