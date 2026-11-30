import { useAuth } from '../context/AuthContext'

export function DocumentsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Documents Inventory</h1>
            <p className="mt-1 text-sm text-slate-600">
              Documents &amp; chunk inspector placeholder — to be implemented in ticket 09.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            {isAdmin ? 'Admin mode (upload & delete enabled)' : 'Read-only mode'}
          </span>
        </div>
      </div>
    </main>
  )
}
