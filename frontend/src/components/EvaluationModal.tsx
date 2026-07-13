import { X, FileText, Loader2, Star, AlertTriangle, CheckCircle, TrendingUp, Target } from 'lucide-react'
import type { StructuredEvaluation } from '../types'
import CompetencyRadar from './CompetencyRadar'
import RadarChart from './RadarChart'

interface EvaluationModalProps {
  isOpen: boolean;
  onClose: () => void;
  evaluation?: string;
  structured?: StructuredEvaluation | null;
  isLoading: boolean;
  variant?: 'default' | 'cartoon';
}

function EvaluationModal({ isOpen, onClose, evaluation, structured, isLoading, variant = 'default' }: EvaluationModalProps) {
  if (!isOpen) return null

  const isCartoon = variant === 'cartoon'

  const getRatingColor = (rating: string) => {
    switch (rating) {
      case '优秀': return isCartoon ? '#6BC4B3' : '#22c55e'
      case '良好': return isCartoon ? '#4ECDC4' : '#3b82f6'
      case '合格': return isCartoon ? '#F5B041' : '#eab308'
      case '边缘': return isCartoon ? '#FF6B6B' : '#f97316'
      case '不及格': return isCartoon ? '#E05555' : '#ef4444'
      default: return isCartoon ? '#B2BEC3' : '#6b7280'
    }
  }

  const getVerdictColor = (verdict: string) => {
    switch (verdict) {
      case 'met': return isCartoon ? '#6BC4B3' : '#22c55e'
      case 'partially-met': return isCartoon ? '#F5B041' : '#eab308'
      case 'missed': return isCartoon ? '#FF6B6B' : '#ef4444'
      default: return isCartoon ? '#B2BEC3' : '#6b7280'
    }
  }

  const getVerdictLabel = (verdict: string) => {
    switch (verdict) {
      case 'met': return '达到'
      case 'partially-met': return '部分达到'
      case 'missed': return '未达'
      default: return verdict
    }
  }

  return (
    <div className={isCartoon ? 'toon-modal-overlay' : 'modal-overlay'} onClick={onClose}>
      <div className={isCartoon ? 'toon-modal toon-modal-wide' : 'modal-content'} onClick={(e) => e.stopPropagation()}>
        <div className={isCartoon ? 'toon-modal-header' : 'modal-header'}>
          <div className="modal-title">
            <FileText size={24} />
            <h2>考官评估报告</h2>
          </div>
          <button className={isCartoon ? 'toon-modal-close' : 'modal-close'} onClick={onClose}>
            <X size={24} />
          </button>
        </div>
        <div className={isCartoon ? 'toon-modal-body' : 'modal-body'}>
          {isLoading ? (
            <div className="loading-container">
              <Loader2 size={48} className="loading-spinner" />
              <p className="loading-text">正在生成评估报告，请稍候...</p>
            </div>
          ) : structured ? (
            <div className="structured-evaluation" style={{ color: isCartoon ? 'var(--toon-text)' : undefined }}>
              {/* 总体评级 */}
              <div className="rating-badge" style={{
                backgroundColor: getRatingColor(structured.global_rating),
                border: isCartoon ? '3px solid var(--toon-border)' : undefined,
                boxShadow: isCartoon ? 'var(--toon-shadow-sm)' : undefined,
                fontFamily: isCartoon ? 'var(--toon-font-display)' : undefined,
              }}>
                {structured.global_rating}
              </div>

              {/* 胜任力雷达图 */}
              {structured.competency_scores && (
                <div className="evaluation-section competency-radar" style={{
                  background: isCartoon ? '#fff' : '#f8f9fa',
                  padding: 16,
                  borderRadius: isCartoon ? 16 : 12,
                  border: isCartoon ? '3px solid var(--toon-border)' : undefined,
                  boxShadow: isCartoon ? 'var(--toon-shadow-sm)' : undefined,
                }}>
                  <h3><Target size={18} /> 胜任力雷达图</h3>
                  <CompetencyRadar radar={structured.competency_scores} />
                </div>
              )}

              {/* 六维雷达图 */}
              {structured.domain_scores && Object.entries(structured.domain_scores).length > 0 && (
                <div className="evaluation-section" style={{
                  background: isCartoon ? '#fff' : '#f8f9fa',
                  padding: 16,
                  borderRadius: isCartoon ? 16 : 12,
                  border: isCartoon ? '3px solid var(--toon-border)' : undefined,
                  boxShadow: isCartoon ? 'var(--toon-shadow-sm)' : undefined,
                }}>
                  <h3><TrendingUp size={18} /> 六维雷达图</h3>
                  <RadarChart data={structured.domain_scores} />
                </div>
              )}

              {/* 维度评分 */}
              {structured.domain_scores && Object.entries(structured.domain_scores).length > 0 && (
                <div className="domain-scores">
                  <h3><TrendingUp size={18} /> 各维度评分</h3>
                  {Object.entries(structured.domain_scores).map(([domain, score]) => (
                    <div key={domain} className="domain-score-item">
                      <div className="domain-header">
                        <span className="domain-name">{domain}</span>
                        <span className="domain-value">
                          {score.raw.toFixed(1)} / {score.max}
                        </span>
                      </div>
                      <div className={isCartoon ? 'toon-radar-track' : 'domain-bar-bg'}>
                        <div
                          className={isCartoon ? 'toon-radar-fill' : 'domain-bar-fill'}
                          style={{
                            width: `${Math.min(100, (score.raw / score.max) * 100)}%`,
                            backgroundColor: getVerdictColor(score.verdict)
                          }}
                        />
                      </div>
                      <span className="domain-verdict" style={{ color: getVerdictColor(score.verdict), fontWeight: 700 }}>
                        {getVerdictLabel(score.verdict)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* 薄弱标签 */}
              {structured.weak_tags && structured.weak_tags.length > 0 && (
                <div className="evaluation-section weak-tags">
                  <h3><AlertTriangle size={18} /> 薄弱环节</h3>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {structured.weak_tags.map((tag, i) => (
                      <span key={i} className={isCartoon ? 'toon-tag' : ''} style={isCartoon ? {} : { fontSize: 13, padding: '6px 12px', background: '#fff3cd', color: '#856404', borderRadius: 12, border: '1px solid #ffeeba' }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <p style={{ fontSize: 12, color: isCartoon ? 'var(--toon-text)' : '#856404', marginTop: 8, fontWeight: 700 }}>
                    系统将在下一位病人中针对性地训练这些薄弱点。
                  </p>
                </div>
              )}

              {/* 亮点 */}
              {structured.highlights && structured.highlights.length > 0 && (
                <div className="evaluation-section highlights">
                  <h3><CheckCircle size={18} /> 亮点</h3>
                  <ul>
                    {structured.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 改进建议 */}
              {structured.improvements && structured.improvements.length > 0 && (
                <div className="evaluation-section improvements">
                  <h3><TrendingUp size={18} /> 改进建议</h3>
                  <ul>
                    {structured.improvements.map((imp, i) => (
                      <li key={i}>{imp}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 安全隐患 */}
              {structured.safety_breach && (
                <div className="evaluation-section safety-breach">
                  <h3><AlertTriangle size={18} /> 安全隐患</h3>
                  <p><strong>严重程度：</strong>{structured.safety_breach.severity}</p>
                  <p>{structured.safety_breach.description}</p>
                </div>
              )}

              {/* 总体评语 */}
              {structured.narrative && (
                <div className="evaluation-section narrative">
                  <h3><Star size={18} /> 总体评语</h3>
                  <p>{structured.narrative}</p>
                </div>
              )}
            </div>
          ) : evaluation ? (
            <pre className="evaluation-text">{evaluation}</pre>
          ) : (
            <p className="no-evaluation">暂无评估内容</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default EvaluationModal
