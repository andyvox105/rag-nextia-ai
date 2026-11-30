import type { Role, User } from '../types'

export type AppTab = 'ask' | 'documents'

interface HeaderProps {
  user: User
  activeTab: AppTab
  onNavigate: (tab: AppTab) => void
  onLogout: () => void
}

const ROLE_STYLES: Record<Role, { badge: string; label: string }> = {
  public: {
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    label: 'Public',
  },
  staff: {
    badge: 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20',
    label: 'Staff',
  },
  admin: {
    badge: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25',
    label: 'Admin',
  },
}

export function Header({ user, activeTab, onNavigate, onLogout }: HeaderProps) {
  const canViewDocuments = user.role === 'staff' || user.role === 'admin'
  const roleStyle = ROLE_STYLES[user.role]

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onNavigate('ask')}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-sm font-semibold text-white">
              PA
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-semibold text-slate-900">Policy Assistant</span>
              <span className="hidden text-xs text-slate-500 sm:block">Grounded RAG &amp; Citation Audit</span>
            </div>
          </button>

          <nav aria-label="Main navigation" className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNavigate('ask')}
              aria-current={activeTab === 'ask' ? 'page' : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                activeTab === 'ask'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              Ask
            </button>
            {canViewDocuments && (
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                aria-current={activeTab === 'documents' ? 'page' : undefined}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  activeTab === 'documents'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Documents
              </button>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${roleStyle.badge}`}
            >
              {roleStyle.label}
            </span>
            <span className="hidden text-sm font-medium text-slate-700 sm:inline">{user.display_name}</span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            Logout
          </button>
        </div>
      </div>
    </header>
  )
}
