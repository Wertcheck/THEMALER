---
paths:
  - "src/infra/**"
  - "src/modules/**"
  - "src/web/api.ts"
  - "src/web/pages/legal.ts"
---
- Every new stored field needs a purpose, a deletion path and a line in the privacy text.
- No personal data in logs, events, URLs or webhooks.
- Uploaded files are untrusted and are never served back without authentication.
