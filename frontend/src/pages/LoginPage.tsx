import { useState, type FormEvent } from 'react'
import { ApiError } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { LocaleToggle, useLocale } from '../context/LocaleContext'
import type { Role } from '../types'

interface DemoCard {
  role: Role
  titleEn: string
  titleVi: string
  email: string
  password: string
  badgeClass: string
  ringHoverClass: string
  summaryEn: string
  summaryVi: string
  permissionsEn: string[]
  permissionsVi: string[]
}

const DEMO_CARDS: DemoCard[] = [
  {
    role: 'public',
    titleEn: 'Public Visitor',
    titleVi: 'Khách Public',
    email: 'public@demo.local',
    password: 'public-demo',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    ringHoverClass: 'hover:border-emerald-400 hover:ring-emerald-100',
    summaryEn: 'External customer persona with strict public-only data isolation.',
    summaryVi: 'Khách hàng bên ngoài, chỉ truy cập tài liệu công khai (cách ly tuyệt đối dữ liệu nội bộ).',
    permissionsEn: [
      'Ask questions over public customer policies only (audience="public")',
      'Curated public RAG presets (staff-only presets hidden)',
      'Documents management tab hidden; staff chunks return 403',
    ],
    permissionsVi: [
      'Chỉ hỏi đáp trên tài liệu chính sách công khai (audience="public")',
      'Chỉ hiển thị các câu hỏi mẫu an toàn cho công khai',
      'Ẩn mục Quản lý tài liệu; mọi truy cập đoạn nội bộ bị chặn 403',
    ],
  },
  {
    role: 'staff',
    titleEn: 'Staff Member',
    titleVi: 'Nhân viên (Staff)',
    email: 'staff@demo.local',
    password: 'staff-demo',
    badgeClass: 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20',
    ringHoverClass: 'hover:border-indigo-400 hover:ring-indigo-100',
    summaryEn: 'Internal employee persona with access to internal policies and corpus inspection.',
    summaryVi: 'Nhân viên nội bộ, truy cập toàn bộ chính sách công khai & nội bộ và xem kho tài liệu.',
    permissionsEn: [
      'Ask across both public and internal staff policies (audience="staff")',
      'All RAG challenge presets available',
      'Read-only Documents inventory & chunk inspector (no upload/delete)',
    ],
    permissionsVi: [
      'Hỏi đáp trên cả tài liệu công khai lẫn quy trình nội bộ (audience="staff")',
      'Sử dụng đầy đủ mọi kịch bản thử thách RAG',
      'Xem danh mục tài liệu & kiểm tra chunk (chỉ đọc, không tải lên/xóa)',
    ],
  },
  {
    role: 'admin',
    titleEn: 'Administrator',
    titleVi: 'Quản trị viên (Admin)',
    email: 'admin@demo.local',
    password: 'admin-demo',
    badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25',
    ringHoverClass: 'hover:border-amber-400 hover:ring-amber-100',
    summaryEn: 'Knowledge-base administrator with live document ingestion and cleanup.',
    summaryVi: 'Quản trị kho tri thức với quyền tải lên, lập chỉ mục trực tiếp và dọn dẹp tài liệu demo.',
    permissionsEn: [
      'Full Staff query & document inspection capabilities',
      'Upload new .md, .html, or .pdf policies (≤ 1 MB, ≤ 5 PDF pages)',
      'Delete uploaded documents (built-in demo corpus stays 403 protected)',
    ],
    permissionsVi: [
      'Đầy đủ quyền hỏi đáp & xem tài liệu như nhân viên (Staff)',
      'Tải lên tài liệu .md, .html, .pdf mới (≤ 1 MB, ≤ 5 trang PDF)',
      'Xóa tài liệu demo đã tải lên (bộ tài liệu gốc được bảo vệ 403)',
    ],
  },
]

