---
name: themaler-feature
description: Workflow for any feature or larger change in THE MALER, from analysis to independently reviewed result.
---
1. **Analyse:** git status and diff; read the affected code. Leave foreign changes alone.
2. **Design:** if src/core, the schema or the API changes, ask `themaler-architect`. State the plan.
3. **Implement:** small changes yourself; larger independent parts via `themaler-web-engineer` and
   `themaler-backend-engineer`. Never let two agents edit the same files at once.
4. **Verify:** run the skill `themaler-verify`.
5. **Review:** run the skill `themaler-review`. Fix Critical and High, then verify again.
6. **Report:** what was implemented, what was tested with numbers, findings, open points.
No commit or push without the owner's explicit approval.
