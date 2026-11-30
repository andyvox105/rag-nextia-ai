import { useAuth } from '../context/AuthContext'

export function AskPage() {
  const { user } = useAuth()
  const audience = user?.role === 'public' ? 'public' : 'staff'

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Ask &amp; Citation Verification</h1>
            <p className="mt-1 text-sm text-slate-600">
              Query workspace placeholder — to be implemented in tickets 07 &amp; 08.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            Active audience: {audience}
          </span>
        </div>
      </div>
    </main>
  )
}
