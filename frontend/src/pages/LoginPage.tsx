import { useState, type FormEvent } from 'react'
import { ApiError } from '../api/client'
import { useAuth } from '../context/AuthContext'
import type { Role } from '../types'

interface DemoCard {
  role: Role
  title: string
  email: string
  password: string
  badgeClass: string
  ringHoverClass: string
  summary: string
  permissions: string[]
}

const DEMO_CARDS: DemoCard[] = [
  {
    role: 'public',
    title: 'Public Visitor',
    email: 'public@demo.local',
    password: 'public-demo',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    ringHoverClass: 'hover:border-emerald-400 hover:ring-emerald-100',
    summary: 'External customer persona with strict public-only data isolation.',
    permissions: [
      'Ask questions over public customer policies only (audience="public")',
      'Curated public RAG presets (staff-only presets hidden)',
      'Documents management tab hidden; staff chunks return 403',
    ],
  },
  {
    role: 'staff',
    title: 'Staff Member',
    email: 'staff@demo.local',
    password: 'staff-demo',
    badgeClass: 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20',
    ringHoverClass: 'hover:border-indigo-400 hover:ring-indigo-100',
    summary: 'Internal employee persona with access to internal policies and corpus inspection.',
    permissions: [
      'Ask across both public and internal staff policies (audience="staff")',
      'All RAG challenge presets available',
      'Read-only Documents inventory & chunk inspector (no upload/delete)',
    ],
  },
  {
    role: 'admin',
    title: 'Administrator',
    email: 'admin@demo.local',
    password: 'admin-demo',
    badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25',
    ringHoverClass: 'hover:border-amber-400 hover:ring-amber-100',
    summary: 'Knowledge-base administrator with live document ingestion and cleanup.',
    permissions: [
      'Full Staff query & document inspection capabilities',
      'Upload new .md, .html, or .pdf policies with live index re-sync',
      'Delete uploaded documents (built-in demo corpus stays protected)',
    ],
  },
]

export function LoginPage() {
  const { login, sessionNotice, clearSessionNotice } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [activeDemoRole, setActiveDemoRole] = useState<Role | null>(null)

  async function performLogin(targetEmail: string, targetPassword: string, demoRole: Role | null = null) {
    setError(null)
    clearSessionNotice()
    setSubmitting(true)
    setActiveDemoRole(demoRole)
    try {
      await login(targetEmail, targetPassword)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail || 'Invalid email or password')
      } else {
        setError('Unable to reach the server. Please try again.')
      }
    } finally {
      setSubmitting(false)
      setActiveDemoRole(null)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError('Please enter both email and password.')
      return
    }
    void performLogin(email, password)
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-lg font-bold text-white shadow-sm">
            PA
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Policy Assistant</h1>
          <p className="mt-2 text-sm text-slate-600">
            Grounded Policy RAG with temporal filtering (<code className="rounded bg-slate-200/70 px-1 py-0.5 text-xs">as_of</code>),
            role-based access control, and claim-level citation verification.
          </p>
        </div>

        {sessionNotice && (
          <div
            role="status"
            className="mx-auto mb-6 max-w-3xl rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            {sessionNotice}
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-12">
          {/* Standard email/password login */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 lg:col-span-5">
            <h2 className="text-lg font-semibold text-slate-900">Sign in with credentials</h2>
            <p className="mt-1 text-sm text-slate-500">
              Authenticate against the backend to receive a signed JWT session.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@demo.local"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && activeDemoRole === null ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          </section>

          {/* 1-click Quick Demo Login cards */}
          <section className="lg:col-span-7">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Quick Demo Login</h2>
              <span className="text-xs text-slate-500">1-click persona sign-in</span>
            </div>

            <div className="grid gap-4">
              {DEMO_CARDS.map((card) => {
                const isCardLoading = submitting && activeDemoRole === card.role
                return (
                  <button
                    key={card.role}
                    type="button"
                    disabled={submitting}
                    onClick={() => void performLogin(card.email, card.password, card.role)}
                    className={`group w-full rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs ring-2 ring-transparent transition-all disabled:cursor-not-allowed disabled:opacity-60 ${card.ringHoverClass}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${card.badgeClass}`}
                        >
                          {card.role}
                        </span>
                        <span className="text-base font-semibold text-slate-900">{card.title}</span>
                      </div>
                      <span className="text-xs font-medium text-slate-500 group-hover:text-slate-900">
                        {isCardLoading ? 'Signing in…' : `Sign in as ${card.role} →`}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-slate-500">
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{card.email}</code>
                      {' · '}
                      {card.summary}
                    </p>

                    <ul className="mt-3 space-y-1 text-xs text-slate-600">
                      {card.permissions.map((perm) => (
                        <li key={perm} className="flex items-start gap-2">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                          <span>{perm}</span>
                        </li>
                      ))}
                    </ul>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
