// Cold-cache load measurement in Chromium under two fixed profiles. Usage: node tools/measure-performance.cjs [url]
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:3000/';
const profiles = [
  { name: 'Desktop, 10 Mbit/s, 40 ms, CPU 1x', viewport: { width: 1440, height: 900 }, down: 10e6 / 8, up: 5e6 / 8, latency: 40, cpu: 1 },
  { name: 'Mobil, 1,6 Mbit/s, 150 ms, CPU 4x', viewport: { width: 390, height: 844 }, down: 1.6e6 / 8, up: 750e3 / 8, latency: 150, cpu: 4, mobile: true },
];
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

(async () => {
  const browser = await chromium.launch();
  for (const p of profiles) {
    const runs = [];
    for (let i = 0; i < 5; i++) {
      const context = await browser.newContext({ viewport: p.viewport, isMobile: !!p.mobile, deviceScaleFactor: p.mobile ? 3 : 1 });
      const page = await context.newPage();
      const session = await context.newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: p.down, uploadThroughput: p.up, latency: p.latency });
      await session.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
      await page.addInitScript(() => {
        window.__m = { lcp: 0, cls: 0 };
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      runs.push(await page.evaluate(() => ({
        ...window.__m,
        fcp: performance.getEntriesByName('first-contentful-paint')[0].startTime,
        load: performance.getEntriesByType('navigation')[0].loadEventEnd,
        kb: (performance.getEntriesByType('resource').reduce((s, r) => s + r.transferSize, 0) + performance.getEntriesByType('navigation')[0].transferSize) / 1024,
      })));
      await context.close();
    }
    const m = (key) => median(runs.map((r) => r[key]));
    console.log(`${p.name}: FCP ${Math.round(m('fcp'))} ms, LCP ${Math.round(m('lcp'))} ms, load ${Math.round(m('load'))} ms, CLS ${m('cls').toFixed(3)}, ${Math.round(m('kb'))} KB (Median aus 5)`);
  }
  await browser.close();
})();
