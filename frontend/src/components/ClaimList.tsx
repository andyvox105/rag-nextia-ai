import type { ClaimCheck } from '../types'

interface ClaimListProps {
  claims: ClaimCheck[]
  availableChunkIds: Set<string>
  activeChunkId: string | null
  onSelectChunk: (chunkId: string) => void
}

const SEVERE_PROBLEMS = new Set(['missing_id', 'not_in_context', 'not_allowed'])

function problemBadgeClass(problem: string): string {
  if (SEVERE_PROBLEMS.has(problem)) {
    return 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/25'
  }
  return 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25'
}

export function ClaimList({
  claims,
  availableChunkIds,
  activeChunkId,
  onSelectChunk,
}: ClaimListProps) {
  if (claims.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-500">
        No individual claims were emitted for this response.
      </div>
    )
  }

  return (
    <div className="space-y-3" aria-label="Claim citation verification">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Claim Verification ({claims.length})
        </h3>
        <span className="text-xs text-slate-500">Click any [chunk_id] to inspect evidence</span>
      </div>

      <ul className="space-y-2.5">
        {claims.map((claim, idx) => {
          const problems = claim.problems.length > 0 ? claim.problems : claim.ok ? [] : ['check_failed']

          return (
            <li
              key={`${idx}-${claim.text.slice(0, 24)}`}
              className={`rounded-xl border p-3.5 transition-colors ${
                claim.ok
                  ? 'border-slate-200 bg-white'
                  : 'border-amber-200/90 bg-amber-50/30'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {claim.ok ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    OK
                  </span>
                ) : (
                  problems.map((problem, pIdx) => (
                    <span
                      key={`${problem}-${pIdx}`}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${problemBadgeClass(problem)}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-75" aria-hidden="true" />
                      CHECK: {problem}
                    </span>
                  ))
                )}

                {claim.chunk_ids.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {claim.chunk_ids.map((chunkId) => {
                      const inContext = availableChunkIds.has(chunkId)
                      const isActive = activeChunkId === chunkId

                      return (
                        <button
                          key={chunkId}
                          type="button"
                          onClick={() => onSelectChunk(chunkId)}
                          title={
                            inContext
                              ? `Jump to passage ${chunkId} in Evidence Inspector`
                              : `${chunkId} is not in the retrieved context passages`
                          }
                          className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-xs font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                            isActive
                              ? 'bg-indigo-600 text-white shadow-xs ring-1 ring-indigo-600'
                              : inContext
                                ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20 hover:bg-indigo-100 hover:text-indigo-900'
                                : 'border border-dashed border-rose-300 bg-rose-50/70 text-rose-700 hover:bg-rose-100'
                          }`}
                        >
                          [{chunkId}]
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <p className="mt-2 text-sm leading-relaxed text-slate-800">{claim.text}</p>

              {claim.note && (
                <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">Note:</span>
                  <span>{claim.note}</span>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
