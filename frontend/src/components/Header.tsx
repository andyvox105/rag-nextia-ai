import type { Role, User } from '../types'

export type AppTab = 'ask' | 'documents'

interface HeaderProps {
  user: User
  activeTab: AppTab
  isSwitchingRole: boolean
  onNavigate: (tab: AppTab) => void
  onSwitchRole: (role: Role) => void
  onOpenArchitecture?: () => void
  onLogout: () => void
}

const ROLES: Role[] = ['public', 'staff', 'admin']

const ROLE_STYLES: Record<Role, { active: string; label: string }> = {
  public: {
    active: 'bg-emerald-600 text-white shadow-xs',
    label: 'Public',
  },
  staff: {
    active: 'bg-indigo-600 text-white shadow-xs',
    label: 'Staff',
  },
  admin: {
    active: 'bg-amber-600 text-white shadow-xs',
    label: 'Admin',
  },
}

export function Header({
  user,
  activeTab,
  isSwitchingRole,
  onNavigate,
  onSwitchRole,
  onOpenArchitecture,
  onLogout,
}: HeaderProps) {
  const canViewDocuments = user.role === 'staff' || user.role === 'admin'

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-5">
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
              <span className="hidden text-xs text-slate-500 md:block">Grounded RAG &amp; Citation Audit</span>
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
            {onOpenArchitecture && (
              <button
                type="button"
                onClick={onOpenArchitecture}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-indigo-700 transition-colors hover:bg-indigo-50"
              >
                Architecture &amp; Eval
              </button>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            role="group"
            aria-label="Switch demo role"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
          >
            {ROLES.map((role) => {
              const active = user.role === role
              return (
                <button
                  key={role}
                  type="button"
                  disabled={isSwitchingRole || active}
                  onClick={() => onSwitchRole(role)}
                  title={`Switch to ${ROLE_STYLES[role].label} persona`}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? ROLE_STYLES[role].active
                      : 'text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50'
                  }`}
                >
                  {ROLE_STYLES[role].label}
                </button>
              )
            })}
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
