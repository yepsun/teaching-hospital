import { useState, useEffect } from 'react'
import './App.css'
import ModeSelectScreen from './components/ModeSelectScreen'
import OutpatientMode from './components/OutpatientMode'
import EmergencyMode from './components/EmergencyMode'
import ExamMode from './components/ExamMode'
import AdventureMode from './components/AdventureMode'
import OutpatientEditor from './components/OutpatientEditor'
import EmergencyEditor from './components/EmergencyEditor'
import ExamEditor from './components/ExamEditor'
import AdventureEditor from './components/AdventureEditor'
import UserManager from './components/UserManager'
import CasePoolManager from './components/CasePoolManager'
import EmergencyCasePoolManager from './components/EmergencyCasePoolManager'
import AuthModal from './components/AuthModal'
import { User, LogOut, Settings, Edit3, FileEdit, Map, Users, ArrowLeft, FileText } from 'lucide-react'

function App() {
  const [currentView, setCurrentView] = useState('home')
  const [user, setUser] = useState(null)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [adminMenuOpen, setAdminMenuOpen] = useState(false)

  // 检查用户是否有各编辑权限
  const canEditVSP = user?.auth_VSP_edit === 'yes'
  const canEditExam = user?.auth_exam_edit === 'yes'
  const canEditWard = user?.auth_ward_edit === 'yes'
  const canEditOutpatient = user?.auth_outpatient_edit === 'yes'
  const canEditEmergency = user?.auth_emergency_edit === 'yes'
  const isAdmin = user?.auth_administrator === 'yes'
  const showAdminMenu = canEditExam || canEditWard || canEditOutpatient || canEditEmergency || isAdmin

  // 检查本地存储的登录状态
  useEffect(() => {
    const storedUser = localStorage.getItem('user')
    if (storedUser) {
      try {
        const parsedUser = JSON.parse(storedUser)
        // 确保权限字段存在，如果不存在则设置默认值
        const userWithDefaults = {
          ...parsedUser,
          auth_outpatient: parsedUser.auth_outpatient || 'yes',
          auth_emergency: parsedUser.auth_emergency || 'yes',
          auth_outpatient_edit: parsedUser.auth_outpatient_edit || 'no',
          auth_emergency_edit: parsedUser.auth_emergency_edit || 'no',
          auth_ward: parsedUser.auth_ward || 'yes',
          auth_exam: parsedUser.auth_exam || 'yes',
          auth_VSP_edit: parsedUser.auth_VSP_edit || 'no',
          auth_exam_edit: parsedUser.auth_exam_edit || 'no',
          auth_ward_edit: parsedUser.auth_ward_edit || 'no',
          auth_administrator: parsedUser.auth_administrator || 'no'
        }
        setUser(userWithDefaults)
      } catch (e) {
        localStorage.removeItem('user')
      }
    } else {
      // 未登录，显示登录弹窗
      setIsAuthModalOpen(true)
    }
  }, [])

  const handleLoginSuccess = (userData) => {
    const userWithDefaults = {
      ...userData,
        auth_outpatient: userData.auth_outpatient || 'yes',
        auth_emergency: userData.auth_emergency || 'yes',
        auth_outpatient_edit: userData.auth_outpatient_edit || 'no',
        auth_emergency_edit: userData.auth_emergency_edit || 'no',
        auth_ward: userData.auth_ward || 'yes',
      auth_exam: userData.auth_exam || 'yes',
      auth_VSP_edit: userData.auth_VSP_edit || 'no',
      auth_exam_edit: userData.auth_exam_edit || 'no',
      auth_ward_edit: userData.auth_ward_edit || 'no',
      auth_administrator: userData.auth_administrator || 'no'
    }
    setUser(userWithDefaults)
    setCurrentView('home')
  }

  const handleLogout = () => {
    localStorage.removeItem('user')
    setUser(null)
    setIsAuthModalOpen(true)
  }

  const handleBackToHome = () => setCurrentView('home')

  const renderContent = () => {
    if (!user) {
      return (
        <div className="not-logged-in">
          <p>请先登录以使用系统</p>
          <button className="btn btn-start" onClick={() => setIsAuthModalOpen(true)}>
            去登录
          </button>
        </div>
      )
    }

    switch (currentView) {
      case 'outpatient':
        return <OutpatientMode user={user} onBack={handleBackToHome} />
      case 'emergency':
        return <EmergencyMode user={user} onBack={handleBackToHome} />
      case 'adventure':
        return user.auth_ward === 'yes' ? <AdventureMode user={user} onBack={handleBackToHome} /> : <div className="no-permission">您没有冒险游戏模式的权限</div>
      case 'exam':
        return user.auth_exam === 'yes' ? <ExamMode user={user} /> : <div className="no-permission">您没有考试模式的权限</div>
      case 'outpatient-editor':
        return canEditVSP ? <OutpatientEditor user={user} /> : <div className="no-permission">您没有编辑门诊病例的权限</div>
      case 'emergency-editor':
        return canEditVSP ? <EmergencyEditor user={user} /> : <div className="no-permission">您没有编辑急诊病例的权限</div>
      case 'exam-editor':
        return canEditExam ? <ExamEditor user={user} /> : <div className="no-permission">您没有编辑Exam病例的权限</div>
      case 'adventure-editor':
        return canEditWard ? <AdventureEditor user={user} /> : <div className="no-permission">您没有编辑Adventure的权限</div>
      case 'user-manager':
        return isAdmin ? <UserManager user={user} onBack={handleBackToHome} /> : <div className="no-permission">您没有用户管理权限</div>
      case 'case-pool-manager':
        return (isAdmin || canEditOutpatient) ? <CasePoolManager user={user} onBack={handleBackToHome} /> : <div className="no-permission">您没有病例管理权限</div>
      case 'emergency-case-pool-manager':
        return (isAdmin || canEditEmergency) ? <EmergencyCasePoolManager user={user} onBack={handleBackToHome} /> : <div className="no-permission">您没有急诊病例管理权限</div>
      default:
        return (
          <ModeSelectScreen
            user={user}
            onSelectMode={(mode) => setCurrentView(mode)}
          />
        )
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1>医启三阶——AI教学医院</h1>
          </div>
          {user ? (
            <div className="user-info" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="user-name">
                <User size={16} />
                {user.name} ({user.personnel})
              </span>
              {showAdminMenu && (
                <div style={{ position: 'relative' }}>
                  <button
                    className="logout-btn"
                    onClick={() => setAdminMenuOpen(!adminMenuOpen)}
                    title="管理工具"
                    style={{ background: adminMenuOpen ? 'var(--toon-accent, #ffeaa7)' : undefined }}
                  >
                    <Settings size={16} />
                    管理
                  </button>
                  {adminMenuOpen && (
                    <div style={{
                      position: 'absolute',
                      top: '100%',
                      right: 0,
                      marginTop: 4,
                      background: '#fff',
                      border: '2px solid var(--toon-border, #2D3436)',
                      borderRadius: 12,
                      padding: '8px 0',
                      minWidth: 180,
                      boxShadow: '4px 4px 0 var(--toon-border, #2D3436)',
                      zIndex: 100,
                    }}>
                      {isAdmin && (
                        <button className="dropdown-item" onClick={() => { setCurrentView('user-manager'); setAdminMenuOpen(false) }}>
                          <Users size={16} /> 用户管理
                        </button>
                      )}
                      {(isAdmin || canEditOutpatient) && (
                        <button className="dropdown-item" onClick={() => { setCurrentView('case-pool-manager'); setAdminMenuOpen(false) }}>
                          <FileText size={16} /> 门诊病例管理
                        </button>
                      )}
                      {(isAdmin || canEditEmergency) && (
                        <button className="dropdown-item" onClick={() => { setCurrentView('emergency-case-pool-manager'); setAdminMenuOpen(false) }}>
                          <FileText size={16} /> 急诊病例管理
                        </button>
                      )}
                      {canEditWard && (
                        <button className="dropdown-item" onClick={() => { setCurrentView('adventure-editor'); setAdminMenuOpen(false) }}>
                          <Map size={16} /> 病房思维病例
                        </button>
                      )}
                      {canEditExam && (
                        <button className="dropdown-item" onClick={() => { setCurrentView('exam-editor'); setAdminMenuOpen(false) }}>
                          <FileEdit size={16} /> 考试病例
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              <button className="logout-btn" onClick={handleLogout}>
                <LogOut size={16} />
                退出
              </button>
            </div>
          ) : (
            <button className="login-btn" onClick={() => setIsAuthModalOpen(true)}>
              <User size={16} />
              登录
            </button>
          )}
        </div>
      </header>

      {/* Click-outside to close admin menu */}
      {adminMenuOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99 }}
          onClick={() => setAdminMenuOpen(false)}
        />
      )}

      {renderContent()}

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        requireAuth={!user}
      />
    </div>
  )
}

export default App
