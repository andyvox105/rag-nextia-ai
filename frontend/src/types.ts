export type Role = 'public' | 'staff' | 'admin'

export interface User {
  email: string
  role: Role
  display_name: string
  permissions: string[]
}

export interface LoginResponse {
  access_token: string
  token_type: 'bearer'
  user: {
    email: string
    role: Role
    display_name: string
  }
}

export type MeResponse = User

export type RetrievalMethod = 'bm25' | 'dense' | 'hybrid' | 'rerank'
export type AskMode = 'mock' | 'live'
export type MockModel = 'chat-small' | 'chat-strong'

export interface PresetQuestion {
  id: string
  question: string
  tag: string
  as_of: string
  language: string
  audience: 'public' | 'staff'
}

export interface AskRequest {
  question: string
  method: RetrievalMethod
  k: number
  as_of: string
  mode: AskMode
  model?: MockModel | null
}

export interface ClaimCheck {
  text: string
  chunk_ids: string[]
  ok: boolean
  problems: string[]
  note: string
}

export interface ContextChunk {
  chunk_id: string
  doc_id: string
  title: string
  version: string
  effective_from: string | null
  effective_to: string | null
  access: 'public' | 'staff'
  section: string
  text: string
}

export interface DroppedChunk {
  chunk_id: string
  reason: string
}

export interface AskMeta {
  model: string
  input_tokens: number
  output_tokens: number
  latency_s: number
  note: string
  mode: AskMode
  audience: 'public' | 'staff'
}

export interface AskResponse {
  answer: {
    answerable: boolean
    answer: string
    claims: ClaimCheck[]
  } | null
  context: {
    tokens: number
    chunks: ContextChunk[]
    dropped: DroppedChunk[]
  }
  meta: AskMeta
  problem: string | null
  error?: string
  fallback_mode?: 'mock'
}

export interface DocumentRecord {
  doc_id: string
  title: string
  version: string
  source?: string
  access: 'public' | 'staff'
  language: string
  format: string
  effective_from: string | null
  effective_to: string | null
  owner: string
  doc_type: string
  chunk_count: number
  is_builtin: boolean
  is_system_doc?: boolean
}

export interface ChunkRecord {
  chunk_id: string
  doc_id?: string
  version: string
  position: number
  sections: string[]
  pages: number[]
  text: string
  access?: 'public' | 'staff'
}

export interface UploadDocumentResponse {
  document: DocumentRecord
  chunk_count: number
}

export interface DeleteDocumentResponse {
  deleted: string
  chunks_removed: number
}

export interface PipelineStage {
  id: string
  title: string
  detail: string
}

export interface RetrievalBenchmarkRow {
  method: string
  k: number
  questions: number
  hit_at_5: number
  recall_at_5: number
  precision_at_5: number
  mrr_at_5: number
  p95_latency_ms: number
}

export interface BenchmarksResponse {
  pipeline_stages: PipelineStage[]
  benchmarks: {
    eval_set: { total_questions: number; scored_questions: number; k: number }
    retrieval: RetrievalBenchmarkRow[]
    rbac: { pass_rate_pct: number; staff_queries_tested: number; leaks: number }
    citation: {
      grounding_precision_pct: number
      verified_claims: number
      total_claims: number
      answers_audited: number
    }
  }
  corpus_stats: {
    builtin_documents: number
    uploaded_documents: number
    total_chunks: number
  }
  guardrails: {
    max_upload_mb: number
    max_pdf_pages: number
    upload_ttl_minutes: number
    max_question_chars: number
    live_rate_limits: { limit: number; window_s: number }[]
    upload_rate_limit_per_day: number
  }
}
