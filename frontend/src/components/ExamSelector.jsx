import { useState, useRef, useEffect } from 'react'
import { ClipboardList, ChevronDown, Check } from 'lucide-react'

function ExamSelector({ exams, selectedExams, setSelectedExams, disabled }) {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const toggleExam = (examId, event) => {
    if (disabled) return
    event.stopPropagation()
    setSelectedExams(prev => {
      if (prev.includes(examId)) {
        return prev.filter(id => id !== examId)
      } else {
        return [...prev, examId].sort((a, b) => a - b)
      }
    })
  }

  const getSelectedNames = () => {
    if (selectedExams.length === 0) return '请选择题目'
    if (selectedExams.length === exams.length) return '已全选'
    const selectedNames = exams
      .filter(e => selectedExams.includes(e.id))
      .map(e => e.name)
    if (selectedNames.length <= 2) return selectedNames.join('、')
    return `${selectedNames.slice(0, 2).join('、')}等${selectedNames.length}题`
  }

  return (
    <div style={{ position: 'relative', marginBottom: 12 }} ref={dropdownRef}>
      <label className="toon-section-label">
        <ClipboardList size={18} />
        选择题目：
      </label>

      <button
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        style={{
          width: '100%', padding: '10px 14px', border: '3px solid var(--toon-border)',
          borderRadius: 'var(--toon-radius)', background: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          cursor: disabled ? 'default' : 'pointer', fontFamily: 'var(--toon-font)',
          fontWeight: 600, fontSize: 14, boxShadow: 'var(--toon-shadow-sm)',
          opacity: disabled ? 0.7 : 1, color: 'var(--toon-text)',
        }}
      >
        <span>{getSelectedNames()}</span>
        <ChevronDown size={18} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>

      {isOpen && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4,
          background: '#fff', border: '3px solid var(--toon-border)',
          borderRadius: 'var(--toon-radius)', zIndex: 50,
          boxShadow: 'var(--toon-shadow)', overflow: 'hidden',
        }}>
          <div style={{
            padding: '8px 14px', borderBottom: '2px solid var(--toon-border)',
            background: 'var(--toon-accent)', fontWeight: 800, fontSize: 12,
            fontFamily: 'var(--toon-font)',
          }}>
            已选 {selectedExams.length}/{exams.length} 题
          </div>
          <div style={{ maxHeight: 280, overflowY: 'auto' }}>
            {exams.map((exam) => (
              <div
                key={exam.id}
                onClick={(e) => toggleExam(exam.id, e)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
                  cursor: 'pointer', fontWeight: 600, fontSize: 13,
                  background: selectedExams.includes(exam.id) ? 'var(--toon-accent)' : '#fff',
                  borderBottom: '1px solid #f0f0f0', fontFamily: 'var(--toon-font)',
                  transition: 'background 0.1s',
                }}
              >
                <div style={{
                  width: 22, height: 22, borderRadius: 6,
                  border: `3px solid ${selectedExams.includes(exam.id) ? 'var(--toon-primary)' : 'var(--toon-border)'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: selectedExams.includes(exam.id) ? 'var(--toon-primary)' : '#fff',
                  color: '#fff', flexShrink: 0,
                }}>
                  {selectedExams.includes(exam.id) && <Check size={14} />}
                </div>
                <span>{exam.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default ExamSelector
