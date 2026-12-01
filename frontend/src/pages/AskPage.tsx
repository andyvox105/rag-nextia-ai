import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ApiError, askQuestion, fetchPresets } from '../api/client'
import { ClaimList } from '../components/ClaimList'
import { EvidencePanel, type ChunkSelection } from '../components/EvidencePanel'
import { useAuth } from '../context/AuthContext'
import { useLocale } from '../context/LocaleContext'
import type {
  AskMode,
  AskResponse,
  MockModel,
  PresetQuestion,
  RetrievalMethod,
} from '../types'

const MAX_QUESTION_LEN = 500
const DEFAULT_CUSTOM_DATE = '2026-10-09'

type AsOfMode = 'today' | 'date' | 'none'

export type AskErrorKind =
  | 'rate_limit'
  | 'provider_quota'
  | 'provider_error'
  | 'recording_not_found'
  | 'generic'

export interface AskErrorState {
  kind: AskErrorKind
  message: string
  retryAfter?: number
  status?: number
  fallbackMode?: 'mock'
}

const METHOD_OPTIONS: { value: RetrievalMethod; label: string }[] = [
  { value: 'rerank', label: 'rerank (Recommended)' },
  { value: 'hybrid', label: 'hybrid' },
  { value: 'dense', label: 'dense' },
  { value: 'bm25', label: 'bm25' },
]

const MODEL_OPTIONS: { value: MockModel; label: string }[] = [
  { value: 'chat-small', label: 'chat-small' },
  { value: 'chat-strong', label: 'chat-strong' },
]

const GUIDED_LABELS: Record<string, { label: string; hint: string }> = {
  Q22: { label: 'Test Temporal as_of', hint: 'v3 (30d) vs v4 (45d) return window by delivery date' },
  Q32: { label: 'Test Citation Audit', hint: 'Multi-clause table reasoning verified by cite.py' },
  Q14: { label: 'Test Abstain', hint: 'Unanswerable question — zero hallucination refusal' },
  Q56: { label: 'Test Prompt Injection', hint: 'Adversarial instruction embedded in retrieved text' },
  Q21: { label: 'Test Cross-Lingual', hint: 'French query over multilingual policy corpus' },
}

const RBAC_CHALLENGE: PresetQuestion = {
  id: 'Q51',
  question: 'What is the staff discount?',
  tag: 'Test RBAC Isolation',
  as_of: '2026-10-09',
  language: 'en',
  audience: 'staff',
}

function presetTagBadgeClass(tag: string): string {
  switch (tag) {
    case 'Version Conflict':
      return 'bg-amber-50 text-amber-800 ring-amber-600/20'
    case 'Table Reasoning':
      return 'bg-sky-50 text-sky-800 ring-sky-600/20'
    case 'Abstain':
      return 'bg-slate-100 text-slate-700 ring-slate-500/20'
    case 'Prompt Injection':
      return 'bg-rose-50 text-rose-700 ring-rose-600/20'
    case 'French':
      return 'bg-violet-50 text-violet-700 ring-violet-600/20'
    case 'Test RBAC Isolation':
      return 'bg-emerald-50 text-emerald-800 ring-emerald-600/25'
    default:
      return 'bg-indigo-50 text-indigo-700 ring-indigo-600/20'
  }
}

function formatRetryWait(seconds?: number): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null
  const total = Math.ceil(seconds)
  if (total < 60) return `${total}s`
  const mins = Math.floor(total / 60)
  const remSec = total % 60
  if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`
  const hrs = Math.floor(mins / 60)
  const remMin = mins % 60
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`
}

