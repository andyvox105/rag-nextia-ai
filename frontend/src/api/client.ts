import type {
  AskRequest,
  AskResponse,
  BenchmarksResponse,
  ChunkRecord,
  DeleteDocumentResponse,
  DocumentRecord,
  LoginResponse,
  MeResponse,
  PresetQuestion,
  UploadDocumentResponse,
} from '../types'

const TOKEN_STORAGE_KEY = 'policy_assistant_token'

export class ApiError extends Error {
  status: number
  detail: string
  retryAfter?: number
  payload?: unknown

  constructor(status: number, detail: string, options?: { retryAfter?: number; payload?: unknown }) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.retryAfter = options?.retryAfter
    this.payload = options?.payload
  }
}

type UnauthorizedHandler = (code?: string) => void

let onUnauthorized: UnauthorizedHandler | null = null

export function setOnUnauthorized(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler
}

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export function clearToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export interface ApiFetchOptions extends RequestInit {
  /** Skip attaching Authorization header and skip triggering global 401 redirect. */
  skipAuth?: boolean
}

async function parseErrorBody(response: Response): Promise<{ detail: string; payload?: unknown }> {
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try {
      const data = await response.json()
      if (typeof data?.detail === 'string') {
        return { detail: data.detail, payload: data }
      }
      if (Array.isArray(data?.detail) && data.detail.length > 0) {
        const first = data.detail[0]
        const msg = typeof first?.msg === 'string' ? first.msg : JSON.stringify(first)
        return { detail: msg, payload: data }
      }
      if (typeof data?.message === 'string') {
        return { detail: data.message, payload: data }
      }
      return { detail: response.statusText || `HTTP ${response.status}`, payload: data }
    } catch {
      return { detail: response.statusText || `HTTP ${response.status}` }
    }
  }
  const text = await response.text().catch(() => '')
  return { detail: text || response.statusText || `HTTP ${response.status}` }
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { skipAuth = false, headers: rawHeaders, ...rest } = options
  const headers = new Headers(rawHeaders)

  let sentToken = false
  if (!skipAuth) {
    const token = getToken()
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`)
      sentToken = true
    }
  }

  if (rest.body && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(path, { ...rest, headers })

  if (!response.ok) {
    const { detail, payload } = await parseErrorBody(response)
    const retryHeader = response.headers.get('retry-after')
    const retryAfter = retryHeader ? Number(retryHeader) : undefined

    if (response.status === 401 && !skipAuth) {
      clearToken()
      if (sentToken) {
        const code =
          payload && typeof payload === 'object' && 'code' in payload && typeof (payload as { code?: unknown }).code === 'string'
            ? (payload as { code: string }).code
            : undefined
        onUnauthorized?.(code)
      }
    }

    throw new ApiError(response.status, detail, {
      retryAfter: Number.isFinite(retryAfter) ? retryAfter : undefined,
      payload,
    })
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  return apiFetch<T>(path, {
    method: 'POST',
    body: formData,
  })
}

export async function loginRequest(email: string, password: string): Promise<LoginResponse> {
  return apiFetch<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
    skipAuth: true,
  })
}

export async function fetchMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/api/auth/me')
}

export async function fetchPresets(): Promise<PresetQuestion[]> {
  return apiFetch<PresetQuestion[]>('/api/questions/presets')
}

export async function askQuestion(payload: AskRequest): Promise<AskResponse> {
  return apiFetch<AskResponse>('/api/ask', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchDocuments(): Promise<DocumentRecord[]> {
  return apiFetch<DocumentRecord[]>('/api/documents')
}

export async function fetchDocumentChunks(docId: string): Promise<ChunkRecord[]> {
  return apiFetch<ChunkRecord[]>(`/api/documents/${encodeURIComponent(docId)}/chunks`)
}

export async function uploadDocument(formData: FormData): Promise<UploadDocumentResponse> {
  return apiUpload<UploadDocumentResponse>('/api/documents/upload', formData)
}

export async function deleteDocument(docId: string): Promise<DeleteDocumentResponse> {
  return apiFetch<DeleteDocumentResponse>(`/api/documents/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  })
}

export async function fetchBenchmarks(): Promise<BenchmarksResponse> {
  return apiFetch<BenchmarksResponse>('/api/meta/benchmarks')
}
