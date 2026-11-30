# 05: Admin upload/delete with index sync

**What to build:** Admin uploads .md/.html/.pdf with metadata, becomes searchable; can delete uploads only. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] Upload stores to separate uploads dir, normalizes metadata (doc_id, version) for all 3 formats, syncs index under asyncio.Lock, returns doc + chunk count
- [ ] Invalid extension/metadata/file -> 400/422, index intact
- [ ] DELETE uploaded doc works; built-in -> 403; missing -> 404; public/staff -> 403 on both endpoints
- [ ] Test: upload -> ask finds it -> delete removes it
