import { useState, useEffect, useRef, useLayoutEffect } from 'react'
import {
  FileText, Plus, CheckCircle, ArrowLeft,
  ChevronLeft, ChevronRight, Trash2, User, AlertTriangle,
  Activity, FlaskConical, Stethoscope, FileSearch,
} from 'lucide-react'
import {
  fetchEmergencyCasePool, fetchEmergencyCasePoolDetail, generateEmergencyPoolCase,
  reviewEmergencyPoolCase, deleteEmergencyPoolCase, updateEmergencyPoolCase,
  fetchCaseTemplates,
} from '../api/client'

const SPECIALTIES = ['心血管系统', '呼吸系统', '神经系统', '消化系统', '中毒与环境', '全身性急症']
const regionLabels = {
  head: '头部', neck: '颈部', chest_lungs: '胸部/肺部', heart: '心脏',
  abdomen: '腹部', spine_limbs: '脊柱四肢', skin: '皮肤',
}
const STATUS_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: 'pending_review', label: '待审核' },
  { value: 'approved', label: '已通过' },
]

function EmergencyCasePoolManager({ user, onBack }) {
  const [cases, setCases] = useState([])
  const [total, setTotal] = useState(0)
  const [selectedCase, setSelectedCase] = useState(null)
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [message, setMessage] = useState('')

  // 编辑表单状态（详情面板内联编辑）
  const [editForm, setEditForm] = useState({})

  // 筛选
  const [filterStatus, setFilterStatus] = useState('pending_review')
  const [filterSpecialty, setFilterSpecialty] = useState('')
  const [filterComplexity, setFilterComplexity] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 15

  // 生成弹窗
  const [showGenerateModal, setShowGenerateModal] = useState(false)
  const [genSpecialty, setGenSpecialty] = useState('心血管系统')
  const [genComplexity, setGenComplexity] = useState(3)
  const [genCount, setGenCount] = useState(1)
  const [genTemplate, setGenTemplate] = useState('')   // '' = 随机
  const [genTemplates, setGenTemplates] = useState([])

  // 问诊人设文本框随内容自动增高
  const promptRef = useRef(null)
  useLayoutEffect(() => {
    const el = promptRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [editForm.prompt, selectedCase?.id])

  const showMessage = (msg) => {
    setMessage(msg)
    setTimeout(() => setMessage(''), 3000)
  }

  const loadCases = async () => {
    setLoading(true)
    try {
      const res = await fetchEmergencyCasePool({
        status: filterStatus || undefined,
        specialty: filterSpecialty || undefined,
        complexity: filterComplexity ? Number(filterComplexity) : undefined,
        page,
        limit: pageSize,
      })
      if (res.success) {
        setCases(res.cases)
        setTotal(res.total)
      }
    } catch (e) {
      console.error('加载急诊病例池失败:', e)
    } finally {
      setLoading(false)
    }
  }

  const loadGenTemplates = async (spec) => {
    try {
      const res = await fetchCaseTemplates(spec, 'emergency')
      if (res && res.templates) setGenTemplates(res.templates)
    } catch {}
  }

  useEffect(() => { loadCases() }, [filterStatus, filterSpecialty, filterComplexity, page])

  const buildEditForm = (c) => ({
    patient_name: c.patient_name || '',
    gender: c.gender || '',
    age: c.age || 0,
    chief_complaint: c.chief_complaint || '',
    prompt: c.prompt || '',
    scoring: c.scoring || '',
    hidden_info: c.hidden_info || '',
    specialty: c.specialty || '',
    diagnostic_complexity: c.diagnostic_complexity || 1,
    regional_exam: c.regional_exam ? (typeof c.regional_exam === 'string' ? c.regional_exam : JSON.stringify(c.regional_exam, null, 2)) : '',
    structured_auxiliary_exam: c.structured_auxiliary_exam ? (typeof c.structured_auxiliary_exam === 'string' ? c.structured_auxiliary_exam : JSON.stringify(c.structured_auxiliary_exam, null, 2)) : '',
    timeline_events: c.timeline_events ? (typeof c.timeline_events === 'string' ? c.timeline_events : JSON.stringify(c.timeline_events, null, 2)) : '',
  })

  const handleSelect = async (c) => {
    try {
      const res = await fetchEmergencyCasePoolDetail(c.id)
      if (res.success && res.case) {
        setSelectedCase(res.case)
        setEditForm(buildEditForm(res.case))
      }
    } catch (e) {
      console.error('加载急诊病例详情失败:', e)
    }
  }

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      const res = await generateEmergencyPoolCase({
        specialty: genSpecialty,
        complexity: genComplexity,
        count: genCount,
        template_id: genTemplate ? Number(genTemplate) : null,
      })
      if (res.success) {
        showMessage(`成功生成 ${res.cases.length} 个急诊病例`)
        setShowGenerateModal(false)
        loadCases()
      } else {
        showMessage(res.message || '生成失败')
      }
    } catch (e) {
      showMessage('生成失败: ' + (e.message || '未知错误'))
    } finally {
      setGenerating(false)
    }
  }

  const handleApprove = async () => {
    if (!selectedCase) return
    try {
      const res = await reviewEmergencyPoolCase(selectedCase.id, { status: 'approved' })
      if (res.success) {
        showMessage('急诊病例已接收')
        setSelectedCase({ ...selectedCase, status: 'approved', review_comment: '' })
        loadCases()
      } else {
        showMessage(res.message || '接收失败')
      }
    } catch (e) {
      showMessage('接收失败: ' + (e.message || '未知错误'))
    }
  }



  const handleSaveEdit = async () => {
    if (!selectedCase) return
    const updates = {}
    for (const key of ['chief_complaint', 'prompt', 'scoring', 'hidden_info']) {
      updates[key] = editForm[key] ?? ''
    }
    try {
      const res = await updateEmergencyPoolCase(selectedCase.id, updates)
      if (res.success) {
        showMessage('急诊病例已更新')
        const detail = await fetchEmergencyCasePoolDetail(selectedCase.id)
        if (detail.success && detail.case) { setSelectedCase(detail.case); setEditForm(buildEditForm(detail.case)) }
      } else {
        showMessage(res.message || '更新失败')
      }
    } catch (e) {
      showMessage('更新失败: ' + (e.message || '未知错误'))
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('确定要删除该急诊病例吗？')) return
    try {
      const res = await deleteEmergencyPoolCase(id)
      if (res.success) {
        showMessage('急诊病例已删除')
        if (selectedCase?.id === id) setSelectedCase(null)
        loadCases()
      } else {
        showMessage(res.message || '删除失败')
      }
    } catch (e) {
      showMessage('删除失败: ' + (e.message || '未知错误'))
    }
  }

  const totalPages = Math.ceil(total / pageSize)

  const getStatusBadge = (status) => {
    const map = {
      pending_review: { bg: '#fff3cd', color: '#856404', label: '待审核' },
      approved: { bg: '#d4edda', color: '#155724', label: '已通过' },
      rejected: { bg: '#f8d7da', color: '#721c24', label: '已拒绝' },
    }
    const s = map[status] || { bg: '#e2e3e5', color: '#383d41', label: status }
    return <span className="toon-badge" style={{ background: s.bg, color: s.color, fontWeight: 700 }}>{s.label}</span>
  }

  const renderCaseDetail = () => {
    if (!selectedCase) return (
      <div style={{ textAlign: 'center', padding: 80, color: 'var(--toon-text-light)' }}>
        <FileSearch size={48} />
        <p style={{ fontWeight: 700, marginTop: 12 }}>选择左侧急诊病例查看详情</p>
      </div>
    )

    const c = selectedCase
    const f = editForm
    const setField = (key, val) => setEditForm(prev => ({ ...prev, [key]: val }))

    return (
      <div>
        {/* 头部信息（只读） */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16, gap: 12 }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 20, fontWeight: 800, fontFamily: 'var(--toon-font-display)', color: '#222' }}>{f.patient_name || '（未命名）'}</span>
              {getStatusBadge(c.status)}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="toon-badge" style={{ background: '#eef2f7', color: '#333', fontWeight: 600, padding: '4px 10px', borderRadius: 6 }}>性别：{f.gender || '-'}</span>
              <span className="toon-badge" style={{ background: '#eef2f7', color: '#333', fontWeight: 600, padding: '4px 10px', borderRadius: 6 }}>年龄：{f.age ?? '-'}岁</span>
              <span className="toon-badge" style={{ background: '#eef2f7', color: '#333', fontWeight: 600, padding: '4px 10px', borderRadius: 6 }}>科室：{f.specialty || '-'}</span>
              <span className="toon-badge" style={{ background: '#eef2f7', color: '#333', fontWeight: 600, padding: '4px 10px', borderRadius: 6 }}>难度：{f.diagnostic_complexity ?? '-'}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {(c.status === 'pending_review' || c.status === 'approved') && (
              <button className="toon-btn toon-btn-primary" onClick={handleSaveEdit} style={{ gap: 6 }}>
                <CheckCircle size={18} /> 保存修改
              </button>
            )}
            {c.status === 'pending_review' && (
              <button className="toon-btn toon-btn-primary" onClick={handleApprove} style={{ gap: 6 }}>
                <CheckCircle size={18} /> 接收
              </button>
            )}
            <button className="toon-btn toon-btn-ghost" onClick={() => handleDelete(c.id)} style={{ gap: 6, color: '#dc3545' }}>
              <Trash2 size={18} /> 删除
            </button>
          </div>
        </div>

        {/* 审核信息 */}
        {c.status !== 'pending_review' && c.status === 'approved' && (
          <div style={{ marginBottom: 16, padding: 12, background: '#d4edda', borderRadius: 'var(--toon-radius)', fontSize: 13, fontWeight: 600, color: '#155724' }}>
            ✅ 已接收{c.reviewed_at ? `（${c.reviewed_at}）` : ''}
          </div>
        )}

        {/* 主诉 */}
        <div className="toon-card" style={{ marginBottom: 12, padding: 14 }}>
          <div className="toon-card-header" style={{ fontWeight: 800, color: '#dc3545', marginBottom: 6 }}><AlertTriangle size={16} /> 主诉</div>
          <textarea className="toon-input" value={f.chief_complaint || ''} onChange={e => setField('chief_complaint', e.target.value)} rows={2} style={{ width: '100%', padding: 8, borderRadius: 8, border: '2px solid var(--toon-border)', fontSize: 14, resize: 'vertical' }} />
        </div>

        {/* 问诊人设 */}
        <div className="toon-card" style={{ marginBottom: 12, padding: 14 }}>
          <div className="toon-card-header" style={{ fontWeight: 800, color: '#1565c0', marginBottom: 6 }}><FileText size={16} /> 问诊人设</div>
          <textarea ref={promptRef} className="toon-input" value={f.prompt || ''} wrap="soft" onChange={(e) => setField('prompt', e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '2px solid var(--toon-border)', fontFamily: 'monospace', fontSize: 13, lineHeight: 1.6, resize: 'none', overflow: 'hidden', overflowWrap: 'break-word', wordBreak: 'break-word' }} />
        </div>

        {/* 体格检查（JSON） */}
        <div className="toon-card" style={{ marginBottom: 12, padding: 14 }}>
          <div className="toon-card-header" style={{ fontWeight: 800, color: '#2e7d32', marginBottom: 6 }}><Stethoscope size={16} /> 体格检查（只读）</div>
          {(() => {
            let exam = null
            try {
              exam = typeof f.regional_exam === 'string' ? JSON.parse(f.regional_exam) : f.regional_exam
            } catch {}
            
            if (!exam || typeof exam !== 'object') {
              return <div style={{ color: '#666', fontStyle: 'italic' }}>(无体格检查数据)</div>
            }
            
            const order = ['head', 'neck', 'chest_lungs', 'heart', 'abdomen', 'spine_limbs', 'skin']
            
            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                {order.map(key => {
                  const item = exam[key]
                  if (!item) return null
                  const status = item.status || 'normal'
                  const findings = item.findings || '-'
                  const isAbnormal = status === 'abnormal'
                  return (
                    <div key={key} style={{ 
                      padding: 10, 
                      borderRadius: 8, 
                      background: isAbnormal ? 'rgba(220, 53, 69, 0.05)' : 'rgba(40, 167, 69, 0.02)',
                      border: isAbnormal ? '1px solid rgba(220, 53, 69, 0.2)' : '1px solid rgba(40, 167, 69, 0.1)',
                      transition: 'all 0.2s'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 14, color: '#333' }}>{regionLabels[key]}</span>
                        <span className="toon-badge" style={{ 
                          background: status === 'abnormal' ? '#dc3545' : '#28a745', 
                          color: 'white', 
                          fontSize: 11, 
                          fontWeight: 600,
                          padding: '3px 8px',
                          borderRadius: 4
                        }}>{status === 'abnormal' ? '异常' : '正常'}</span>
                      </div>
                      <div style={{ fontSize: 13, lineHeight: 1.5, color: '#444', whiteSpace: 'pre-wrap' }}>{findings}</div>
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </div>

        {/* 辅助检查（JSON） */}
        <div className="toon-card" style={{ marginBottom: 12, padding: 14 }}>
          <div className="toon-card-header" style={{ fontWeight: 800, color: '#6a1b9a', marginBottom: 6 }}><FlaskConical size={16} /> 辅助检查（只读）</div>
          {(() => {
            let exam = null
            try {
              exam = typeof f.structured_auxiliary_exam === 'string' ? JSON.parse(f.structured_auxiliary_exam) : f.structured_auxiliary_exam
            } catch {}
            
            if (!exam || typeof exam !== 'object') {
              return <div style={{ color: '#666', fontStyle: 'italic' }}>(无辅助检查数据)</div>
            }
            
            const requiredTests = exam?.required_tests || []
            const testResults = exam?.test_results || {}
            const hasTests = Object.keys(testResults).length > 0
            
            return (
              <div>
                {requiredTests.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                    {requiredTests.map((test, idx) => (
                      <span key={idx} style={{ 
                        padding: '4px 10px', 
                        background: '#e3f2fd', 
                        color: '#1565c0', 
                        borderRadius: 12,
                        fontSize: 12,
                        fontWeight: 600,
                        border: '1px solid #bbdefb'
                      }}>{test}</span>
                    ))}
                  </div>
                )}
                
                {hasTests ? (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {Object.entries(testResults).map(([testName, result]) => {
                      const status = result?.status || 'normal'
                      const category = result?.category || '实验室检查'
                      const findings = result?.findings || result?.result || result?.value || result?.description || '-'
                      const isAbnormal = status === 'abnormal'
                      
                      return (
                        <div key={testName} style={{ 
                          padding: 12, 
                          borderRadius: 8,
                          background: isAbnormal ? 'rgba(220, 53, 69, 0.05)' : 'rgba(255, 255, 255, 0.8)',
                          border: isAbnormal ? '1px solid rgba(220, 53, 69, 0.2)' : '1px solid #e0e0e0',
                          transition: 'all 0.2s'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                            <div>
                              <span style={{ fontWeight: 700, fontSize: 14, color: '#333' }}>{testName}</span>
                              <span style={{ marginLeft: 8, fontSize: 12, color: '#666', background: '#f5f5f5', padding: '2px 6px', borderRadius: 4 }}>{category}</span>
                            </div>
                            <span className="toon-badge" style={{ 
                              background: status === 'abnormal' ? '#dc3545' : '#28a745', 
                              color: 'white', 
                              fontSize: 11, 
                              fontWeight: 600,
                              padding: '3px 8px',
                              borderRadius: 4
                            }}>{status === 'abnormal' ? '异常' : '正常'}</span>
                          </div>
                          <div style={{ fontSize: 13, lineHeight: 1.5, color: '#444', marginTop: 6, whiteSpace: 'pre-wrap' }}>{findings}</div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div style={{ color: '#999', fontStyle: 'italic', textAlign: 'center', padding: 20 }}>(无检查结果)</div>
                )}
              </div>
            )
          })()}
        </div>

        {/* 时间轴事件（JSON） */}
        <div className="toon-card" style={{ marginBottom: 12, padding: 14 }}>
          <div className="toon-card-header" style={{ fontWeight: 800, color: '#00796b', marginBottom: 6 }}><Activity size={16} /> 时间轴事件（只读）</div>
          {(() => {
            let events = []
            try {
              events = typeof f.timeline_events === 'string' ? JSON.parse(f.timeline_events) : f.timeline_events
            } catch {}
            
            if (!Array.isArray(events) || events.length === 0) {
              return <div style={{ color: '#999', fontStyle: 'italic', textAlign: 'center', padding: 20 }}>（无时间轴事件，稳定病例）</div>
            }
            
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {events.map((event, idx) => {
                  const timeMatch = event.trigger && event.trigger.match(/time:(\d+)/)
                  const timeLabel = timeMatch ? `第${timeMatch[1]}分钟` : (event.trigger || `第${idx + 1}事件`)
                  const vitals = event.vitals_change || {}
                  const hasVitals = Object.keys(vitals).length > 0
                  
                  return (
                    <div key={idx} style={{ 
                      padding: 16, 
                      borderRadius: 10,
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      position: 'relative'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <div style={{ 
                          padding: '4px 10px', 
                          background: '#00796b', 
                          color: 'white', 
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600
                        }}>{timeLabel}</div>
                      </div>
                      
                      <div style={{ fontSize: 14, lineHeight: 1.6, color: '#333', marginBottom: 8, whiteSpace: 'pre-wrap' }}>{event.description}</div>
                      
                      {hasVitals && (
                        <div style={{ 
                          display: 'flex', 
                          flexWrap: 'wrap', 
                          gap: 8, 
                          marginTop: 10,
                          padding: 10,
                          background: '#e3f2fd',
                          borderRadius: 6,
                          border: '1px solid #bbdefb'
                        }}>
                          {Object.entries(vitals).map(([key, value]) => {
                            const label = {
                              bp: '血压', hr: '心率', spo2: 'SpO₂', rr: '呼吸', temp: '体温', consciousness: '意识'
                            }[key] || key
                            return (
                              <span key={key} style={{ 
                                fontSize: 12, 
                                color: '#1565c0',
                                fontWeight: 500
                              }}>{label} {value}</span>
                            )
                          })}
                        </div>
                      )}
                      
                      {event.ai_message && (
                        <div style={{ 
                          marginTop: 12,
                          padding: 12,
                          background: '#e8f5e9',
                          borderRadius: 8,
                          borderLeft: '4px solid #4caf50',
                          fontStyle: 'italic',
                          color: '#2e7d32'
                        }}>
                          <div style={{ fontSize: 11, color: '#666', marginBottom: 4 }}>患者：</div>
                          <div style={{ fontSize: 13, lineHeight: 1.5 }}>{event.ai_message}</div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </div>

        {/* 评分标准 */}
        <div className="toon-card" style={{ marginBottom: 12, padding: 14 }}>
          <div className="toon-card-header" style={{ fontWeight: 800, color: '#e65100', marginBottom: 6 }}><Activity size={16} /> 评分标准</div>
          <textarea className="toon-input" value={f.scoring || ''} onChange={e => setField('scoring', e.target.value)} rows={4} style={{ width: '100%', padding: 8, borderRadius: 8, border: '2px solid var(--toon-border)', fontFamily: 'monospace', fontSize: 13, lineHeight: 1.6, resize: 'vertical' }} />
        </div>

        {/* 隐藏信息 */}
        <div className="toon-card" style={{ marginBottom: 12, padding: 14, border: '2px dashed #dc3545' }}>
          <div className="toon-card-header" style={{ fontWeight: 800, color: '#dc3545', marginBottom: 6 }}><AlertTriangle size={16} /> 隐藏信息（仅审核可见）</div>
          <textarea className="toon-input" value={f.hidden_info || ''} onChange={e => setField('hidden_info', e.target.value)} rows={2} style={{ width: '100%', padding: 8, borderRadius: 8, border: '2px solid var(--toon-border)', fontFamily: 'monospace', fontSize: 13, resize: 'vertical' }} />
        </div>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: 'var(--toon-font)', height: 'calc(100vh - 80px)', display: 'flex', flexDirection: 'column' }}>
      {/* 提示消息 */}
      {message && (
        <div style={{ position: 'fixed', top: 80, right: 24, zIndex: 1000, padding: '12px 24px', background: '#333', color: '#fff', borderRadius: 12, fontWeight: 700, boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}>
          {message}
        </div>
      )}

      {/* 筛选栏 */}
      <div style={{ display: 'flex', gap: 12, padding: '12px 24px', borderBottom: '2px solid var(--toon-border)', background: '#fafafa', alignItems: 'center' }}>
        <button className="toon-btn toon-btn-ghost" onClick={onBack} style={{ gap: 6 }}>
          <ArrowLeft size={18} /> 返回首页
        </button>
        <h2 style={{ margin: 0, fontFamily: 'var(--toon-font-display)', display: 'flex', alignItems: 'center', gap: 8, marginRight: 8 }}>
          <FileText size={24} /> 急诊病例管理
        </h2>
        <select className="toon-select" value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1) }} style={{ width: 150 }}>
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="toon-select" value={filterSpecialty} onChange={(e) => { setFilterSpecialty(e.target.value); setPage(1) }} style={{ width: 150 }}>
          <option value="">全部专科</option>
          {SPECIALTIES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="toon-select" value={filterComplexity} onChange={(e) => { setFilterComplexity(e.target.value); setPage(1) }} style={{ width: 150 }}>
          <option value="">全部难度</option>
          {[1,2,3,4,5].map(n => <option key={n} value={n}>难度 {n}</option>)}
        </select>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--toon-text-light)', marginLeft: 16 }}>共 {total} 个急诊病例</span>
        <button className="toon-btn toon-btn-primary" onClick={() => { setShowGenerateModal(true); loadGenTemplates(genSpecialty); }} style={{ gap: 6, marginLeft: 'auto' }}>
          <Plus size={18} /> 生成急诊病例
        </button>
      </div>

      {/* 主内容区: 左列表 + 右详情 */}
      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', flex: 1, overflow: 'hidden' }}>
        {/* 左侧列表 */}
        <div style={{ overflowY: 'auto', borderRight: '3px solid var(--toon-border)', background: '#fff' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 40 }}><div className="toon-spinner" /></div>
          ) : cases.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 60, color: 'var(--toon-text-light)' }}>
              <FileSearch size={48} />
              <p style={{ fontWeight: 700, marginTop: 12 }}>暂无急诊病例</p>
            </div>
          ) : (
            cases.map(c => (
              <div
                key={c.id}
                className="tap"
                onClick={() => handleSelect(c)}
                style={{
                  padding: '14px 16px',
                  borderBottom: '2px solid var(--toon-border)',
                  cursor: 'pointer',
                  background: selectedCase?.id === c.id ? '#e8f0fe' : '#fff',
                  transition: 'background 0.15s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                  <span style={{ fontWeight: 800, fontSize: 16 }}>{c.patient_name}</span>
                  {getStatusBadge(c.status)}
                </div>
                <div style={{ fontSize: 13, color: 'var(--toon-text-light)', fontWeight: 600, marginBottom: 4 }}>
                  {c.gender}/{c.age}岁 | {c.specialty} | 难度{c.diagnostic_complexity}
                </div>
                <div style={{ fontSize: 14, fontWeight: 500, color: '#555', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.chief_complaint}
                </div>
            </div>
          )
        ))}

        {/* 分页 */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, padding: 12 }}>
            <button className="toon-btn toon-btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ padding: '4px 8px' }}>
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: 13, fontWeight: 700 }}>{page}/{totalPages}</span>
            <button className="toon-btn toon-btn-ghost" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} style={{ padding: '4px 8px' }}>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      {/* 右侧详情 */}
      <div style={{ overflowY: 'auto', padding: 24, background: '#fafafa' }}>
        {renderCaseDetail()}
      </div>
    </div>

    {/* 生成弹窗 */}
    {showGenerateModal && (
      <div className="toon-overlay" onClick={() => setShowGenerateModal(false)}>
        <div className="toon-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
          <h3 style={{ fontFamily: 'var(--toon-font-display)', margin: '0 0 16px' }}>生成急诊新病例</h3>
          <div style={{ marginBottom: 14 }}>
            <label className="toon-section-label" style={{ display: 'block', marginBottom: 6 }}>专科</label>
            <select className="toon-select" value={genSpecialty} onChange={(e) => { setGenSpecialty(e.target.value); setGenTemplate(''); loadGenTemplates(e.target.value); }} style={{ width: '100%' }}>
              {SPECIALTIES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label className="toon-section-label" style={{ display: 'block', marginBottom: 6 }}>病例模板</label>
            <select className="toon-select" value={genTemplate} onChange={(e) => setGenTemplate(e.target.value)} style={{ width: '100%' }}>
              <option value="">随机</option>
              {genTemplates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label className="toon-section-label" style={{ display: 'block', marginBottom: 6 }}>难度</label>
            <select className="toon-select" value={genComplexity} onChange={(e) => setGenComplexity(Number(e.target.value))} style={{ width: '100%' }}>
              {[1,2,3,4,5].map(n => <option key={n} value={n}>难度 {n}{n === 1 ? '（典型）' : n === 5 ? '（复杂）' : ''}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 20 }}>
            <label className="toon-section-label" style={{ display: 'block', marginBottom: 6 }}>生成数量</label>
            <select className="toon-select" value={genCount} onChange={(e) => setGenCount(Number(e.target.value))} style={{ width: '100%' }}>
              {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} 个</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="toon-btn toon-btn-primary" onClick={handleGenerate} disabled={generating} style={{ flex: 1, justifyContent: 'center' }}>
              {generating ? '生成中...' : '确认生成'}
            </button>
            <button className="toon-btn toon-btn-ghost" onClick={() => setShowGenerateModal(false)}>取消</button>
          </div>
        </div>
      </div>
    )}

      </div>
    )
  }

export default EmergencyCasePoolManager
