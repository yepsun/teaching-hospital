import { ClipboardList } from 'lucide-react'

function CaseSelector({ cases, selectedCase, setSelectedCase, disabled }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label className="toon-section-label">
        <ClipboardList size={18} />
        选择病例：
      </label>
      <select
        value={selectedCase?.id || ''}
        onChange={(e) => {
          const caseId = parseInt(e.target.value)
          const selected = cases.find(c => c.id === caseId)
          setSelectedCase(selected)
        }}
        disabled={disabled}
        className="toon-select"
      >
        {cases.map((caseItem) => (
          <option key={caseItem.id} value={caseItem.id}>
            {caseItem.name}
          </option>
        ))}
      </select>
    </div>
  )
}

export default CaseSelector
