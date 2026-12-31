/** The measurable part of the $10K checklist (docs/QUALITY.md): motion, contrast, targets, structure, layout. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { startApp } from '../helpers.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
let app: Awaited<ReturnType<typeof startApp>>;
let browser: any;
before(async () => { app = await startApp(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await app?.stop(); });

const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function open(t: any, options: object, path = '/') {
  const context = await browser.newContext(options);
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(app.url + path);
  return page;
}
const scrollThrough = (page: any, pause = 40) => page.evaluate(async (ms: number) => {
  for (let y = 0; y < document.body.scrollHeight; y += 250) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, ms)); }
}, pause);

/** Walks through the whole wizard; `look` is called in every step. */
async function toSummary(page: any, look: (where: string) => Promise<void> = async () => {}) {
  const fill = [
    async () => page.check('[name="services"][value="facade"]'),
    async () => { await page.selectOption('#f-propertyType', 'flat'); await page.selectOption('#f-condition', 'worn'); },
    async () => {},
    async () => { await page.fill('#f-postalCode', '10115'); await page.fill('#f-city', 'Berlin'); await page.selectOption('#f-timeframe', { index: 1 }); },
    async () => { await page.fill('#f-name', 'Test Person'); await page.fill('#f-email', 'test@example.org'); },
  ];
  for (const [i, step] of fill.entries()) {
    await step();
    await look(`step ${i + 1}`);
    await page.click('[data-next]');
  }
  await look('step 6');
}
async function chooseDay(page: any) {
  await page.locator('.calendar td button:not([aria-disabled])').first().click();
  await page.locator('#t-windows input').first().check({ force: true });
}

/** Text contrast against the nearest opaque background; text on photos is not judged here. */
const lowContrast = (page: any) => page.evaluate(() => {
  const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
  const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  const bad: string[] = [];
  let checked = 0;
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join('');
    if (!text || !el.checkVisibility({ visibilityProperty: true }) || el.closest('.sr, .trap, [aria-disabled], svg, option')) continue;
    let node: HTMLElement | null = el, background = [247, 244, 238];
    for (; node; node = node.parentElement) { const c = parse(getComputedStyle(node).backgroundColor); if (c.length === 3 || c[3] === 1) { background = c.slice(0, 3); break; } }
    const style = getComputedStyle(el);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const [a, b] = [lum(parse(style.color).slice(0, 3)), lum(background)].sort((x, y) => y - x);
    const ratio = (a! + 0.05) / (b! + 0.05);
    checked++;
    if (ratio < (large ? 3 : 4.5)) bad.push(`${ratio.toFixed(2)} ${el.tagName}.${el.className} "${text.slice(0, 30)}"`);
  }
  return { bad, checked };
});

test('contrast: every visible text meets WCAG AA, on all pages, in the wizard and in the dialog', async (t) => {
  for (const [options, path] of [[desktop, '/'], [phone, '/'], [phone, '/impressum'], [phone, '/datenschutz'], [phone, '/agb']] as const) {
    const page = await open(t, { ...options, reducedMotion: 'reduce' }, path);
    const { bad, checked } = await lowContrast(page);
    assert.ok(checked > 10);
    assert.deepEqual(bad, [], path);
  }
  const page = await open(t, { ...phone, reducedMotion: 'reduce' });
  const judge = async (where: string) => assert.deepEqual((await lowContrast(page)).bad, [], where);
  await page.click('[data-next]');
  await judge('error');
  await toSummary(page, judge);
  await page.click('[data-submit]');
  await page.locator('#done').waitFor();
  await judge('sent');
  await page.click('.header-icons > [data-appointment]');
  await chooseDay(page);
  await judge('calendar');
  await page.click('[data-continue]');
  await judge('contact');
});

