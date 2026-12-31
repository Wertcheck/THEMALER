---
name: themaler-verify
description: Run the THE MALER quality checks and report honest status. Use before claiming that something works.
---
Run and report actual output:
1. `npm run typecheck`
2. `npm test`
3. `npm run test:e2e` (Chromium)
4. For layout or asset changes: start the server, take desktop and phone screenshots and look at them;
   run `node tools/measure-performance.cjs` (target: LCP below 2000 ms in both profiles).

Label each item BESTANDEN, NICHT BESTANDEN or NICHT GETESTET. Firefox, WebKit, real devices, screen
readers and Lighthouse/axe are NICHT GETESTET unless actually run. Never weaken a test to make it pass.
