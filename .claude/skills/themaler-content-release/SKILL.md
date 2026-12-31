---
name: themaler-content-release
description: Gate for publishing company data, prices, reviews, references, images or legal texts on the THE MALER website.
disable-model-invocation: true
---
For every item require from the owner, and record in the report:
- company data / legal texts: source, and lawyer approval before `legalTextsApproved: true`;
- prices: who approved and when (`validatedBy`, `validatedAt`);
- reviews: real quote, written consent (`approvedAt`, `consentReference`);
- references and images: usage rights; `kind: "project"` only for real own work, AI images labelled;
- claims (`freeEstimate`, `masterBusiness`): proof that they are true.
Without it, leave the value null or the placeholder. Never fill gaps with plausible text.