test('no horizontal overflow from 320 to 1920 pixels', async (t) => {
  const page = await open(t, desktop);
  for (const width of [320, 360, 390, 430, 600, 761, 768, 900, 1020, 1021, 1100, 1240, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth,
      headings: [...document.querySelectorAll<HTMLElement>('h1, h2, h3, .button, .tile span')].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1 && e.clientWidth).map((e) => e.textContent!.trim()) }));
    assert.deepEqual(wide, { page: 0, headings: [] }, `${width}px`);
  }
});

test('the words over the roller picture stay readable at every width', async (t) => {
  const reader = await open(t, desktop);
  await reader.goto('about:blank');
  for (const width of [320, 390, 600, 720, 760, 761, 900, 1020, 1021, 1440, 1920]) {
    const page = await open(t, { viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.locator('.cta').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => { const i = document.querySelector<HTMLImageElement>('.cta img')!; return i.complete && i.naturalWidth > 0; });
    const lines = await page.evaluate(() => {
      const band = document.querySelector('.cta')!.getBoundingClientRect();
      const rects = [...document.querySelectorAll('.cta h2, .cta p')].flatMap((e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()]; });
      document.querySelector<HTMLElement>('.cta-copy')!.style.opacity = '0';
      return rects.map((r) => ({ x: r.x - band.x, y: r.y - band.y, w: r.width, h: r.height }));
    });
    const png = (await page.locator('.cta').screenshot()).toString('base64');
    const brightest = await reader.evaluate(async ({ png, lines }: any) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      const pen = canvas.getContext('2d')!;
      pen.drawImage(image, 0, 0);
      const linear = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      let max = 0;
      for (const l of lines) {
        const d = pen.getImageData(l.x, l.y, l.w, l.h).data;
        for (let i = 0; i < d.length; i += 4) max = Math.max(max, 0.2126 * linear(d[i]!) + 0.7152 * linear(d[i + 1]!) + 0.0722 * linear(d[i + 2]!));
      }
      return max;
    }, { png, lines });
    assert.ok(1.05 / (brightest + 0.05) >= 4.5, `${width}px: ${(1.05 / (brightest + 0.05)).toFixed(1)}`);
  }
});

test('a note closes once its link is used', async (t) => {
  const page = await open(t, phone);
  await page.click('.reach li:nth-child(2) button');
  await page.click('.popover:popover-open a');
  await page.waitForFunction(() => !document.querySelector(':popover-open'));
});

test('labels fit their controls in every step, also on the narrowest phone', async (t) => {
  for (const width of [320, 360, 768, 1024]) {
    const page = await open(t, { viewport: { width, height: 740 }, reducedMotion: 'reduce' });
    // A single word stays on one line; it must not lose its last letter to the next.
    assert.deepEqual(await page.locator('.tile b').evaluateAll((all: any[]) => all.filter((e) => !/\s/.test(e.textContent.trim()) && e.offsetHeight > parseFloat(getComputedStyle(e).lineHeight) * 1.5).map((e) => e.textContent)), [], `${width}px`);
    await toSummary(page, async (where) => {
      const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll<HTMLElement>('.wizard :is(.button, .tile span, .segmented span, h3)')].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent!.trim()) }));
      assert.deepEqual(wide, { page: 0, cut: [] }, `${width}px, ${where}`);
    });
  }
});

test('touch targets are at least 24 px, the main ones 44 px', async (t) => {
  const page = await open(t, phone);
  const small = await page.evaluate(() => {
    const size = (e: Element) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); };
    const visible = [...document.querySelectorAll<HTMLElement>('a, button, summary, select, input:not([type="range"])')].filter((e) => e.checkVisibility() && !e.closest('.trap'));
    return {
      minimum: visible.filter((e) => size(e) < 24 && !e.closest('p') && !e.matches('.skip')).map((e) => e.outerHTML.slice(0, 80)),
      main: visible.filter((e) => e.matches('.button, .icon-button, .menu summary, .tile input, .services a, .text-action, .faq summary') && size(e) < 44).map((e) => e.outerHTML.slice(0, 80)),
    };
  });
  assert.deepEqual(small, { minimum: [], main: [] });
});

