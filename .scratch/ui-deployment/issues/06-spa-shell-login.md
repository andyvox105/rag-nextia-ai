# 06: SPA shell + login + session

**What to build:** React+TS+Vite+Tailwind app with login (form + 3 Quick Demo cards), header with role badge/tabs/logout, session restore, 401 redirect; FastAPI serves built SPA at / with fallback. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Central API client attaches JWT, handles 401
- [ ] LoginPage error on bad credentials; Quick Demo describes permissions
- [ ] Session restored via /api/auth/me on reload
- [ ] npm run build succeeds; Vite dev proxies /api
