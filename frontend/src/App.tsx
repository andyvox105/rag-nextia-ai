import { useCallback, useEffect, useState } from 'react'
import { ArchitectureModal } from './components/ArchitectureModal'
import { Header, type AppTab } from './components/Header'
import { AuthProvider, useAuth } from './context/AuthContext'
import { LocaleProvider } from './context/LocaleContext'
import { AskPage } from './pages/AskPage'
import { DocumentsPage } from './pages/DocumentsPage'
import { LoginPage } from './pages/LoginPage'

function tabFromPathname(pathname: string): AppTab {
  if (pathname === '/documents' || pathname.startsWith('/documents/')) {
    return 'documents'
  }
  return 'ask'
}

function pathForTab(tab: AppTab): string {
  return tab === 'documents' ? '/documents' : '/ask'
}

function AppShell() {
  const { user, isRestoring, isSwitchingRole, switchDemoRole, logout } = useAuth()
  const [activeTab, setActiveTab] = useState<AppTab>(() => tabFromPathname(window.location.pathname))
  const [archOpen, setArchOpen] = useState(false)

  const navigate = useCallback((tab: AppTab, replace = false) => {
    setActiveTab(tab)
    const targetPath = pathForTab(tab)
    if (window.location.pathname !== targetPath) {
      if (replace) {
        window.history.replaceState(null, '', targetPath)
      } else {
        window.history.pushState(null, '', targetPath)
      }
    }
  }, [])

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(tabFromPathname(window.location.pathname))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Sync URL with auth state and enforce role-based tab access.
  useEffect(() => {
    if (isRestoring) return
    if (!user) {
      if (window.location.pathname !== '/login') {
        window.history.replaceState(null, '', '/login')
      }
      return
    }
    const canViewDocuments = user.role === 'staff' || user.role === 'admin'
    if (activeTab === 'documents' && !canViewDocuments) {
      navigate('ask', true)
      return
    }
    if (window.location.pathname === '/login' || window.location.pathname === '/') {
      navigate(activeTab, true)
    }
  }, [user, isRestoring, activeTab, navigate])

  const handleLogout = useCallback(() => {
    logout()
    window.history.replaceState(null, '', '/login')
  }, [logout])

  if (isRestoring) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
          <span className="text-sm font-medium text-slate-700">Restoring session…</span>
        </div>
      </div>
    )
  }

  if (!user) {
    return <LoginPage />
  }

  const showDocuments = activeTab === 'documents' && (user.role === 'staff' || user.role === 'admin')

  return (
    <div className="min-h-screen bg-slate-50">
      <Header
        user={user}
        activeTab={showDocuments ? 'documents' : 'ask'}
        isSwitchingRole={isSwitchingRole}
        onNavigate={navigate}
        onSwitchRole={(role) => void switchDemoRole(role)}
        onOpenArchitecture={() => setArchOpen(true)}
        onLogout={handleLogout}
      />
      {showDocuments ? <DocumentsPage /> : <AskPage />}
      <ArchitectureModal open={archOpen} onClose={() => setArchOpen(false)} />
    </div>
  )
}

export function App() {
  return (
    <LocaleProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </LocaleProvider>
  )
}

export default App