test('structure: one h1, no skipped levels, unique ids, named landmarks, controls and images', async (t) => {
  for (const path of ['/', '/impressum', '/datenschutz', '/agb']) {
    const page = await open(t, desktop, path);
    const found = await page.evaluate(() => {
      const levels = [...document.querySelectorAll('main :is(h1, h2, h3, h4)')].filter((h) => !h.closest('dialog, [hidden]')).map((h) => Number(h.tagName[1]));
      const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
      const broken = [...document.querySelectorAll('[aria-labelledby], [aria-describedby], label[for]')].flatMap((e) => [e.getAttribute('aria-labelledby'), e.getAttribute('aria-describedby'), e.getAttribute('for')].filter(Boolean).flatMap((v) => v!.split(' '))).filter((id) => !document.getElementById(id));
      return {
        h1: levels.filter((l) => l === 1).length, skipped: levels.some((l, i) => i > 0 && l > levels[i - 1]! + 1), twice: ids.filter((id, i) => ids.indexOf(id) !== i), broken,
        images: [...document.images].filter((i) => !i.hasAttribute('alt') || !i.getAttribute('width') || !i.getAttribute('height')).length,
        navs: [...document.querySelectorAll('nav')].filter((n) => !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')).length,
        nameless: [...document.querySelectorAll<HTMLElement>('a, button, summary')].filter((e) => !(e.getAttribute('aria-label') || e.textContent!.trim() || e.querySelector('img[alt]'))).length,
        lang: document.documentElement.lang, title: document.title.length > 10, description: (document.querySelector('meta[name="description"]') as HTMLMetaElement)?.content.length > 40,
      };
    });
    assert.deepEqual(found, { h1: 1, skipped: false, twice: [], broken: [], images: 0, navs: 0, nameless: 0, lang: 'de', title: true, description: true }, path);
  }
});

test('reduced motion: nothing moves, nothing waits hidden', async (t) => {
  const page = await open(t, { ...desktop, reducedMotion: 'reduce' });
  await page.evaluate(() => { (window as any).moved = []; for (const e of ['animationstart', 'transitionrun']) document.addEventListener(e, (x: any) => (window as any).moved.push(x.animationName ?? x.propertyName), true); });
  await scrollThrough(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.check('[name="services"][value="interior"]');
  await page.click('[data-next]');
  await page.click('.header-icons > [data-appointment]');
  await page.click('[data-month="1"]');
  await page.keyboard.press('Escape');
  await page.locator('.faq summary').first().click();
  assert.deepEqual(await page.evaluate(() => ({ moved: (window as any).moved, running: document.getAnimations().length, waiting: document.querySelectorAll('.unpainted, .painting').length })), { moved: [], running: 0, waiting: 0 });
});

test('motion: sections are painted once, everything ends visible, the layout never shifts', async (t) => {
  for (const options of [desktop, phone]) {
    const context = await browser.newContext(options);
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    // Observed from the first moment, so shifts while loading count as well.
    await page.addInitScript(() => { (window as any).shift = 0; new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).shift += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    await page.goto(app.url);
    await page.waitForFunction(() => document.querySelectorAll('.unpainted').length > 4);
    assert.equal(await page.locator('.hero .unpainted').count(), 0, 'nothing in the first view waits');
    await scrollThrough(page, 60);
    // Pictures beyond the edge of the swipeable list are painted when they are swiped in.
    await page.evaluate(async () => { const list = document.querySelector('.references ul')!; list.scrollIntoView({ behavior: 'instant' }); for (let x = 0; x < list.scrollWidth; x += 150) { list.scrollLeft = x; await new Promise((r) => setTimeout(r, 60)); } });
    await page.waitForFunction(() => document.querySelectorAll('.unpainted, .painting').length === 0);
    assert.ok(await page.evaluate(() => (window as any).shift) < 0.05);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.cta')!).maskImage), 'none');
  }
});

test('without JavaScript every section is visible and the header leads on', async (t) => {
  const page = await open(t, { ...desktop, javaScriptEnabled: false });
  assert.equal(await page.locator('.unpainted').count(), 0);
  assert.ok(await page.locator('.header-cta').isVisible());
  assert.ok(await page.locator('#h-faq').isVisible());
});

test('before/after: the demonstration stops as soon as somebody takes over', async (t) => {
  const page = await open(t, desktop);
  await page.waitForFunction(() => document.querySelector('.compare')!.classList.contains('unpainted'));
  await page.locator('.compare').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('.compare')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForFunction(() => document.querySelector('.compare')!.classList.contains('painting'));
  const box = await page.locator('.compare').boundingBox();
  await page.mouse.move(box.x + box.width * 0.25, box.y + 80);
  await page.mouse.down();
  assert.equal(await page.locator('.painting.compare').count(), 0);
  await page.mouse.up();
  assert.equal(await page.inputValue('.compare input'), '25');
  await page.waitForFunction(() => Math.abs(document.querySelector('.compare-handle')!.getBoundingClientRect().left - document.querySelector('.compare')!.getBoundingClientRect().left - document.querySelector('.compare')!.clientWidth * 0.25) < 3);
});

test('services further down show what the wizard already holds; the menu shows the place', async (t) => {
  const page = await open(t, desktop);
  await page.check('[name="services"][value="facade"]');
  await page.locator('#leistungen').scrollIntoViewIfNeeded();
  assert.ok(await page.locator('[data-service="facade"] .picked').isVisible());
  assert.equal(await page.locator('[data-service="interior"] .picked').isVisible(), false);
  await page.click('[data-service="interior"]');
  assert.ok(await page.isChecked('[name="services"][value="interior"]'));
  const marked = () => page.locator('.nav [aria-current]').allTextContents();
  for (const height of [700, 900, 1080]) {
    await page.setViewportSize({ width: 1440, height });
    for (const name of ['Leistungen', 'Projekte', 'Ablauf', 'FAQ', 'Kontakt']) {
      await page.click(`.nav a:text-is("${name}")`);
      assert.deepEqual(await marked(), [name], `${height}: ${name} chosen`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Home');
  await page.waitForFunction(() => scrollY === 0 && !document.querySelector('.nav [aria-current]'));
  for (const [id, name] of [['leistungen', 'Leistungen'], ['projekte', 'Projekte'], ['ablauf', 'Ablauf']]) {
    await page.evaluate((x: string) => scrollTo({ top: document.getElementById(x)!.getBoundingClientRect().top + scrollY - 150, behavior: 'instant' }), id);
    await page.waitForFunction((x: string) => [...document.querySelectorAll('.nav [aria-current]')].map((e) => e.textContent).join() === x, name);
  }
});

/** Presses Tab (or Shift+Tab) and reports every stop whose focus mark cannot be seen or whose control is covered. */
async function tabThrough(page: any, key: string, times: number) {
  const problems: string[] = [];
  let steps = 0;
  for (; steps < times; steps++) {
    await page.keyboard.press(key);
    const problem = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      if (e === document.body) return null;
      const shown = e.matches('.tile input, .segmented input') ? e.nextElementSibling! : e.closest('.compare') ?? (e.matches('.dropzone input') ? e.parentElement! : e);
      const r = shown.getBoundingClientRect();
      const s = getComputedStyle(shown);
      const [left, top, right, bottom] = [Math.max(r.left, 0), Math.max(r.top, 0), Math.min(r.right, innerWidth), Math.min(r.bottom, innerHeight)];
      // At least one of nine points must really belong to the control: not hidden behind menu, header or button bar.
      const free = [0.1, 0.5, 0.9].some((x) => [0.1, 0.5, 0.9].some((y) => { const hit = document.elementFromPoint(left + (right - left) * x, top + (bottom - top) * y); return !!hit && (shown.contains(hit) || hit.contains(shown) && !hit.matches('body, main, html, dialog') || !!hit.closest('label')?.contains(e)); }));
      return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && right > left && bottom > top && free ? '' : e.outerHTML.slice(0, 90);
    });
    if (problem === null) break;
    if (problem) problems.push(problem);
  }
  return { problems, steps };
}

test('keyboard: every stop shows its focus uncovered, forwards and backwards, at normal and small height', async (t) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 720, height: 450 }, { width: 390, height: 500 }]) {
    const page = await open(t, { viewport, reducedMotion: 'reduce' });
    const there = await tabThrough(page, 'Tab', 90);
    assert.ok(there.steps > 30);
    assert.deepEqual(there.problems, [], `${viewport.width}, forwards`);
    assert.deepEqual((await tabThrough(page, 'Shift+Tab', 40)).problems, [], `${viewport.width}, backwards`);
  }
});

