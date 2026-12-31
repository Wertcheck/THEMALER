---
name: themaler-review
description: Independent review gate for THE MALER. Use before a change is called done.
---
1. Start `themaler-qa-reviewer` and, if forms, uploads, storage, API or legal text are touched,
   `themaler-security-privacy-reviewer`, in parallel.
2. Brief them with scope and paths only, not with your own conclusions.
3. Check each finding yourself before acting; record fixed, rejected (with reason) or open.
4. Gate: no open Critical or High finding. Medium and Low may stay open if listed in the report.
5. After fixes, re-run `themaler-verify`; re-review if the fix is substantial.