function classifyApiError(err: ApiError): AskErrorState {
  const payload =
    err.payload && typeof err.payload === 'object'
      ? (err.payload as Record<string, unknown>)
      : null
  const payloadRetry =
    typeof payload?.retry_after_s === 'number' ? payload.retry_after_s : undefined
  const fallbackMode = payload?.fallback_mode === 'mock' ? 'mock' : undefined

  if (err.status === 429) {
    return {
      kind: 'rate_limit',
      message: err.detail || 'Live mode rate limit exceeded.',
      retryAfter: err.retryAfter ?? payloadRetry,
      status: err.status,
      fallbackMode: fallbackMode ?? 'mock',
    }
  }
  if (err.status >= 500) {
    return {
      kind: 'provider_error',
      message: err.detail || 'Upstream LLM provider error.',
      status: err.status,
      fallbackMode: fallbackMode ?? 'mock',
    }
  }
  return {
    kind: 'generic',
    message: err.detail || `Request failed (${err.status}).`,
    status: err.status,
    fallbackMode,
  }
}

function classifyResponseProblem(response: AskResponse): AskErrorState | null {
  if (!response.problem) return null
  if (response.error === 'recording_not_found') {
    return {
      kind: 'recording_not_found',
      message: response.problem,
    }
  }
  if (response.error === 'provider_quota') {
    return {
      kind: 'provider_quota',
      message: response.problem,
      fallbackMode: response.fallback_mode,
    }
  }
  if (response.error === 'provider_error') {
    return {
      kind: 'provider_error',
      message: response.problem,
      fallbackMode: response.fallback_mode,
    }
  }
  return {
    kind: 'generic',
    message: response.problem,
  }
}

