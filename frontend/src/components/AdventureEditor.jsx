import { useState, useEffect } from 'react'
import { Save, X, Plus, FileText, Tag, Globe, CheckCircle, Sparkles, Edit3, ChevronRight, ChevronLeft, Loader2, Play } from 'lucide-react'

const API_BASE_URL = 'http://localhost:8001'

const panelStyle = { background: '#fff', border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)', boxShadow: 'var(--toon-shadow-sm)' }

function AdventureEditor({ user }) {
  const [mode, setMode] = useState('list')
  const [cases, setCases] = useState([])
  const [selectedCase, setSelectedCase] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })

  const [caseText, setCaseText] = useState('')
  const [structuredData, setStructuredData] = useState(null)
  const [fullScript, setFullScript] = useState(null)
  const [generatedSlug, setGeneratedSlug] = useState('')
  const [generatedTitle, setGeneratedTitle] = useState('')

  const [formData, setFormData] = useState({ id: '', slug: '', title: '', content_json: '', status: 'draft' })

  useEffect(() => { fetchCases() }, [])

  const fetchCases = async () => {
    try { setLoading(true); const r = await fetch(`${API_BASE_URL}/api/adventure-cases`); const d = await r.json(); setCases(d.cases || []) }
    catch (e) { showMessage('error', '获取列表失败') } finally { setLoading(false) }
  }

  const fetchCaseDetail = async (caseId) => {
    try {
      setLoading(true); const r = await fetch(`${API_BASE_URL}/api/adventure-cases/${caseId}`); const d = await r.json()
      if (d.success && d.case) { setSelectedCase(d.case); setFormData({ id: d.case.id, slug: d.case.slug || '', title: d.case.title || '', content_json: d.case.content_json || '{}', status: d.case.status || 'draft' }); setMode('manual') }
      else showMessage('error', d.message || '获取详情失败')
    } catch (e) { showMessage('error', '获取详情失败') } finally { setLoading(false) }
  }

  const showMessage = (type, text) => { setMessage({ type, text }); setTimeout(() => setMessage({ type: '', text: '' }), 3000) }

  const handleStartAIGeneration = () => { setMode('ai-step1'); setCaseText(''); setStructuredData(null); setFullScript(null); setGeneratedSlug(''); setGeneratedTitle('') }

  const handleStep1Generate = async () => {
    if (!caseText.trim()) { showMessage('error', '请输入病例文本'); return }
    try {
      setLoading(true)
      const r = await fetch(`${API_BASE_URL}/api/adventure-cases/generate/step1`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ case_text: caseText }) })
      const d = await r.json()
      if (d.success) { setStructuredData(d.data); setGeneratedSlug(`case-${Date.now()}`); setGeneratedTitle(`${d.data?.['核心诊断']?.[0] || '病例'} - 冒险剧本`); setMode('ai-step2'); showMessage('success', 'Step1 生成成功') }
      else showMessage('error', d.message || '生成失败')
    } catch (e) { showMessage('error', '生成失败') } finally { setLoading(false) }
  }

  const handleStep2Generate = async () => {
    if (!structuredData) { showMessage('error', '缺少结构化数据'); return }
    try {
      setLoading(true)
      const r = await fetch(`${API_BASE_URL}/api/adventure-cases/generate/step2`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structured_data: structuredData }) })
      const d = await r.json()
      if (d.success) { setFullScript(d.data); setMode('ai-step3'); showMessage('success', 'Step2 生成成功') }
      else showMessage('error', d.message || '生成失败')
    } catch (e) { showMessage('error', '生成失败') } finally { setLoading(false) }
  }

  const handleSaveGenerated = async () => {
    try {
      setSaving(true)
      const scriptData = fullScript?.full_script || {}
      if (scriptData.meta) scriptData.meta.title = generatedTitle || scriptData.meta.title
      const r = await fetch(`${API_BASE_URL}/api/adventure-cases`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: generatedSlug, title: generatedTitle, content_json: JSON.stringify(scriptData), status: 'draft' }) })
      const d = await r.json()
      if (d.success) { showMessage('success', '创建成功'); fetchCases(); setMode('list'); resetAIState() }
      else showMessage('error', d.message || '创建失败')
    } catch (e) { showMessage('error', '保存失败') } finally { setSaving(false) }
  }

  const resetAIState = () => { setCaseText(''); setStructuredData(null); setFullScript(null); setGeneratedSlug(''); setGeneratedTitle('') }

  const handleSave = async () => {
    try { setSaving(true); const r = await fetch(`${API_BASE_URL}/api/adventure-cases/${formData.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formData) }); const d = await r.json(); if (d.success) { showMessage('success', '保存成功'); fetchCases() } else showMessage('error', d.message || '保存失败') }
    catch (e) { showMessage('error', '保存失败') } finally { setSaving(false) }
  }

  const handleAddNew = () => { const nc = { id: 'new', slug: '', title: '', content_json: '{}', status: 'draft' }; setSelectedCase(nc); setFormData(nc); setMode('manual') }

  const handleCreate = async () => {
    try { setSaving(true); const r = await fetch(`${API_BASE_URL}/api/adventure-cases`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: formData.slug, title: formData.title, content_json: formData.content_json, status: formData.status }) }); const d = await r.json(); if (d.success) { showMessage('success', '创建成功'); fetchCases(); setMode('list'); setSelectedCase(null) } else showMessage('error', d.message || '创建失败') }
    catch (e) { showMessage('error', '创建失败') } finally { setSaving(false) }
  }

  const handleStatusChange = async (caseId, newStatus) => {
    const ci = cases.find(c => c.id === caseId); if (!ci) return
    try { const r = await fetch(`${API_BASE_URL}/api/adventure-cases/${caseId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: caseId, slug: ci.slug, title: ci.title, content_json: ci.content_json || '{}', status: newStatus }) }); const d = await r.json(); if (d.success) { showMessage('success', '状态更新成功'); fetchCases() } else showMessage('error', d.message || '更新失败') }
    catch (e) { showMessage('error', '更新失败') }
  }

  const handleBackToList = () => { setMode('list'); setSelectedCase(null); resetAIState() }
  const truncateText = (text, maxLength = 50) => { if (!text) return '-'; return text.length <= maxLength ? text : text.substring(0, maxLength) + '...' }

  const thStyle = { padding: '10px 12px', textAlign: 'left', fontWeight: 800, fontSize: 12, color: 'var(--toon-text-light)', textTransform: 'uppercase' }
  const tdStyle = { padding: '8px 12px', fontWeight: 600, color: 'var(--toon-text)' }

  const renderMessage = () => {
    if (!message.text) return null
    return (
      <div style={{ marginBottom: 16, padding: '10px 16px', borderRadius: 'var(--toon-radius)', border: '3px solid var(--toon-border)', fontWeight: 700, fontSize: 14, background: message.type === 'success' ? '#d4edda' : '#f8d7da', color: message.type === 'success' ? '#155724' : '#721c24', boxShadow: 'var(--toon-shadow-sm)' }}>
        {message.text}
      </div>
    )
  }

  const renderListView = () => (
    <div style={{ ...panelStyle, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Adventure剧本列表</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={handleStartAIGeneration} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)', background: '#7c3aed', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', boxShadow: 'var(--toon-shadow-sm)', fontFamily: 'var(--toon-font)' }}>
            <Sparkles size={16} /> AI生成
          </button>
          <button onClick={handleAddNew} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)', background: 'var(--toon-primary)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', boxShadow: 'var(--toon-shadow-sm)', fontFamily: 'var(--toon-font)' }}>
            <Plus size={16} /> 手动创建
          </button>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr style={{ background: 'var(--toon-bg)', borderBottom: '2px solid var(--toon-border)' }}><th style={thStyle}>ID</th><th style={thStyle}>Slug</th><th style={thStyle}>标题</th><th style={thStyle}>状态</th><th style={thStyle}>操作</th></tr></thead>
          <tbody>
            {cases.map(c => (
              <tr key={c.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                <td style={tdStyle}>{c.id}</td>
                <td style={{ ...tdStyle, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.slug}>{truncateText(c.slug, 20)}</td>
                <td style={{ ...tdStyle, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.title}>{truncateText(c.title, 25)}</td>
                <td style={tdStyle}>
                  <select className="toon-select" value={c.status} onChange={(e) => handleStatusChange(c.id, e.target.value)} style={{ padding: '4px 8px', fontSize: 12 }}>
                    <option value="draft">draft</option><option value="published">published</option><option value="archived">archived</option>
                  </select>
                </td>
                <td style={tdStyle}>
                  <button onClick={() => fetchCaseDetail(c.id)} style={{ background: 'none', border: 'none', color: 'var(--toon-primary)', fontWeight: 800, cursor: 'pointer', fontFamily: 'var(--toon-font)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 13 }}><Edit3 size={14} />编辑</button>
                </td>
              </tr>
            ))}
            {cases.length === 0 && <tr><td colSpan={5} style={{ ...tdStyle, textAlign: 'center', padding: 20, color: 'var(--toon-text-light)' }}>{loading ? '加载中...' : '暂无数据'}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )

  const renderAIStep1 = () => (
    <div style={{ ...panelStyle, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={18} />AI生成剧本</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
          <span className="toon-badge" style={{ background: 'var(--toon-primary)', color: '#fff' }}>1.输入病例</span>
          <ChevronRight size={14} /><span style={{ color: 'var(--toon-text-light)' }}>2.编辑知识点</span>
          <ChevronRight size={14} /><span style={{ color: 'var(--toon-text-light)' }}>3.生成剧本</span>
        </div>
      </div>
      <div style={{ padding: 16 }}>
        <div className="toon-form-group">
          <label><FileText size={14} /> 病例文本（已输入 {caseText.length} 字符）</label>
          <textarea className="toon-input" value={caseText} onChange={(e) => setCaseText(e.target.value)} onKeyDown={(e) => { if (e.ctrlKey && e.key === 'Enter' && caseText.trim() && !loading) handleStep1Generate() }} placeholder="请粘贴完整的病例内容..." disabled={loading} rows={12} style={{ resize: 'vertical' }} />
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button className="toon-btn toon-btn-ghost" onClick={handleBackToList} style={{ gap: 6 }}><X size={16} />取消</button>
          <button onClick={handleStep1Generate} disabled={loading || !caseText.trim()} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)', background: '#7c3aed', color: '#fff', fontWeight: 800, fontSize: 14, cursor: (loading || !caseText.trim()) ? 'not-allowed' : 'pointer', opacity: (loading || !caseText.trim()) ? 0.6 : 1, boxShadow: 'var(--toon-shadow-sm)', fontFamily: 'var(--toon-font)' }}>
            {loading ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={16} />}
            {loading ? '生成中...' : '生成结构化内容 (Ctrl+Enter)'}
          </button>
        </div>
      </div>
    </div>
  )

  const renderAIStep2 = () => (
    <div style={{ ...panelStyle, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={18} />AI生成剧本</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
            <span style={{ color: 'var(--toon-text-light)' }}>1.输入病例</span><ChevronRight size={14} />
            <span className="toon-badge" style={{ background: 'var(--toon-primary)', color: '#fff' }}>2.编辑知识点</span><ChevronRight size={14} />
            <span style={{ color: 'var(--toon-text-light)' }}>3.生成剧本</span>
          </div>
        </div>
      </div>
      <div style={{ padding: 16, maxHeight: '70vh', overflowY: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <div className="toon-form-group"><label>Slug</label><input type="text" className="toon-input" value={generatedSlug} onChange={(e) => setGeneratedSlug(e.target.value)} /></div>
          <div className="toon-form-group"><label>标题</label><input type="text" className="toon-input" value={generatedTitle} onChange={(e) => setGeneratedTitle(e.target.value)} /></div>
        </div>
        {structuredData && <pre style={{ fontSize: 12, background: 'var(--toon-bg)', padding: 12, borderRadius: 'var(--toon-radius)', border: '2px solid var(--toon-border)', overflow: 'auto', maxHeight: 400, fontWeight: 600 }}>{JSON.stringify(structuredData, null, 2)}</pre>}
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button className="toon-btn toon-btn-ghost" onClick={() => setMode('ai-step1')} style={{ gap: 6 }}><ChevronLeft size={16} />上一步</button>
          <button onClick={handleStep2Generate} disabled={loading} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', border: '3px solid var(--toon-border)', borderRadius: 'var(--toon-radius)', background: '#7c3aed', color: '#fff', fontWeight: 800, fontSize: 14, cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1, boxShadow: 'var(--toon-shadow-sm)', fontFamily: 'var(--toon-font)' }}>
            {loading ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={16} />}
            {loading ? '生成中...' : '生成完整剧本'}
          </button>
        </div>
      </div>
    </div>
  )

  const renderAIStep3 = () => (
    <div style={{ ...panelStyle, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={18} />AI生成剧本</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
            <span style={{ color: 'var(--toon-text-light)' }}>1.输入病例</span><ChevronRight size={14} />
            <span style={{ color: 'var(--toon-text-light)' }}>2.编辑知识点</span><ChevronRight size={14} />
            <span className="toon-badge" style={{ background: 'var(--toon-primary)', color: '#fff' }}>3.生成剧本</span>
          </div>
        </div>
      </div>
      <div style={{ padding: 16, maxHeight: '70vh', overflowY: 'auto' }}>
        <div className="toon-form-group"><label><Globe size={14} /> 节点骨架图（JSON）</label>
          <textarea className="toon-input" value={JSON.stringify(fullScript?.node_graph, null, 2)} onChange={(e) => { try { setFullScript({ ...fullScript, node_graph: JSON.parse(e.target.value) }) } catch {} }} rows={8} style={{ resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }} />
        </div>
        <div className="toon-form-group"><label><Play size={14} /> 完整剧本内容（JSON）</label>
          <textarea className="toon-input" value={JSON.stringify(fullScript?.full_script, null, 2)} onChange={(e) => { try { setFullScript({ ...fullScript, full_script: JSON.parse(e.target.value) }) } catch {} }} rows={12} style={{ resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }} />
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button className="toon-btn toon-btn-ghost" onClick={() => setMode('ai-step2')} style={{ gap: 6 }}><ChevronLeft size={16} />上一步</button>
          <button className="toon-btn toon-btn-primary" onClick={handleSaveGenerated} disabled={saving} style={{ gap: 6 }}><Save size={16} />{saving ? '保存中...' : '保存剧本'}</button>
        </div>
      </div>
    </div>
  )

  const renderManualEdit = () => (
    <div style={{ ...panelStyle, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '3px solid var(--toon-border)', background: 'var(--toon-accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}><FileText size={18} />{selectedCase?.id === 'new' ? '手动创建Adventure' : `编辑Adventure (ID: ${selectedCase?.id})`}</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="toon-btn toon-btn-primary" onClick={selectedCase?.id === 'new' ? handleCreate : handleSave} disabled={saving} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><Save size={16} />{saving ? '保存中...' : '保存'}</button>
          <button className="toon-btn toon-btn-ghost" onClick={handleBackToList} style={{ gap: 6, fontSize: 13, padding: '6px 14px' }}><X size={16} />返回列表</button>
        </div>
      </div>
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="toon-form-group"><label><Tag size={14} /> Slug</label><input type="text" className="toon-input" value={formData.slug} onChange={(e) => setFormData({ ...formData, slug: e.target.value })} /></div>
          <div className="toon-form-group"><label><CheckCircle size={14} /> 状态</label>
            <select className="toon-select" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
              <option value="draft">draft</option><option value="published">published</option><option value="archived">archived</option>
            </select>
          </div>
        </div>
        <div className="toon-form-group"><label><FileText size={14} /> 标题</label><input type="text" className="toon-input" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} /></div>
        <div className="toon-form-group"><label><Globe size={14} /> Content JSON</label><textarea className="toon-input" value={formData.content_json} onChange={(e) => setFormData({ ...formData, content_json: e.target.value })} rows={16} style={{ resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }} /></div>
      </div>
    </div>
  )

  return (
    <div style={{ fontFamily: 'var(--toon-font)', padding: 24 }}>
      {renderMessage()}
      {mode === 'list' && renderListView()}
      {mode === 'manual' && renderManualEdit()}
      {mode === 'ai-step1' && renderAIStep1()}
      {mode === 'ai-step2' && renderAIStep2()}
      {mode === 'ai-step3' && renderAIStep3()}
    </div>
  )
}

export default AdventureEditor
