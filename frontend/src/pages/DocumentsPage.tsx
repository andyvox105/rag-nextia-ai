import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError, deleteDocument, fetchDocuments } from '../api/client'
import { ChunkDrawer } from '../components/ChunkDrawer'
import { UploadDocModal } from '../components/UploadDocModal'
import { useAuth } from '../context/AuthContext'
import { useLocale } from '../context/LocaleContext'
import type { DocumentRecord, UploadDocumentResponse } from '../types'

interface ToastMessage {
  kind: 'success' | 'error'
  text: string
}

export function DocumentsPage() {
  const { user } = useAuth()
  const { t } = useLocale()
  const isAdmin = user?.role === 'admin'

  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [accessFilter, setAccessFilter] = useState<'all' | 'public' | 'staff'>('all')
  const [languageFilter, setLanguageFilter] = useState<string>('all')
  const [formatFilter, setFormatFilter] = useState<string>('all')

  const [selectedDoc, setSelectedDoc] = useState<DocumentRecord | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [toast, setToast] = useState<ToastMessage | null>(null)

  const loadDocuments = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchDocuments()
      setDocuments(data)
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setLoadError(err.detail)
      } else {
        setLoadError('Failed to load documents.')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 6000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!deleteTarget) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleting) {
        setDeleteTarget(null)
        setDeleteError(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [deleteTarget, deleting])

  const languageOptions = useMemo(() => {
    const set = new Set<string>()
    for (const doc of documents) {
      if (doc.language) set.add(doc.language)
    }
    return Array.from(set).sort()
  }, [documents])

  const formatOptions = useMemo(() => {
    const set = new Set<string>()
    for (const doc of documents) {
      if (doc.format) set.add(doc.format)
    }
    return Array.from(set).sort()
  }, [documents])

  const filteredDocuments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return documents.filter((doc) => {
      if (accessFilter !== 'all' && doc.access !== accessFilter) return false
      if (languageFilter !== 'all' && doc.language !== languageFilter) return false
      if (formatFilter !== 'all' && doc.format !== formatFilter) return false
      if (!query) return true

      const haystack = [
        doc.doc_id,
        doc.title,
        doc.version,
        doc.owner,
        doc.doc_type,
        doc.language,
        doc.format,
        doc.access,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })
  }, [documents, searchQuery, accessFilter, languageFilter, formatFilter])

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    accessFilter !== 'all' ||
    languageFilter !== 'all' ||
    formatFilter !== 'all'

  const totalChunks = useMemo(
    () => documents.reduce((sum, doc) => sum + (doc.chunk_count ?? 0), 0),
    [documents],
  )
  const uploadedCount = useMemo(
    () => documents.filter((doc) => !doc.is_builtin).length,
    [documents],
  )

  const clearFilters = () => {
    setSearchQuery('')
    setAccessFilter('all')
    setLanguageFilter('all')
    setFormatFilter('all')
  }

  const handleUploaded = (result: UploadDocumentResponse) => {
    setToast({
      kind: 'success',
      text: `Uploaded "${result.document.title}" (${result.document.doc_id}@v${result.document.version}) — ${result.chunk_count} chunks indexed.`,
    })
    void loadDocuments()
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const result = await deleteDocument(deleteTarget.doc_id)
      const removedTitle = deleteTarget.title
      if (selectedDoc?.doc_id === deleteTarget.doc_id) {
        setSelectedDoc(null)
      }
      setDeleteTarget(null)
      setToast({
        kind: 'success',
        text: `Deleted "${removedTitle}" (${result.deleted}) — ${result.chunks_removed} chunks removed from index.`,
      })
      void loadDocuments()
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setDeleteError(err.detail)
      } else {
        setDeleteError('Failed to delete document.')
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {t('Documents Inventory', 'Kho Tài liệu Chính sách')}
            </h1>
            {!isAdmin && (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-300">
                {t('Read-only', 'Chỉ đọc')}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'Inspect indexed policy documents and click any row to view its parsed chunks.',
              'Xem các tài liệu chính sách đã lập chỉ mục và bấm vào từng dòng để kiểm tra các đoạn (chunks).',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadDocuments()}
            disabled={loading}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            {t('Refresh', 'Làm mới')}
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800"
            >
              <span>{t('+ Upload Document', '+ Tải tài liệu lên')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-xs ${
            toast.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-1 opacity-70 hover:opacity-100"
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>
      )}

      {/* Summary & Filter Controls */}
      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label htmlFor="doc-search" className="sr-only">
              Search documents
            </label>
            <input
              id="doc-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'Search by title, doc_id, owner, type…',
                'Tìm theo tiêu đề, doc_id, đơn vị phụ trách, loại…',
              )}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-access" className="sr-only">
              Filter by access
            </label>
            <select
              id="filter-access"
              value={accessFilter}
              onChange={(e) => setAccessFilter(e.target.value as 'all' | 'public' | 'staff')}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            >
              <option value="all">Access: All</option>
              <option value="public">Access: public</option>
              <option value="staff">Access: staff</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-language" className="sr-only">
              Filter by language
            </label>
            <select
              id="filter-language"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            >
              <option value="all">Language: All</option>
              {languageOptions.map((lang) => (
                <option key={lang} value={lang}>
                  Language: {lang.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-format" className="sr-only">
              Filter by format
            </label>
            <select
              id="filter-format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            >
              <option value="all">Format: All</option>
              {formatOptions.map((fmt) => (
                <option key={fmt} value={fmt}>
                  Format: {fmt.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end md:col-span-1">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span>
            Showing <strong className="font-semibold text-slate-800">{filteredDocuments.length}</strong> of{' '}
            <strong className="font-semibold text-slate-800">{documents.length}</strong> documents
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <span>{totalChunks} total chunks</span>
            <span>{documents.length - uploadedCount} built-in</span>
            <span>{uploadedCount} uploaded</span>
          </div>
        </div>
      </section>

      {/* Documents Table */}
      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && documents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
            <p className="mt-3 text-sm font-medium">Loading documents…</p>
          </div>
        ) : loadError ? (
          <div className="p-6">
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <p className="font-medium">Unable to load documents</p>
              <p className="mt-1 text-rose-700">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadDocuments()}
                className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50"
              >
                Retry
              </button>
            </div>
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-700">
              {documents.length === 0 ? 'No indexed documents found.' : 'No documents match your current filters.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset search &amp; filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Document</th>
                  <th scope="col" className="px-3 py-3">Version</th>
                  <th scope="col" className="px-3 py-3">Access</th>
                  <th scope="col" className="px-3 py-3">Lang / Format</th>
                  <th scope="col" className="px-3 py-3">Effective Dates</th>
                  <th scope="col" className="px-3 py-3">Owner / Type</th>
                  <th scope="col" className="px-3 py-3 text-right">Chunks</th>
                  {isAdmin && (
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredDocuments.map((doc) => {
                  const rowKey = `${doc.doc_id}@${doc.version}`
                  const isSelected =
                    selectedDoc?.doc_id === doc.doc_id && selectedDoc?.version === doc.version

                  return (
                    <tr
                      key={rowKey}
                      onClick={() => setSelectedDoc(doc)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setSelectedDoc(doc)
                        }
                      }}
                      className={`cursor-pointer transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none ${
                        isSelected ? 'bg-slate-50/90' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-900">{doc.title}</span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              doc.is_builtin
                                ? 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300/80'
                                : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20'
                            }`}
                          >
                            {doc.is_builtin ? 'Built-in' : 'Uploaded'}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-500">{doc.doc_id}</div>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top font-mono text-xs text-slate-700">
                        v{doc.version}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            doc.access === 'staff'
                              ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20'
                              : 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                          }`}
                        >
                          {doc.access}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium uppercase text-slate-700">
                            {doc.language}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs uppercase text-slate-600">
                            {doc.format}
                          </span>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top text-xs text-slate-600">
                        <div>{doc.effective_from || '—'}</div>
                        <div className="text-slate-400">to {doc.effective_to || 'ongoing'}</div>
                      </td>

                      <td className="px-3 py-3.5 align-top text-xs">
                        <div className="font-medium text-slate-800">{doc.owner || '—'}</div>
                        <div className="text-slate-500">{doc.doc_type || '—'}</div>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top text-right font-mono text-xs font-medium text-slate-700">
                        {doc.chunk_count}
                      </td>

                      {isAdmin && (
                        <td
                          className="whitespace-nowrap px-4 py-3.5 align-top text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {doc.is_builtin ? (
                            <span
                              title="Built-in corpus documents are protected and cannot be deleted"
                              className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500"
                            >
                              <svg
                                className="h-3.5 w-3.5"
                                viewBox="0 0 20 20"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                                  clipRule="evenodd"
                                />
                              </svg>
                              Built-in
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null)
                                setDeleteTarget(doc)
                              }}
                              className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 transition-colors hover:border-rose-300 hover:bg-rose-100"
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Chunk Inspector Drawer */}
      <ChunkDrawer document={selectedDoc} onClose={() => setSelectedDoc(null)} />

      {/* Admin Upload Modal */}
      {isAdmin && (
        <UploadDocModal
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onUploaded={handleUploaded}
        />
      )}

      {/* Admin Delete Confirmation Modal */}
      {isAdmin && deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-doc-modal-title"
          onClick={() => {
            if (!deleting) {
              setDeleteTarget(null)
              setDeleteError(null)
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-doc-modal-title" className="text-base font-semibold text-slate-900">
              Delete uploaded document?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This will permanently remove{' '}
              <span className="font-semibold text-slate-900">{deleteTarget.title}</span> (
              <span className="font-mono text-xs text-slate-700">{deleteTarget.doc_id}</span>) and its{' '}
              {deleteTarget.chunk_count} indexed chunk{deleteTarget.chunk_count === 1 ? '' : 's'} from the search index.
            </p>

            {deleteError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
              >
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setDeleteTarget(null)
                  setDeleteError(null)
                }}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting && (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                )}
                {deleting ? 'Deleting…' : 'Delete Document'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
