# 04: Documents read-only with RBAC

**What to build:** Staff/admin browse documents and chunks; public restricted. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** 01

**Status:** done

- [x] GET /api/documents with metadata + is_builtin; public sees only public docs
- [x] GET /api/documents/{doc_id}/chunks: 403 public->staff doc, 404 missing
- [x] is_builtin determined by source (built-in corpus vs uploads dir)