test('keyboard: the menu closes when focus leaves it; the dialog keeps its fields clear of the button bar', async (t) => {
  const page = await open(t, { viewport: { width: 720, height: 450 }, reducedMotion: 'reduce' });
  await page.focus('.menu summary');
  await page.keyboard.press('Enter');
  assert.deepEqual((await tabThrough(page, 'Tab', 20)).problems, []);
  assert.equal(await page.locator('.menu').getAttribute('open'), null);
  await page.click('.menu summary');
  await page.click('.menu [data-appointment]');
  await chooseDay(page);
  await page.click('[data-continue]');
  assert.deepEqual((await tabThrough(page, 'Tab', 12)).problems, []);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement!.matches('.menu summary'));
});

test('high contrast mode: a chosen option differs from the others', async (t) => {
  const page = await open(t, { ...desktop, forcedColors: 'active' });
  await page.click('.header-icons > [data-appointment]');
  await page.locator('.calendar td button').first().waitFor();
  const colours = await page.locator('#appointment [name="type"] + span').evaluateAll((all: any[]) => all.map((e) => getComputedStyle(e).backgroundColor));
  assert.notEqual(colours[0], colours[1]);
});

test('errors without a text field of their own are announced', async (t) => {
  const page = await open(t, desktop);
  for (const id of ['e-files', 'te-date', 'te-window']) assert.equal(await page.locator(`#${id}`).getAttribute('role'), 'alert', id);
  assert.equal(await page.locator('#f-files').getAttribute('aria-describedby'), 'e-files');
});

