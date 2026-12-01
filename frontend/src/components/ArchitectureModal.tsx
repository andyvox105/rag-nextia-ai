import { useEffect, useState } from 'react'
import { fetchBenchmarks } from '../api/client'
import type { BenchmarksResponse } from '../types'

interface ArchitectureModalProps {
  open: boolean
  onClose: () => void
}

function formatWindow(windowS: number): string {
  if (windowS === 60) return 'min'
  if (windowS === 3600) return 'hr'
  if (windowS === 86400) return 'day'
  return `${windowS}s`
}

export function ArchitectureModal({ open, onClose }: ArchitectureModalProps) {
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
        if (!cancelled) setError('Unable to load architecture & evaluation metrics.')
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
  }, [open, onClose])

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
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur">
          <div>
            <h2 id="arch-modal-title" className="text-lg font-bold text-slate-900">
              System Architecture &amp; Evaluation Benchmarks
            </h2>
            <p className="text-xs text-slate-500">
              Hybrid Retrieval (SQLite FTS5 + E5 Dense + RRF + Cross-Encoder) &middot; Deterministic Claim Audit
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            Close
          </button>
        </div>

        <div className="space-y-6 p-6">
          {loading && !data && (
            <div className="py-10 text-center text-sm text-slate-500">Loading evaluation metrics…</div>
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
                    RBAC Pass Rate
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-900">
                    {data.benchmarks.rbac.pass_rate_pct.toFixed(0)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-700">
                    {data.benchmarks.rbac.leaks} leaks / {data.benchmarks.rbac.staff_queries_tested} staff queries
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
                    {data.benchmarks.eval_set.scored_questions} scored eval questions
                  </div>
                </div>

                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                    Citation Grounding
                  </div>
                  <div className="mt-1 text-2xl font-bold text-sky-900">
                    {data.benchmarks.citation.grounding_precision_pct.toFixed(1)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-sky-700">
                    {data.benchmarks.citation.verified_claims}/{data.benchmarks.citation.total_claims} claims verified
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Indexed Corpus
                  </div>
                  <div className="mt-1 text-2xl font-bold text-slate-900">{data.corpus_stats.total_chunks}</div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    {data.corpus_stats.builtin_documents} built-in &middot; {data.corpus_stats.uploaded_documents} demo uploads
                  </div>
                </div>
              </div>

              {/* Pipeline Flow Diagram */}
              <section>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">RAG Execution Pipeline</h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {data.pipeline_stages.map((stage, idx) => (
                    <div
                      key={stage.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-900">{stage.title}</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{stage.detail}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Quantitative Retrieval Comparison Table */}
              <section>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Retrieval Benchmark Comparison (Top-{data.benchmarks.eval_set.k}, {data.benchmarks.eval_set.scored_questions} Questions)
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Method</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">hit@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Recall@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Precision@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">MRR@5</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">P95 Latency</th>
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
                                  Default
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
                  Production Demo Guardrails
                </h3>
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-amber-900">
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    Upload max: <strong>{data.guardrails.max_upload_mb} MB</strong> &middot;{' '}
                    <strong>{data.guardrails.max_pdf_pages} PDF pages</strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    Auto-cleanup: <strong>{data.guardrails.upload_ttl_minutes} min TTL</strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    Live Ask:{' '}
                    <strong>
                      {data.guardrails.live_rate_limits
                        .map((r) => `${r.limit}/${formatWindow(r.window_s)}`)
                        .join(' & ')}
                    </strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    Upload quota: <strong>{data.guardrails.upload_rate_limit_per_day}/day per IP</strong>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-amber-200">
                    Built-in corpus: <strong>Immutable (403 protected)</strong>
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