export function LoginPage() {
  const { login, sessionNotice, clearSessionNotice } = useAuth()
  const { locale, t } = useLocale()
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
        setError(err.detail || t('Invalid email or password', 'Email hoặc mật khẩu không đúng'))
      } else {
        setError(t('Unable to reach the server. Please try again.', 'Không thể kết nối máy chủ. Vui lòng thử lại.'))
      }
    } finally {
      setSubmitting(false)
      setActiveDemoRole(null)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError(t('Please enter both email and password.', 'Vui lòng nhập đầy đủ email và mật khẩu.'))
      return
    }
    void performLogin(email, password)
  }

  function fillCredentials(card: DemoCard) {
    setEmail(card.email)
    setPassword(card.password)
    setError(null)
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-4 flex justify-end">
          <LocaleToggle />
        </div>

        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-lg font-bold text-white shadow-sm">
            PA
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Policy Assistant</h1>
          <p className="mt-2 text-sm text-slate-600">
            {t(
              <>
                Grounded Policy RAG with temporal filtering (
                <code className="rounded bg-slate-200/70 px-1 py-0.5 text-xs">as_of</code>), role-based access
                control, and claim-level citation verification.
              </>,
              <>
                Hệ thống RAG chính sách có kiểm chứng trích dẫn cấp mệnh đề, lọc phiên bản theo ngày (
                <code className="rounded bg-slate-200/70 px-1 py-0.5 text-xs">as_of</code>) và phân quyền RBAC.
              </>,
            )}
          </p>
        </div>

        {sessionNotice && (
          <div
            role="status"
            className="mx-auto mb-6 max-w-3xl rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            {t(sessionNotice, 'Phiên đăng nhập của bạn đã hết hạn. Vui lòng đăng nhập lại.')}
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-12">
          {/* Standard email/password login */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 lg:col-span-5">
            <h2 className="text-lg font-semibold text-slate-900">
              {t('Sign in with credentials', 'Đăng nhập bằng tài khoản')}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {t(
                'Authenticate against the backend to receive a signed JWT session.',
                'Xác thực trực tiếp với backend FastAPI để nhận phiên JWT có chữ ký HS256.',
              )}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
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
                  {t('Password', 'Mật khẩu')}
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="staff-demo"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && activeDemoRole === null
                  ? t('Signing in…', 'Đang đăng nhập…')
                  : t('Sign in', 'Đăng nhập')}
              </button>
            </form>

            {/* Visible Demo Credentials helper for manual login testing */}
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {t('Demo Accounts (Click to Fill)', 'Tài khoản Demo (Bấm để điền)')}
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                {DEMO_CARDS.map((card) => (
                  <div
                    key={card.role}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200/80"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold uppercase text-slate-700">{card.role}:</span>{' '}
                      <code className="text-[11px] text-slate-800">{card.email}</code>
                      <span className="mx-1 text-slate-400">/</span>
                      <code className="text-[11px] text-slate-600">{card.password}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => fillCredentials(card)}
                      className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-900 hover:text-white"
                    >
                      {t('Fill', 'Điền')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 1-click Quick Demo Login cards */}
          <section className="lg:col-span-7">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                {t('Quick Demo Login', 'Đăng nhập nhanh Demo')}
              </h2>
              <span className="text-xs text-slate-500">
                {t('1-click persona sign-in', '1 lần bấm theo vai trò')}
              </span>
            </div>

            <div className="grid gap-4">
              {DEMO_CARDS.map((card) => {
                const isCardLoading = submitting && activeDemoRole === card.role
                const title = locale === 'vi' ? card.titleVi : card.titleEn
                const summary = locale === 'vi' ? card.summaryVi : card.summaryEn
                const permissions = locale === 'vi' ? card.permissionsVi : card.permissionsEn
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
                        <span className="text-base font-semibold text-slate-900">{title}</span>
                      </div>
                      <span className="text-xs font-medium text-slate-500 group-hover:text-slate-900">
                        {isCardLoading
                          ? t('Signing in…', 'Đang đăng nhập…')
                          : t(`Sign in as ${card.role} →`, `Vào quyền ${card.role} →`)}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-slate-500">
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{card.email}</code>
                      {' / '}
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{card.password}</code>
                      {' · '}
                      {summary}
                    </p>

                    <ul className="mt-3 space-y-1 text-xs text-slate-600">
                      {permissions.map((perm) => (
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
