# 10: Docker, HF Spaces, README, smoke test

**What to build:** Single multi-stage image serving API+SPA on 7860 with pre-cached HF weights; README documents HF metadata, env vars, architecture, demo accounts. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** 07, 08, 09

**Status:** ready-for-agent

- [ ] Dockerfile: node:20-slim SPA build, python:3.12-slim CPU torch, weights cached, uvicorn :7860
- [ ] README updated; .dockerignore
- [ ] Smoke test documented/run if Docker available; 77 core tests pass
