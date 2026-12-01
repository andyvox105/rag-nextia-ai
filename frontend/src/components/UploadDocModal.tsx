import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, uploadDocument } from '../api/client'
import type { UploadDocumentResponse } from '../types'

interface UploadDocModalProps {
  open: boolean
  onClose: () => void
  onUploaded: (result: UploadDocumentResponse) => void
}

const ALLOWED_EXTENSIONS = ['.md', '.html', '.pdf']
const MAX_BYTES = 1 * 1024 * 1024

function todayIsoDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function UploadDocModal({ open, onClose, onUploaded }: UploadDocModalProps) {
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [docType, setDocType] = useState('policy')
  const [access, setAccess] = useState<'public' | 'staff'>('public')
  const [language, setLanguage] = useState('en')
  const [effectiveFrom, setEffectiveFrom] = useState(() => todayIsoDate())
  const [effectiveTo, setEffectiveTo] = useState('')
  const [version, setVersion] = useState('1')
  const [owner, setOwner] = useState('')
  const [docId, setDocId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, submitting, onClose])

  if (!open) return null

  const resetForm = () => {
    setFile(null)
    setTitle('')
    setDocType('policy')
    setAccess('public')
    setLanguage('en')
    setEffectiveFrom(todayIsoDate())
    setEffectiveTo('')
    setVersion('1')
    setOwner('')
    setDocId('')
    setError(null)
  }

  const handleClose = () => {
    if (submitting) return
    setError(null)
    onClose()
  }

  const handleFileChange = (selected: File | null) => {
    setError(null)
    if (!selected) {
      setFile(null)
      return
    }
    const lower = selected.name.toLowerCase()
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))
    if (!validExt) {
      setFile(null)
      setError(`Unsupported file type. Please select a ${ALLOWED_EXTENSIONS.join(', ')} file.`)
      return
    }
    if (selected.size === 0) {
      setFile(null)
      setError('Selected file is empty.')
      return
    }
    if (selected.size > MAX_BYTES) {
      setFile(null)
      setError('Demo limit: Selected file exceeds the 1 MB size limit.')
      return
    }
    setFile(selected)
    if (!title.trim()) {
      const baseName = selected.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
      if (baseName) setTitle(baseName)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)

    if (!file) {
      setError('Please choose a .md, .html, or .pdf file to upload.')
      return
    }
    if (!title.trim()) {
      setError('Title is required.')
      return
    }
    if (!docType.trim()) {
      setError('Document type is required.')
      return
    }
    if (!language.trim()) {
      setError('Language is required.')
      return
    }
    if (!effectiveFrom.trim()) {
      setError('Effective from date is required.')
      return
    }
    if (effectiveTo.trim() && effectiveTo < effectiveFrom) {
      setError('Effective to date must be on or after Effective from date.')
      return
    }
    if (!owner.trim()) {
      setError('Owner is required.')
      return
    }

    const formData = new FormData()
    formData.append('file', file)
    formData.append('title', title.trim())
    formData.append('doc_type', docType.trim())
    formData.append('access', access)
    formData.append('language', language.trim().toLowerCase())
    formData.append('effective_from', effectiveFrom.trim())
    formData.append('effective_to', effectiveTo.trim())
    formData.append('version', version.trim() || '1')
    formData.append('owner', owner.trim())
    formData.append('doc_id', docId.trim())

    setSubmitting(true)
    try {
      const result = await uploadDocument(formData)
      resetForm()
      onUploaded(result)
      onClose()
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.detail)
      } else {
        setError('Upload failed. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-doc-modal-title"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="upload-doc-modal-title" className="text-lg font-semibold text-slate-900">
              Upload Policy Document
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Ingest a .md, .html, or .pdf document and synchronize the search index.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close upload modal"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto">
          <div className="space-y-4 px-6 py-5">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {error}
              </div>
            )}

            {/* File selector */}
            <div>
              <label htmlFor="upload-file" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                File <span className="text-rose-600">*</span>
              </label>
              <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3">
                <input
                  id="upload-file"
                  type="file"
                  accept=".md,.html,.pdf"
                  disabled={submitting}
                  onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                  className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800 disabled:opacity-50"
                />
              </div>
              {file ? (
                <p className="mt-1 text-xs text-slate-600">
                  Selected: <span className="font-medium text-slate-900">{file.name}</span> ({formatBytes(file.size)})
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Supported formats: .md, .html, .pdf (max 10 MB)</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="upload-title" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Title <span className="text-rose-600">*</span>
                </label>
                <input
                  id="upload-title"
                  type="text"
                  required
                  disabled={submitting}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Remote Work Expense Policy"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="upload-doc-type" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Document Type <span className="text-rose-600">*</span>
                </label>
                <input
                  id="upload-doc-type"
                  type="text"
                  required
                  list="doc-type-suggestions"
                  disabled={submitting}
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  placeholder="policy, faq, procedure…"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
                <datalist id="doc-type-suggestions">
                  <option value="policy" />
                  <option value="faq" />
                  <option value="procedure" />
                  <option value="handbook" />
                  <option value="memo" />
                </datalist>
              </div>

              <div>
                <label htmlFor="upload-access" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Access Level <span className="text-rose-600">*</span>
                </label>
                <select
                  id="upload-access"
                  disabled={submitting}
                  value={access}
                  onChange={(e) => setAccess(e.target.value as 'public' | 'staff')}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                >
                  <option value="public">public (Customer &amp; Staff)</option>
                  <option value="staff">staff (Internal Only)</option>
                </select>
              </div>

              <div>
                <label htmlFor="upload-language" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Language <span className="text-rose-600">*</span>
                </label>
                <input
                  id="upload-language"
                  type="text"
                  required
                  list="language-suggestions"
                  disabled={submitting}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  placeholder="en, fr…"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
                <datalist id="language-suggestions">
                  <option value="en" />
                  <option value="fr" />
                </datalist>
              </div>

              <div>
                <label htmlFor="upload-owner" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Owner <span className="text-rose-600">*</span>
                </label>
                <input
                  id="upload-owner"
                  type="text"
                  required
                  disabled={submitting}
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  placeholder="e.g. HR, Legal, Operations"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="upload-effective-from" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Effective From <span className="text-rose-600">*</span>
                </label>
                <input
                  id="upload-effective-from"
                  type="date"
                  required
                  disabled={submitting}
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="upload-effective-to" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Effective To <span className="font-normal normal-case text-slate-400">(optional)</span>
                </label>
                <input
                  id="upload-effective-to"
                  type="date"
                  disabled={submitting}
                  value={effectiveTo}
                  onChange={(e) => setEffectiveTo(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="upload-version" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Version <span className="font-normal normal-case text-slate-400">(default 1)</span>
                </label>
                <input
                  id="upload-version"
                  type="text"
                  disabled={submitting}
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="1"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="upload-doc-id" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Document ID <span className="font-normal normal-case text-slate-400">(optional slug)</span>
                </label>
                <input
                  id="upload-doc-id"
                  type="text"
                  disabled={submitting}
                  value={docId}
                  onChange={(e) => setDocId(e.target.value)}
                  placeholder="Auto-generated from title if blank"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              )}
              {submitting ? 'Uploading & Indexing…' : 'Upload Document'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
