import { useEffect, useState } from 'react'
import { fetchBenchmarks } from '../api/client'
import { LocaleToggle, PIPELINE_STAGE_VI, useLocale } from '../context/LocaleContext'
import type { BenchmarksResponse } from '../types'

interface ArchitectureModalProps {
  open: boolean
  onClose: () => void
}

function formatWindow(windowS: number, isVi: boolean): string {
  if (windowS === 60) return isVi ? 'phút' : 'min'
  if (windowS === 3600) return isVi ? 'giờ' : 'hr'
  if (windowS === 86400) return isVi ? 'ngày' : 'day'
  return `${windowS}s`
}

export function ArchitectureModal({ open, onClose }: ArchitectureModalProps) {
  const { locale, t } = useLocale()
  const isVi = locale === 'vi'
  const [data, setData] = useState<BenchmarksResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setError(null)
    fetchBenchmarks()
      .then((res) => {
        if (!cancelled) setData(res)
      })
      .catch(() => {
        if (!cancelled)
          setError(
            t(
              'Unable to load architecture & evaluation metrics.',
              'Không thể tải dữ liệu kiến trúc & đánh giá.',
            ),
          )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      cancelled = true
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose, t])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arch-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur">
          <div>
            <h2 id="arch-modal-title" className="text-lg font-bold text-slate-900">
              {t('System Architecture & Evaluation Benchmarks', 'Kiến trúc Hệ thống & Số liệu Đánh giá')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'Hybrid Retrieval (SQLite FTS5 + E5 Dense + RRF + Cross-Encoder) · Deterministic Claim Audit',
                'Tìm kiếm Lai (SQLite FTS5 + Dense E5 + RRF + Cross-Encoder) · Kiểm chứng Trích dẫn Tất định',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <LocaleToggle />
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              {t('Close', 'Đóng')}
            </button>
          </div>
        </div>

        <div className="space-y-6 p-6">
          {loading && !data && (
            <div className="py-10 text-center text-sm text-slate-500">
              {t('Loading evaluation metrics…', 'Đang tải số liệu đánh giá…')}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
          )}

          {data && (
            <>
              {/* Top KPI Cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    {t('RBAC Pass Rate', 'An toàn phân quyền RBAC')}
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-900">
                    {data.benchmarks.rbac.pass_rate_pct.toFixed(0)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-700">
                    {t(
                      `${data.benchmarks.rbac.leaks} leaks / ${data.benchmarks.rbac.staff_queries_tested} staff queries`,
                      `${data.benchmarks.rbac.leaks} rò rỉ / ${data.benchmarks.rbac.staff_queries_tested} câu nội bộ`,
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                    Recall@5 (Rerank)
                  </div>
                  <div className="mt-1 text-2xl font-bold text-indigo-900">
                    {(
                      (data.benchmarks.retrieval.find((r) => r.method === 'rerank')?.recall_at_5 ?? 0) * 100
                    ).toFixed(1)}
                    %
                  </div>
                  <div className="mt-0.5 text-[11px] text-indigo-700">
                    {t(
                      `${data.benchmarks.eval_set.scored_questions} scored eval questions`,
                      `${data.benchmarks.eval_set.scored_questions} câu đánh giá có nhãn`,
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                    {t('Citation Grounding', 'Độ chuẩn trích dẫn')}
                  </div>
                  <div className="mt-1 text-2xl font-bold text-sky-900">
                    {data.benchmarks.citation.grounding_precision_pct.toFixed(1)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-sky-700">
                    {t(
                      `${data.benchmarks.citation.verified_claims}/${data.benchmarks.citation.total_claims} claims verified`,
                      `${data.benchmarks.citation.verified_claims}/${data.benchmarks.citation.total_claims} mệnh đề khớp nguồn`,
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    {t('Indexed Corpus', 'Kho dữ liệu đã lập chỉ mục')}
                  </div>
                  <div className="mt-1 text-2xl font-bold text-slate-900">{data.corpus_stats.total_chunks}</div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    {t(
                      `${data.corpus_stats.builtin_documents} built-in · ${data.corpus_stats.uploaded_documents} demo uploads`,
                      `${data.corpus_stats.builtin_documents} tài liệu gốc · ${data.corpus_stats.uploaded_documents} tải lên demo`,
                    )}
                  </div>
                </div>
              </div>

              {/* Pipeline Flow Diagram */}
              <section>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  {t('RAG Execution Pipeline', 'Luồng xử lý RAG (6 bước)')}
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {data.pipeline_stages.map((stage, idx) => {
                    const viStage = isVi ? PIPELINE_STAGE_VI[stage.id] : undefined
                    return (
                      <div
                        key={stage.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            {viStage ? viStage.title : stage.title}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                          {viStage ? viStage.detail : stage.detail}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* Quantitative Retrieval Comparison Table */}
              <section>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  {t(
                    `Retrieval Benchmark Comparison (Top-${data.benchmarks.eval_set.k}, ${data.benchmarks.eval_set.scored_questions} Questions)`,
                    `So sánh hiệu năng Tìm kiếm (Top-${data.benchmarks.eval_set.k}, ${data.benchmarks.eval_set.scored_questions} câu hỏi)`,
                  )}
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">{t('Method', 'Phương pháp')}</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">hit@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Recall@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Precision@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">MRR@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">{t('P95 Latency', 'Độ trễ P95')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {data.benchmarks.retrieval.map((row) => {
                        const isBest = row.method === 'rerank'
                        return (
                          <tr key={row.method} className={isBest ? 'bg-indigo-50/40 font-medium' : ''}>
                            <td className="px-3.5 py-2.5 font-mono text-slate-900">
                              {row.method}
                              {isBest && (
                                <span className="ml-2 rounded bg-indigo-100 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-indigo-800">
                                  {t('Default', 'Mặc định')}
                                </span>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">{row.hit_at_5.toFixed(3)}</td>
                            <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                              {row.recall_at_5.toFixed(3)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">{row.precision_at_5.toFixed(3)}</td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">{row.mrr_at_5.toFixed(3)}</td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-600">
                              {row.p95_latency_ms.toFixed(1)} ms
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Demo Safety & Guardrails */}
              <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                  {t('Production Demo Guardrails', 'Rào chắn bảo vệ môi trường Demo')}
                </h3>
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-amber-900">
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    {t('Upload max:', 'Giới hạn tệp:')}{' '}
                    <strong>{data.guardrails.max_upload_mb} MB</strong> &middot;{' '}
                    <strong>
                      {data.guardrails.max_pdf_pages} {t('PDF pages', 'trang PDF')}
                    </strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    {t('Auto-cleanup:', 'Tự động dọn dẹp:')}{' '}
                    <strong>
                      {data.guardrails.upload_ttl_minutes} {t('min TTL', 'phút')}
                    </strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    {t('Live Ask:', 'Hỏi Live:')}{' '}
                    <strong>
                      {data.guardrails.live_rate_limits
                        .map((r) => `${r.limit}/${formatWindow(r.window_s, isVi)}`)
                        .join(' & ')}
                    </strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    {t('Upload quota:', 'Hạn mức tải lên:')}{' '}
                    <strong>
                      {data.guardrails.upload_rate_limit_per_day}/{t('day per IP', 'ngày mỗi IP')}
                    </strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    {t('Built-in corpus:', 'Tài liệu gốc:')}{' '}
                    <strong>{t('Immutable (403 protected)', 'Bất biến (chặn xóa 403)')}</strong>
                  </span>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
