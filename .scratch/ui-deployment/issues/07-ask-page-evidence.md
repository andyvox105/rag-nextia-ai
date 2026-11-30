# 07: AskPage + citation verification + Evidence Inspector

**What to build:** Two-column Ask page with presets, controls, answer/claims, clickable chunk chips scrolling and highlighting evidence. Spec: docs/ui-deployment-spec.md (read the relevant stories and Implementation/Testing Decisions). Core package policy_assistant must stay unmodified in behavior.

**Blocked by:** 02, 06

**Status:** ready-for-agent

- [ ] Preset chips tagged by challenge; method/as_of/k/mode/model controls; loading state; validation
- [ ] Answerable/Abstained, OK/CHECK:<reason> badges, notes, chunk chips
- [ ] EvidencePanel full passage metadata; click chip scrolls+highlights
- [ ] Footer: model, tokens, latency, mode, audience, note, dropped
