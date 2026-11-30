# 02: Presets + /api/ask (Mock) with RBAC

**What to build:** Authenticated users get preset questions and can ask in mock mode; audience is derived from JWT role only. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** 01

**Status:** done

- [x] GET /api/questions/presets (Q22,Q32,Q14,Q56,Q21), staff-only filtered for public
- [x] POST /api/ask mock chat-small/chat-strong returns documented schema incl. claims ok/problems/note
- [x] Client-sent audience ignored; public never gets staff chunks
- [x] as_of today/none/date, method, k handled; question 1..500 chars validated
- [x] RecordingNotFound returns clear non-crashing structured error