test('a correction after a lost answer is not swallowed; nothing can be changed while sending', async (t) => {
  const page = await open(t, { ...phone, reducedMotion: 'reduce' });
  await toSummary(page);
  let lost = false;
  await page.route('**/api/v1/inquiries', async (route: any) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch(); // stored …
    await new Promise((r) => setTimeout(r, 300));
    await route.abort(); // … but the answer never arrives
  });
  const before = app.service.list({ id: 'q', role: 'operator' }).length;
  await page.click('[data-submit]');
  assert.ok(await page.locator('[data-back]').isDisabled());
  assert.ok(await page.locator('[data-step="6"]').evaluate((e: any) => e.inert));
  await page.locator('[data-service="interior"]').evaluate((e: any) => e.click());
  assert.ok(await page.locator('[data-step="6"]').isVisible(), 'the list of services does not interfere');
  assert.equal(await page.locator('[name="services"]:checked').count(), 1);
  await page.locator('#form-error').waitFor();
  await page.click('[aria-label="Kontakt ändern"]');
  await page.fill('#f-email', 'neu@example.org');
  await page.click('[data-next]');
  await page.click('[data-submit]');
  await page.getByText('bereits eingegangen').waitFor();
  assert.equal(await page.locator('#done').isVisible(), false);
  await page.click('[data-submit]');
  await page.locator('#done').waitFor();
  assert.equal(app.service.list({ id: 'q', role: 'operator' }).length, before + 2);
  assert.equal(await page.locator('#summary').textContent(), '');
});
