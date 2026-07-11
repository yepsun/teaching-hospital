import { UserCircle, GraduationCap, Gamepad2 } from 'lucide-react'

function TabSwitcher({ activeTab, setActiveTab, availableTabs = ['vsp', 'adventure', 'exam'] }) {
  return (
    <div className="tab-switcher">
      {availableTabs.includes('vsp') && (
        <button
          className={`tab-btn ${activeTab === 'vsp' ? 'active' : ''}`}
          onClick={() => setActiveTab('vsp')}
        >
          <UserCircle size={20} />
          <span>虚拟标准病人</span>
        </button>
      )}
      {availableTabs.includes('adventure') && (
        <button
          className={`tab-btn ${activeTab === 'adventure' ? 'active' : ''}`}
          onClick={() => setActiveTab('adventure')}
        >
          <Gamepad2 size={20} />
          <span>病房思维</span>
        </button>
      )}
      {availableTabs.includes('exam') && (
        <button
          className={`tab-btn ${activeTab === 'exam' ? 'active' : ''}`}
          onClick={() => setActiveTab('exam')}
        >
          <GraduationCap size={20} />
          <span>临床考核官</span>
        </button>
      )}
    </div>
  )
}

export default TabSwitcher
