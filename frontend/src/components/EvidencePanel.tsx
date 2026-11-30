import { useEffect, useRef, useState } from 'react'
import type { ContextChunk } from '../types'

export interface ChunkSelection {
  chunkId: string
  seq: number
}

interface EvidencePanelProps {
  chunks: ContextChunk[]
  contextTokens?: number
  selectedChunk: ChunkSelection | null
  isLoading?: boolean
  hasResult?: boolean
}

function formatDateRange(from: string | null, to: string | null): string {
  const start = from || '—'
  const end = to || 'open'
  return `${start} → ${end}`
}

export function EvidencePanel({
  chunks,
  contextTokens,
  selectedChunk,
  isLoading = false,
  hasResult = false,
}: EvidencePanelProps) {
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map())
  const [pulsingChunkId, setPulsingChunkId] = useState<string | null>(null)

  const activeChunkId = selectedChunk?.chunkId ?? null
  const missingSelectedChunk =
    activeChunkId !== null && !chunks.some((c) => c.chunk_id === activeChunkId)

  useEffect(() => {
    if (!selectedChunk) return
    const el = cardRefs.current.get(selectedChunk.chunkId)
    if (!el) return

    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setPulsingChunkId(selectedChunk.chunkId)

    const timer = window.setTimeout(() => {
      setPulsingChunkId((current) => (current === selectedChunk.chunkId ? null : current))
    }, 1500)

    return () => window.clearTimeout(timer)
  }, [selectedChunk])

  return (
    <aside
      aria-label="Evidence Inspector"
      className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Evidence Inspector</h2>
          <p className="text-xs text-slate-500">Retrieved passages provided to the model</p>
        </div>
        {hasResult && (
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              {chunks.length} {chunks.length === 1 ? 'passage' : 'passages'}
            </span>
            {typeof contextTokens === 'number' && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {contextTokens} tok
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {missingSelectedChunk && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
          >
            Passage <span className="font-mono font-semibold">[{activeChunkId}]</span> is not in the
            retrieved context list (it may have been dropped, hallucinated, or restricted).
          </div>
        )}

        {isLoading && !hasResult && (
          <div className="space-y-3" aria-busy="true">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="animate-pulse rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="h-4 w-28 rounded bg-slate-200" />
                  <div className="h-4 w-14 rounded-full bg-slate-200" />
                </div>
                <div className="mt-2 h-3.5 w-3/4 rounded bg-slate-200" />
                <div className="mt-3 space-y-1.5">
                  <div className="h-3 w-full rounded bg-slate-200" />
                  <div className="h-3 w-11/12 rounded bg-slate-200" />
                  <div className="h-3 w-4/5 rounded bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!isLoading && !hasResult && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No evidence loaded yet</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
              Pick a preset challenge or ask a policy question on the left. Click any{' '}
              <span className="font-mono text-slate-700">[chunk_id]</span> chip to jump straight to
              its source passage.
            </p>
          </div>
        )}

        {hasResult && chunks.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center text-sm text-slate-500">
            No passages were retrieved for this query and filter combination.
          </div>
        )}

        {chunks.map((chunk) => {
          const isSelected = activeChunkId === chunk.chunk_id
          const isPulsing = pulsingChunkId === chunk.chunk_id

          return (
            <article
              key={chunk.chunk_id}
              data-chunk-id={chunk.chunk_id}
              ref={(node) => {
                if (node) {
                  cardRefs.current.set(chunk.chunk_id, node)
                } else {
                  cardRefs.current.delete(chunk.chunk_id)
                }
              }}
              className={`rounded-xl border p-4 transition-all duration-300 ${
                isPulsing
                  ? 'border-indigo-500 bg-indigo-50/70 shadow-md ring-2 ring-indigo-500/70'
                  : isSelected
                    ? 'border-indigo-400 bg-indigo-50/35 shadow-sm ring-1 ring-indigo-400/60'
                    : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    {chunk.chunk_id}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                    {chunk.doc_id}
                  </span>
                  {chunk.version && (
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                      {chunk.version}
                    </span>
                  )}
                </div>

                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                    chunk.access === 'staff'
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20'
                      : 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                  }`}
                >
                  {chunk.access}
                </span>
              </div>

              <h3 className="mt-2 text-sm font-semibold text-slate-900">{chunk.title}</h3>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span>
                  Effective:{' '}
                  <span className="font-medium text-slate-700">
                    {formatDateRange(chunk.effective_from, chunk.effective_to)}
                  </span>
                </span>
                {chunk.section && (
                  <span className="truncate" title={chunk.section}>
                    Section: <span className="font-medium text-slate-700">{chunk.section}</span>
                  </span>
                )}
              </div>

              <div className="mt-3 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
                {chunk.text}
              </div>
            </article>
          )
        })}
      </div>
    </aside>
  )
}