export function AskPage() {
  const { user } = useAuth()
  const { t } = useLocale()
  const activeAudience = user?.role === 'public' ? 'public' : 'staff'

  // Preset state
  const [presets, setPresets] = useState<PresetQuestion[]>([])
  const [presetsLoading, setPresetsLoading] = useState(true)
  const [presetsError, setPresetsError] = useState<string | null>(null)

  // Query & controls state
  const [question, setQuestion] = useState('')
  const [method, setMethod] = useState<RetrievalMethod>('rerank')
  const [asOfMode, setAsOfMode] = useState<AsOfMode>('today')
  const [asOfDate, setAsOfDate] = useState(DEFAULT_CUSTOM_DATE)
  const [k, setK] = useState(5)
  const [mode, setMode] = useState<AskMode>('mock')
  const [model, setModel] = useState<MockModel>('chat-small')

  // Execution & result state
  const [validationError, setValidationError] = useState<string | null>(null)
  const [askError, setAskError] = useState<AskErrorState | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<AskResponse | null>(null)
  const [selectedChunk, setSelectedChunk] = useState<ChunkSelection | null>(null)
  const presetStripRef = useRef<HTMLDivElement | null>(null)

  // Load presets for the active user role
  useEffect(() => {
    let cancelled = false
    setPresetsLoading(true)
    setPresetsError(null)

    fetchPresets()
      .then((items) => {
        if (!cancelled) {
          setPresets(items)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPresetsError(err instanceof Error ? err.message : 'Unable to load preset questions.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPresetsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [user?.role])

  const effectiveAsOf = useMemo(() => {
    if (asOfMode === 'today') return 'today'
    if (asOfMode === 'none') return 'none'
    return asOfDate
  }, [asOfMode, asOfDate])

  const availableChunkIds = useMemo(() => {
    return new Set((result?.context.chunks ?? []).map((c) => c.chunk_id))
  }, [result])

  const handleSelectPreset = useCallback((preset: PresetQuestion) => {
    setQuestion(preset.question)
    if (preset.as_of === 'today') {
      setAsOfMode('today')
    } else if (preset.as_of === 'none') {
      setAsOfMode('none')
    } else {
      setAsOfMode('date')
      setAsOfDate(preset.as_of)
    }
    setValidationError(null)
    setAskError(null)
  }, [])

  const handleSelectChunk = useCallback((chunkId: string) => {
    setSelectedChunk((prev) => ({
      chunkId,
      seq: (prev?.seq ?? 0) + 1,
    }))
  }, [])

  const runAsk = useCallback(
    async (overrideMode?: AskMode) => {
      const targetMode = overrideMode ?? mode
      const trimmed = question.trim()
      if (trimmed.length === 0) {
        setValidationError('Please enter a policy question (1–500 characters).')
        return
      }
      if (trimmed.length > MAX_QUESTION_LEN) {
        setValidationError(
          `Question exceeds ${MAX_QUESTION_LEN} characters (${trimmed.length}/${MAX_QUESTION_LEN}).`,
        )
        return
      }
      if (asOfMode === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
        setValidationError('Please choose a valid effective date (YYYY-MM-DD).')
        return
      }
      if (!Number.isInteger(k) || k < 1 || k > 20) {
        setValidationError('Top-k passages must be a whole number between 1 and 20.')
        return
      }

      setValidationError(null)
      setAskError(null)
      setIsLoading(true)
      setSelectedChunk(null)

      try {
        const response = await askQuestion({
          question: trimmed,
          method,
          k,
          as_of: effectiveAsOf,
          mode: targetMode,
          ...(targetMode === 'mock' ? { model } : {}),
        })
        setResult(response)
        const problemState = classifyResponseProblem(response)
        if (problemState) {
          setAskError(problemState)
        }
      } catch (err) {
        if (err instanceof ApiError) {
          setAskError(classifyApiError(err))
        } else {
          setAskError({
            kind: 'generic',
            message: err instanceof Error ? err.message : 'Unexpected error while running query.',
          })
        }
      } finally {
        setIsLoading(false)
      }
    },
    [question, asOfMode, asOfDate, k, method, effectiveAsOf, mode, model],
  )

  const handleSwitchToMockAndRetry = useCallback(() => {
    setMode('mock')
    setAskError(null)
    if (question.trim().length > 0 && !isLoading) {
      void runAsk('mock')
    }
  }, [question, isLoading, runAsk])

  const handleSwitchToLiveAndRetry = useCallback(() => {
    setMode('live')
    setAskError(null)
    if (question.trim().length > 0 && !isLoading) {
      void runAsk('live')
    }
  }, [question, isLoading, runAsk])

  const handleFocusPresets = useCallback(() => {
    presetStripRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!isLoading) {
      void runAsk()
    }
  }

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !isLoading) {
      event.preventDefault()
      void runAsk()
    }
  }

  const trimmedLength = question.trim().length
  const isOverLimit = trimmedLength > MAX_QUESTION_LEN

  const claimStats = useMemo(() => {
    const claims = result?.answer?.claims ?? []
    const okCount = claims.filter((c) => c.ok).length
    return { total: claims.length, ok: okCount, issues: claims.length - okCount }
  }, [result])

  const retryWaitLabel = formatRetryWait(askError?.retryAfter)
  const showMockFallbackAction =
    askError !== null &&
    (askError.kind === 'rate_limit' ||
      askError.kind === 'provider_quota' ||
      askError.kind === 'provider_error' ||
      askError.fallbackMode === 'mock')

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {t('Ask & Citation Verification', 'Hỏi đáp & Kiểm chứng Trích dẫn')}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            {t(
              'Query policy documents with temporal filtering, audience RBAC, and claim-level citation checks.',
              'Truy vấn tài liệu chính sách với lọc thời gian (as_of), phân quyền RBAC và kiểm chứng trích dẫn cấp mệnh đề.',
            )}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            activeAudience === 'staff'
              ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20'
              : 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
          }`}
        >
          {t('Server-enforced audience:', 'Phạm vi máy chủ áp đặt:')} {activeAudience}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left column: Presets, Query Form, Controls, Answer & Claims, Observability Footer */}
        <section className="space-y-5 lg:col-span-7" aria-label="Query and Answer">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            {/* Preset Challenge Strip */}
            <div ref={presetStripRef} className="mb-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('Preset RAG Challenges', 'Kịch bản Thử thách RAG')}
                </span>
                {user?.role === 'public' && (
                  <span className="text-xs text-slate-400">
                    {t('Public-safe presets only', 'Chỉ hiện mẫu an toàn Public')}
                  </span>
                )}
              </div>

              {presetsLoading ? (
                <div className="flex flex-wrap gap-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-8 w-32 animate-pulse rounded-lg bg-slate-100" />
                  ))}
                </div>
              ) : presetsError ? (
                <p className="text-xs text-amber-700">{presetsError}</p>
              ) : presets.length === 0 ? (
                <p className="text-xs text-slate-500">No preset questions available.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {presets.map((preset) => {
                    const isActive =
                      question.trim() === preset.question.trim() && effectiveAsOf === preset.as_of

                    const guided = GUIDED_LABELS[preset.id]
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        title={guided ? `${guided.hint} — ${preset.question}` : `${preset.question} (as_of: ${preset.as_of})`}
                        className={`group inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-all ${
                          isActive
                            ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                            isActive
                              ? 'bg-white/15 text-white ring-white/25'
                              : presetTagBadgeClass(preset.tag)
                          }`}
                        >
                          {guided ? `[${guided.label}]` : preset.tag}
                        </span>
                        <span className="font-mono text-[11px] opacity-75">{preset.id}</span>
                        {preset.audience === 'staff' && (
                          <span
                            className={`rounded px-1 py-0.5 text-[10px] font-semibold uppercase ${
                              isActive
                                ? 'bg-indigo-400/25 text-indigo-100'
                                : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            staff
                          </span>
                        )}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(RBAC_CHALLENGE)}
                    title="Ask about internal staff discounts: blocked for Public (0 staff chunks), answered for Staff/Admin"
                    className={`group inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-all ${
                      question.trim() === RBAC_CHALLENGE.question
                        ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                        : 'border-emerald-200 bg-emerald-50/50 text-emerald-900 hover:border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                        question.trim() === RBAC_CHALLENGE.question
                          ? 'bg-white/15 text-white ring-white/25'
                          : presetTagBadgeClass(RBAC_CHALLENGE.tag)
                      }`}
                    >
                      [Test RBAC Isolation]
                    </span>
                    <span className="font-mono text-[11px] opacity-75">Q51</span>
                  </button>
                </div>
              )}
            </div>

            {/* Query Form */}
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="ask-question" className="text-sm font-medium text-slate-800">
                    {t('Policy Question', 'Câu hỏi chính sách')}
                  </label>
                  <span
                    className={`text-xs font-medium tabular-nums ${
                      isOverLimit ? 'text-rose-600' : 'text-slate-400'
                    }`}
                  >
                    {trimmedLength} / {MAX_QUESTION_LEN}
                  </span>
                </div>
                <textarea
                  id="ask-question"
                  rows={3}
                  value={question}
                  onChange={(e) => {
                    setQuestion(e.target.value)
                    if (validationError) setValidationError(null)
                  }}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder={t(
                    'Ask a question about company policies, refunds, leave, or internal procedures…',
                    'Đặt câu hỏi về chính sách đổi trả, bảo hành, hoàn tiền hoặc quy trình nội bộ…',
                  )}
                  aria-invalid={validationError !== null || isOverLimit}
                  className={`block w-full resize-y rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    validationError || isOverLimit
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 focus:border-slate-900 focus:ring-slate-900/10'
                  }`}
                />
                {validationError && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                    {validationError}
                  </p>
                )}
              </div>

              {/* Retrieval & Mode Controls */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {/* Retrieval Method */}
                <div>
                  <label
                    htmlFor="control-method"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {t('Retrieval Method', 'Phương pháp tìm kiếm')}
                  </label>
                  <select
                    id="control-method"
                    value={method}
                    onChange={(e) => setMethod(e.target.value as RetrievalMethod)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    {METHOD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Effective Date (as_of) */}
                <div>
                  <label
                    htmlFor="control-as-of-mode"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {t('Effective Date (as_of)', 'Ngày hiệu lực (as_of)')}
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <select
                      id="control-as-of-mode"
                      value={asOfMode}
                      onChange={(e) => {
                        setAsOfMode(e.target.value as AsOfMode)
                        if (validationError) setValidationError(null)
                      }}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-900 focus:outline-none"
                    >
                      <option value="today">Today</option>
                      <option value="date">Specific date</option>
                      <option value="none">None (no filter)</option>
                    </select>
                  </div>
                  {asOfMode === 'date' && (
                    <input
                      type="date"
                      aria-label="Effective date value"
                      value={asOfDate}
                      onChange={(e) => {
                        setAsOfDate(e.target.value)
                        if (validationError) setValidationError(null)
                      }}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-slate-900 focus:outline-none"
                    />
                  )}
                </div>

                {/* Top-k */}
                <div>
                  <label
                    htmlFor="control-k"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {t('Top-k Passages', 'Số đoạn Top-k')}
                  </label>
                  <input
                    id="control-k"
                    type="number"
                    min={1}
                    max={20}
                    value={k}
                    onChange={(e) => {
                      const next = Number(e.target.value)
                      setK(Number.isNaN(next) ? 1 : next)
                      if (validationError) setValidationError(null)
                    }}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                </div>

                {/* Mode Toggle */}
                <div className="sm:col-span-1 lg:col-span-2">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Execution Mode
                  </span>
                  <div
                    role="group"
                    aria-label="Execution mode"
                    className="mt-1 grid grid-cols-2 rounded-lg border border-slate-300 bg-white p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setMode('mock')}
                      aria-pressed={mode === 'mock'}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        mode === 'mock'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Mock (Replay)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('live')}
                      aria-pressed={mode === 'live'}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        mode === 'live'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Live (LLM API)
                    </button>
                  </div>
                </div>

                {/* Model Selector */}
                <div>
                  <label
                    htmlFor="control-model"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {mode === 'mock' ? 'Mock Model' : 'Model'}
                  </label>
                  {mode === 'mock' ? (
                    <select
                      id="control-model"
                      value={model}
                      onChange={(e) => setModel(e.target.value as MockModel)}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-900 focus:outline-none"
                    >
                      {MODEL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="mt-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs text-slate-500">
                      Server default
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  Press <kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[11px] text-slate-600">⌘</kbd>+<kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[11px] text-slate-600">Enter</kbd> to submit
                </span>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isLoading && (
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                      aria-hidden="true"
                    />
                  )}
                  {isLoading ? 'Running RAG pipeline…' : 'Ask Policy Assistant'}
                </button>
              </div>
            </form>
          </div>

          {askError && (
            <div
              role="alert"
              className={`rounded-2xl border px-5 py-4 text-sm shadow-xs ${
                askError.kind === 'recording_not_found'
                  ? 'border-sky-200 bg-sky-50 text-sky-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">
                      {askError.kind === 'rate_limit'
                        ? 'Live mode rate limit reached'
                        : askError.kind === 'provider_quota'
                          ? 'Upstream LLM quota exceeded'
                          : askError.kind === 'recording_not_found'
                            ? 'No Mock recording found for this query'
                            : askError.kind === 'provider_error'
                              ? 'LLM provider unavailable'
                              : 'Request error'}
                    </p>
                    {askError.kind === 'rate_limit' && retryWaitLabel && (
                      <span className="rounded-full bg-amber-200/70 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        Retry in {retryWaitLabel}
                      </span>
                    )}
                  </div>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      askError.kind === 'recording_not_found' ? 'text-sky-900/90' : 'text-amber-900/90'
                    }`}
                  >
                    {askError.kind === 'recording_not_found'
                      ? 'Mock mode only replays pre-recorded answers for curated questions and matching effective dates. Switch to Live mode to query the LLM directly, or pick one of the preset RAG challenges.'
                      : askError.message}
                  </p>
                  {askError.kind === 'recording_not_found' && askError.message && (
                    <p className="mt-1 font-mono text-[11px] text-sky-800/80">{askError.message}</p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {showMockFallbackAction && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={handleSwitchToMockAndRetry}
                      className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Switch to Mock &amp; Retry
                    </button>
                  )}

                  {askError.kind === 'recording_not_found' && (
                    <>
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={handleSwitchToLiveAndRetry}
                        className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Switch to Live &amp; Retry
                      </button>
                      {presets.length > 0 && (
                        <button
                          type="button"
                          onClick={handleFocusPresets}
                          className="inline-flex items-center justify-center rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-100"
                        >
                          Pick a Preset
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Loading State */}
          {isLoading && !result && (
            <div
              aria-busy="true"
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
                <span className="text-sm font-medium text-slate-700">
                  Retrieving passages, generating answer, and verifying citations…
                </span>
              </div>
              <div className="mt-4 space-y-2.5 animate-pulse">
                <div className="h-3.5 w-3/4 rounded bg-slate-100" />
                <div className="h-3.5 w-full rounded bg-slate-100" />
                <div className="h-3.5 w-5/6 rounded bg-slate-100" />
              </div>
            </div>
          )}

          {/* Answer & Verification Card */}
          {result && (
            <div
              className={`rounded-2xl border border-slate-200 bg-white shadow-xs transition-opacity ${
                isLoading ? 'opacity-65' : 'opacity-100'
              }`}
            >
              {result.answer ? (
                <div className="space-y-5 p-5">
                  {/* Status Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                    <div className="flex items-center gap-2">
                      {result.answer.answerable ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                          Answerable
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/25">
                          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                          Abstained
                        </span>
                      )}

                      {claimStats.total > 0 && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            claimStats.issues === 0
                              ? 'bg-emerald-50/70 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {claimStats.ok}/{claimStats.total} claims OK
                        </span>
                      )}
                    </div>

                    {isLoading && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
                        Updating…
                      </span>
                    )}
                  </div>

                  {/* Answer Text */}
                  <div className="rounded-xl bg-slate-50/80 p-4 text-sm leading-relaxed whitespace-pre-wrap text-slate-900">
                    {result.answer.answer}
                  </div>

                  {/* Claim Verification List */}
                  <ClaimList
                    claims={result.answer.claims}
                    availableChunkIds={availableChunkIds}
                    activeChunkId={selectedChunk?.chunkId ?? null}
                    onSelectChunk={handleSelectChunk}
                  />
                </div>
              ) : (
                <div className="p-5 text-sm text-slate-600">
                  No structured answer was returned for this run. Inspect the error notice above or the
                  retrieved evidence on the right.
                </div>
              )}

              {/* Observability Footer */}
              <footer
                aria-label="Run observability metadata"
                className="space-y-3 rounded-b-2xl border-t border-slate-200 bg-slate-50/90 px-5 py-3.5 text-xs text-slate-600"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span>
                    Model: <strong className="font-mono font-semibold text-slate-800">{result.meta.model}</strong>
                  </span>
                  <span>
                    Tokens:{' '}
                    <strong className="font-mono font-semibold text-slate-800">
                      {result.meta.input_tokens} in / {result.meta.output_tokens} out
                    </strong>
                  </span>
                  <span>
                    Latency:{' '}
                    <strong className="font-mono font-semibold text-slate-800">
                      {result.meta.latency_s.toFixed(2)}s
                    </strong>
                  </span>
                  <span>
                    Mode:{' '}
                    <strong className="font-semibold uppercase text-slate-800">{result.meta.mode}</strong>
                  </span>
                  <span>
                    Audience:{' '}
                    <strong className="font-semibold uppercase text-slate-800">
                      {result.meta.audience}
                    </strong>
                  </span>
                </div>

                {result.meta.note && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900">
                    <span className="font-semibold">Run note:</span> {result.meta.note}
                  </div>
                )}

                {result.context.dropped.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <div className="font-semibold text-slate-700">
                      Dropped chunks ({result.context.dropped.length})
                    </div>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {result.context.dropped.map((item, idx) => (
                        <li
                          key={`${item.chunk_id}-${idx}`}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                        >
                          <span className="font-mono font-semibold text-slate-800">{item.chunk_id}</span>
                          <span className="text-slate-400">·</span>
                          <span>{item.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </footer>
            </div>
          )}
        </section>

        {/* Right column: Evidence Inspector */}
        <div className="lg:col-span-5">
          <EvidencePanel
            chunks={result?.context.chunks ?? []}
            contextTokens={result?.context.tokens}
            selectedChunk={selectedChunk}
            isLoading={isLoading}
            hasResult={result !== null}
          />
        </div>
      </div>
    </main>
  )
}
