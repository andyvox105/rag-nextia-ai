# 01: API skeleton + JWT login

**What to build:** A FastAPI backend (new package, create_app factory with injectable paths/secret/provider, singleton lifespan for Store/LocalEmbedder/Reranker/Retriever). Users can log in as public/staff/admin demo accounts and call /api/auth/me. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] POST /api/auth/login returns token+user, 401 on bad credentials
- [ ] GET /api/auth/me works with valid token; missing/tampered/expired -> 401
- [ ] get_current_user and require_role guards exist
- [ ] Tests via TestClient with real Store in tmp dir; 77 core tests still pass
