import { useEffect, useState } from 'react'
import { ApiError, fetchDocumentChunks } from '../api/client'
import type { ChunkRecord, DocumentRecord } from '../types'

interface ChunkDrawerProps {
  document: DocumentRecord | null
  onClose: () => void
}

export function ChunkDrawer({ document, onClose }: ChunkDrawerProps) {
  const [chunks, setChunks] = useState<ChunkRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    if (!document) return

    let cancelled = false
    setLoading(true)
    setError(null)
    setChunks([])

    fetchDocumentChunks(document.doc_id)
      .then((data) => {
        if (!cancelled) {
          setChunks(data)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          if (err instanceof ApiError) {
            setError(err.detail)
          } else {
            setError('Failed to load document chunks.')
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [document, reloadNonce])

  useEffect(() => {
    if (!document) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [document, onClose])

  if (!document) return null

  const effectiveRange = document.effective_from
    ? `${document.effective_from} → ${document.effective_to || 'ongoing'}`
    : 'Unspecified'

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chunk-drawer-title"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="chunk-drawer-title" className="truncate text-lg font-semibold text-slate-900">
                {document.title}
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                  document.access === 'staff'
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20'
                    : 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                }`}
              >
                {document.access}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                  document.is_builtin
                    ? 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-300'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20'
                }`}
              >
                {document.is_builtin ? 'Built-in' : 'Uploaded'}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="font-mono text-slate-700">{document.doc_id}</span>
              <span>v{document.version}</span>
              <span>{document.format.toUpperCase()}</span>
              <span>{document.language.toUpperCase()}</span>
              <span>{document.doc_type}</span>
              <span>Owner: {document.owner || '—'}</span>
              <span>Effective: {effectiveRange}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close chunk drawer"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>

        {/* Subheader bar */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-2.5 text-xs text-slate-600">
          <span>
            Indexed Chunks{!loading && !error ? ` (${chunks.length})` : ''}
          </span>
          <span className="text-slate-400">Ordered by reading position</span>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-500">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
              <p className="mt-3 text-sm font-medium">Loading chunks…</p>
            </div>
          )}

          {!loading && error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <p className="font-medium">Unable to load chunks</p>
              <p className="mt-1 text-rose-700">{error}</p>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50"
              >
                Retry
              </button>
            </div>
          )}

          {!loading && !error && chunks.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
              No chunks were found for this document.
            </div>
          )}

          {!loading && !error && chunks.length > 0 && (
            <div className="space-y-4">
              {chunks.map((chunk) => (
                <article
                  key={chunk.chunk_id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                        {chunk.chunk_id}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                        v{chunk.version}
                      </span>
                      <span className="text-xs text-slate-500">
                        Position #{chunk.position}
                      </span>
                    </div>

                    {chunk.pages.length > 0 && (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20">
                        {chunk.pages.length === 1
                          ? `Page ${chunk.pages[0]}`
                          : `Pages ${chunk.pages.join(', ')}`}
                      </span>
                    )}
                  </div>

                  {chunk.sections.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                        Sections:
                      </span>
                      {chunk.sections.map((section, idx) => (
                        <span
                          key={`${chunk.chunk_id}-sec-${idx}`}
                          className="rounded bg-slate-50 px-2 py-0.5 text-xs text-slate-700 ring-1 ring-inset ring-slate-200"
                        >
                          {section}
                        </span>
                      ))}
                    </div>
                  )}

                  <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800">
                    {chunk.text}
                  </pre>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
