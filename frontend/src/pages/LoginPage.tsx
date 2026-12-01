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
      'Public customer policies only (audience="public")',
      'Curated public RAG presets (staff-only hidden)',
      'Documents tab hidden; staff chunks return 403',
    ],
    permissionsVi: [
      'Chỉ hỏi đáp trên tài liệu công khai (audience="public")',
      'Chỉ hiển thị các mẫu câu hỏi an toàn cho công khai',
      'Ẩn tab Tài liệu; truy cập đoạn nội bộ trả 403',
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
    summaryEn: 'Internal employee with full policy access and corpus inspection.',
    summaryVi: 'Nhân viên nội bộ, truy cập toàn bộ chính sách công khai & nội bộ và xem kho tài liệu.',
    permissionsEn: [
      'Public + internal staff policies (audience="staff")',
      'All RAG challenge presets unlocked',
      'Read-only Documents inventory & chunk inspector',
    ],
    permissionsVi: [
      'Hỏi đáp cả tài liệu công khai & nội bộ (audience="staff")',
      'Mở khóa đầy đủ mọi kịch bản thử thách RAG',
      'Xem kho tài liệu & kiểm tra chunk (chỉ đọc)',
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
    summaryEn: 'Knowledge-base admin with live document ingestion and cleanup.',
    summaryVi: 'Quản trị kho tri thức với quyền tải lên, lập chỉ mục trực tiếp và dọn dẹp tài liệu demo.',
    permissionsEn: [
      'Full Staff query & document inspection access',
      'Upload .md, .html, .pdf (≤ 1 MB, ≤ 5 PDF pages)',
      'Delete demo uploads (built-in corpus 403 protected)',
    ],
    permissionsVi: [
      'Đầy đủ quyền hỏi đáp & xem tài liệu như Staff',
      'Tải lên .md, .html, .pdf (≤ 1 MB, ≤ 5 trang PDF)',
      'Xóa tài liệu demo (tài liệu gốc được bảo vệ 403)',
    ],
  },
]

export function LoginPage() {
  const { login, sessionNotice, clearSessionNotice } = useAuth()
  const { locale, t } = useLocale()
  const [manualOpen, setManualOpen] = useState(false)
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
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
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

        {/* Primary hero: 3 centered 1-click Demo Persona cards */}
        <section aria-label={t('Quick Demo Login', 'Đăng nhập nhanh theo vai trò')}>
          <div className="mb-4 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              {t('Choose a Demo Persona (1-Click Signed JWT)', 'Chọn vai trò Demo (1 lần bấm — Cấp JWT thật)')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t(
                'Each role authenticates against FastAPI and enforces server-side RBAC during retrieval.',
                'Mỗi vai trò đều xác thực qua FastAPI và áp đặt phân quyền RBAC ngay ở tầng truy xuất.',
              )}
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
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
                  className={`group flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs ring-2 ring-transparent transition-all disabled:cursor-not-allowed disabled:opacity-60 ${card.ringHoverClass}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${card.badgeClass}`}
                      >
                        {card.role}
                      </span>
                      <span className="text-xs font-medium text-slate-400 group-hover:text-slate-900">
                        {isCardLoading ? t('Signing in…', 'Đang vào…') : '→'}
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-base font-semibold text-slate-900">{title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{summary}</p>

                    <ul className="mt-3.5 space-y-1.5 text-xs text-slate-600">
                      {permissions.map((perm) => (
                        <li key={perm} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                          <span>{perm}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-700 group-hover:text-slate-900">
                    {isCardLoading
                      ? t('Authenticating…', 'Đang xác thực…')
                      : t(`Continue as ${title} →`, `Tiếp tục với ${title} →`)}
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* Secondary collapsible manual JWT login for technical reviewers */}
        <div className="mx-auto mt-8 max-w-lg">
          <div className="text-center">
            <button
              type="button"
              aria-expanded={manualOpen}
              aria-controls="manual-jwt-login-panel"
              onClick={() => setManualOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900"
            >
              <span>
                {t(
                  'Or sign in manually with Email & Password (Test JWT Auth API)',
                  'Hoặc đăng nhập thủ công bằng Email & Mật khẩu (Kiểm thử API JWT)',
                )}
              </span>
              <span aria-hidden="true" className="text-[10px]">
                {manualOpen ? '▲' : '▼'}
              </span>
            </button>
          </div>

          {manualOpen && (
            <section
              id="manual-jwt-login-panel"
              className="mt-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                {t('Manual Credential Sign-In (POST /api/auth/login)', 'Đăng nhập thủ công (POST /api/auth/login)')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t(
                  'Test valid demo credentials or enter wrong values to verify server-side 401 rejection.',
                  'Thử tài khoản demo hợp lệ hoặc nhập sai mật khẩu để kiểm chứng backend từ chối 401.',
                )}
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-4 space-y-3.5" noValidate>
                <div>
                  <label htmlFor="email" className="block text-xs font-medium text-slate-700">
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
                  <label htmlFor="password" className="block text-xs font-medium text-slate-700">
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
                  className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting && activeDemoRole === null
                    ? t('Signing in…', 'Đang đăng nhập…')
                    : t('Sign in', 'Đăng nhập')}
                </button>
              </form>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {t('Demo Credentials (Click to Fill)', 'Tài khoản Demo (Bấm để điền)')}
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
          )}
        </div>
      </div>
    </div>
  )
}
