import { useState, useEffect } from 'react'
import { Save, X, Plus, FileText, Stethoscope, Mic } from 'lucide-react'

const API_BASE_URL = 'http://localhost:8001'

function ExamEditor({ user }) {
  const [cases, setCases] = useState([])
  const [selectedCase, setSelectedCase] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })

  const [formData, setFormData] = useState({ id: '', case: '', disease: '', voice: '' })

  useEffect(() => { fetchCases() }, [])

  const fetchCases = async () => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/exam-cases`)
      const data = await response.json(); setCases(data.cases || [])
    } catch (error) { showMessage('error', '获取Exam列表失败') }
    finally { setLoading(false) }
  }

  const fetchCaseDetail = async (caseId) => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/exam-cases/${caseId}`)
      const data = await response.json()
      if (data.success && data.case) {
        setSelectedCase(data.case)
        setFormData({ id: data.case.id, case: data.case.case || '', disease: data.case.disease || '', voice: data.case.voice || 'longxiaoxia_v2' })
      } else { showMessage('error', data.message || '获取详情失败') }
    } catch (error) { showMessage('error', '获取详情失败') }
    finally { setLoading(false) }
  }

  const handleSave = async () => {
    try {
      setSaving(true)
      const response = await fetch(`${API_BASE_URL}/api/exam-cases/${formData.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formData)
      })
      const data = await response.json()
      if (data.success) { showMessage('success', '保存成功'); fetchCases() }
      else { showMessage('error', data.message || '保存失败') }
    } catch (error) { showMessage('error', '保存失败') }
    finally { setSaving(false) }
  }

  const showMessage = (type, text) => { setMessage({ type, text }); setTimeout(() => setMessage({ type: '', text: '' }), 3000) }

  const truncateText = (text, maxLength = 50) => {
    if (!text) return '-'
    if (text.length <= maxLength) return text
    return text.substring(0, maxLength) + '...'
  }

  const handleCaseClick = (caseItem) => { fetchCaseDetail(caseItem.id) }
  const handleCloseDetail = () => { setSelectedCase(null); setFormData({ id: '', case: '', disease: '', voice: '' }) }
  const handleInputChange = (field, value) => { setFormData(prev => ({ ...prev, [field]: value })) }

  const handleAddNew = () => {
    const newCase = { id: 'new', case: '', disease: '', voice: 'longxiaoxia_v2' }
    setSelectedCase(newCase); setFormData(newCase)
  }

  const handleCreate = async () => {
    try {
      setSaving(true)
      const response = await fetch(`${API_BASE_URL}/api/exam-cases`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ case: formData.case, disease: formData.disease, voice: formData.voice })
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
        }}>{message.text}</div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: selectedCase ? '1fr 1fr' : '1fr', gap: 24, alignItems: 'start' }}>
        <div style={{ ...panelStyle, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Exam病例列表</h3>
            <button onClick={handleAddNew} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)', background: 'var(--toon-primary)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', boxShadow: 'var(--toon-shadow-sm)', fontFamily: 'var(--toon-font)' }}>
              <Plus size={16} /> 新增
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: 'var(--toon-bg)', borderBottom: '2px solid var(--toon-border)' }}>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 800, fontSize: 12, color: 'var(--toon-text-light)', textTransform: 'uppercase' }}>ID</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 800, fontSize: 12, color: 'var(--toon-text-light)', textTransform: 'uppercase' }}>病例</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 800, fontSize: 12, color: 'var(--toon-text-light)', textTransform: 'uppercase' }}>疾病</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 800, fontSize: 12, color: 'var(--toon-text-light)', textTransform: 'uppercase' }}>语音</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((caseItem) => (
                  <tr key={caseItem.id} style={{ borderBottom: '1px solid #f0f0f0', background: selectedCase?.id === caseItem.id ? 'var(--toon-accent)' : '#fff' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>
                      <button onClick={() => handleCaseClick(caseItem)} style={{ background: 'none', border: 'none', color: 'var(--toon-primary)', fontWeight: 800, cursor: 'pointer', fontSize: 13, fontFamily: 'var(--toon-font)', textDecoration: 'underline' }}>{caseItem.id}</button>
                    </td>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--toon-text)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={caseItem.case}>{truncateText(caseItem.case, 40)}</td>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--toon-text)' }} title={caseItem.disease}>{truncateText(caseItem.disease, 20)}</td>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--toon-text)' }}>{caseItem.voice}</td>
                  </tr>
                ))}
                {cases.length === 0 && (
                  <tr><td colSpan={4} style={{ padding: '20px', textAlign: 'center', color: 'var(--toon-text-light)', fontWeight: 600 }}>{loading ? '加载中...' : '暂无数据'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {selectedCase && (
          <div style={{ ...panelStyle, overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}><FileText size={18} />{isNewCase ? '新增病例' : `病例详情 (ID: ${selectedCase.id})`}</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="toon-btn toon-btn-primary" onClick={isNewCase ? handleCreate : handleSave} disabled={saving} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><Save size={16} />{saving ? (isNewCase ? '创建中...' : '保存中...') : (isNewCase ? '创建' : '保存修改')}</button>
                <button className="toon-btn toon-btn-ghost" onClick={handleCloseDetail} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><X size={16} />退出</button>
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
                <label><FileText size={14} /> 病例内容</label>
                <textarea className="toon-input" value={formData.case} onChange={(e) => handleInputChange('case', e.target.value)} placeholder="请输入病例内容" rows={10} style={{ resize: 'vertical' }} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default ExamEditor
