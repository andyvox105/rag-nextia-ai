# 03: Live mode + per-IP rate limit + provider errors

**What to build:** mode=live uses an injectable OpenAI-compatible provider with sliding-window per-IP limit. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Live succeeds with injected fake provider up to LIVE_RATE_LIMIT_PER_HOUR (default 15)
- [ ] 429 with retry metadata afterwards; X-Forwarded-For respected
- [ ] ProviderError/quota mapped to structured error enabling Mock fallback
- [ ] API key/JWT secret never in responses or logs; no test calls a real LLM
