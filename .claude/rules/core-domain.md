---
paths:
  - "src/core/**"
  - "src/modules/**"
---
- No imports from `src/web` or `src/infra` here (infrastructure is injected through `core/ports.ts`).
- New entities and actions name an actor and a permission in `core/identity.ts`.
- Events carry ids and facts, never personal data.
- Catalog ids are a public contract: add, do not rename.
