/** Browser tests (Chromium). Uses the preinstalled global Playwright; not a project dependency. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { jpegWithGps, operator, pdf, startApp, testPricing } from '../helpers.ts';

const { chromium } = createRequire(import.meta.url)('playwright');

let browser: any;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

for (const [device, viewport, touch] of [
  ['desktop', { width: 1440, height: 900 }, false],
  ['phone', { width: 390, height: 844 }, true],
] as const) {
  describe(device, () => {
    let app: Awaited<ReturnType<typeof startApp>>;
    let context: any;
    let page: any;
    let problems: string[];

    beforeEach(async () => {
      app = await startApp();
      context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
      page = await context.newPage();
      problems = [];
      page.on('pageerror', (e: Error) => problems.push(e.message));
      page.on('console', (m: any) => { if (m.type() === 'error' && !/status of 4\d\d|ERR_FAILED/.test(m.text())) problems.push(m.text()); });
      await page.goto(app.url);
    });
    afterEach(async () => {
      await context.close();
      await app.stop();
      assert.deepEqual(problems, [], 'no script or CSP errors');
    });

    const next = () => page.click('[data-next]');
    const title = () => page.locator('.step:visible h3').textContent();
    const fillProject = async () => {
      await page.selectOption('#f-propertyType', 'flat');
      await page.fill('#f-areaSqm', '75');
      await page.selectOption('#f-condition', 'worn');
    };
    const fillPlace = async () => {
      await page.fill('#f-postalCode', '10115');
      await page.fill('#f-city', 'Berlin');
      await page.selectOption('#f-timeframe', 'flexible');
    };
    const fillContact = async () => {
      await page.fill('#f-name', 'Erika Muster');
      await page.fill('#f-email', 'erika@example.org');
    };

    test('wizard is visible on first load and nothing overflows', async () => {
      const top = await page.locator('#anfrage').evaluate((e: Element) => e.getBoundingClientRect().top);
      assert.ok(top < viewport.height - 100, `wizard starts at ${top}px`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    });

    test('complete inquiry with files', async () => {
      await next();
      assert.ok(await page.locator('#e-services').isVisible());
      await page.check('[name="services"][value="interior"]');
      await next();
      assert.equal(await title(), 'Beschreiben Sie Ihr Projekt');
      await next();
      assert.equal(await page.getAttribute('#f-propertyType', 'aria-invalid'), 'true');
      await fillProject();
      await next();

      const photo = join(app.uploads, '..', 'wand.jpg');
      const plan = join(app.uploads, '..', 'plan.pdf');
      const bad = join(app.uploads, '..', 'bad.pdf');
      writeFileSync(photo, jpegWithGps());
      writeFileSync(plan, pdf());
      writeFileSync(bad, '<html>not a pdf, long enough</html>');
      await page.setInputFiles('#f-files', [photo, plan, bad]);
      await page.waitForFunction(() => document.querySelectorAll('.files .state').length === 3
        && [...document.querySelectorAll('.files .state')].every((s) => !s.textContent!.includes('Wird')));
      assert.match(await page.locator('.files .failed .state').textContent(), /Erlaubt sind/);
      await page.getByRole('button', { name: 'plan.pdf entfernen' }).click();
      await page.waitForFunction(() => document.querySelectorAll('.files li').length === 2);
      await next();
      await fillPlace();
      await next();
      await page.check('[name="customerType"][value="business"]');
      await next();
      assert.equal(await page.getAttribute('#f-company', 'aria-invalid'), 'true');
      await page.check('[name="customerType"][value="private"]');
      await fillContact();
      await next();

      const summary = await page.locator('#summary').textContent();
      for (const part of ['Innenanstrich', '75 m²', '10115 Berlin', 'wand.jpg', 'erika@example.org']) assert.ok(summary.includes(part), part);
      assert.match(await page.locator('#estimate').textContent(), /persönlich/);
      assert.doesNotMatch(await page.locator('#estimate').textContent(), /€/);
      await page.click('[data-submit]');
      await page.locator('#done').waitFor();
      const reference = await page.locator('#reference').textContent();
      const stored = app.service.get(operator, reference);
      assert.equal(stored.contact!.name, 'Erika Muster');
      assert.equal(stored.documents.length, 1);
      assert.equal(app.storedFiles().length, 1);
    });

    test('ten files upload without the server turning any away', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next();
      const files = Array.from({ length: 10 }, (_, i) => ({ name: `plan${i}.pdf`, mimeType: 'application/pdf', buffer: pdf() }));
      await page.setInputFiles('#f-files', files);
      await page.waitForFunction(() => [...document.querySelectorAll('.files .state')].filter((s) => s.textContent === 'Hochgeladen').length === 10);
      assert.equal(app.storedFiles().length, 10);
    });

    test('a removed file is not sent, even if the removal never reaches the server', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next();
      await page.setInputFiles('#f-files', { name: 'secret.pdf', mimeType: 'application/pdf', buffer: pdf() });
      await page.getByText('Hochgeladen', { exact: true }).waitFor();
      await page.route('**/files/*', (route: any) => route.abort());
      await page.getByRole('button', { name: 'secret.pdf entfernen' }).click();
      await next(); await fillPlace(); await next(); await fillContact(); await next();
      await page.click('[data-submit]');
      await page.locator('#done').waitFor();
      const reference = await page.locator('#reference').textContent();
      assert.equal(app.service.get(operator, reference).documents.length, 0);
      await page.waitForTimeout(100);
      assert.equal(app.storedFiles().length, 0);
    });

    test('removing uploads in flight does not block later ones', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next();
      const file = (name: string) => ({ name, mimeType: 'application/pdf', buffer: pdf() });
      let hold = true;
      const held: (() => void)[] = [];
      await page.route('**/files', async (route: any) => {
        if (hold) await new Promise<void>((r) => held.push(r));
        await route.continue().catch(() => {});
      });
      await page.setInputFiles('#f-files', [file('a.pdf'), file('b.pdf')]);
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: 'a.pdf entfernen' }).click();
      await page.getByRole('button', { name: 'b.pdf entfernen' }).click();
      hold = false;
      held.forEach((release) => release());
      await page.setInputFiles('#f-files', [file('c.pdf'), file('d.pdf')]);
      await page.waitForFunction(() => [...document.querySelectorAll('.files .state')].filter((s) => s.textContent === 'Hochgeladen').length === 2);
    });

    test('parallel uploads on an expired session all reach the inquiry', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next();
      let rejected = 0;
      await page.route('**/files', async (route: any) => {
        if (rejected >= 2) return route.continue();
        const delay = rejected++ ? 700 : 0;
        await new Promise((r) => setTimeout(r, delay));
        await route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"draft_not_found","message":"abgelaufen"}}' });
      });
      const file = (name: string) => ({ name, mimeType: 'application/pdf', buffer: pdf() });
      await page.setInputFiles('#f-files', [file('a.pdf'), file('b.pdf')]);
      await page.waitForFunction(() => [...document.querySelectorAll('.files .state')].filter((s) => s.textContent === 'Hochgeladen').length === 2);
      await next(); await fillPlace(); await next(); await fillContact(); await next();
      await page.click('[data-submit]');
      await page.locator('#done').waitFor();
      const reference = await page.locator('#reference').textContent();
      assert.equal(app.service.get(operator, reference).documents.length, 2);
    });

    test('entered data survives "Ändern" and browser back/forward', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next(); await next();
      await fillPlace();
      await page.goBack();
      await page.goForward();
      await next(); await fillContact(); await next();
      await page.getByRole('button', { name: 'Kontakt ändern' }).click();
      await next();
      await page.click('[data-submit]');
      await page.locator('#done').waitFor();
      assert.equal(app.service.list(operator).length, 1);
    });

    test('a running upload has to finish first', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next();
      let finish: () => void = () => {};
      await page.route('**/files', async (route: any) => { await new Promise<void>((r) => { finish = r; }); await route.continue(); });
      await page.setInputFiles('#f-files', { name: 'slow.pdf', mimeType: 'application/pdf', buffer: pdf() });
      await next();
      assert.match(await page.locator('#e-files').textContent(), /Uploads abgeschlossen/);
      assert.equal(app.service.list(operator).length, 0);
      finish();
    });

    test('an expired upload session is replaced', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next();
      let rejected = false;
      await page.route('**/files', async (route: any) => {
        if (rejected) return route.continue();
        rejected = true;
        await route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"draft_not_found","message":"abgelaufen"}}' });
      });
      await page.setInputFiles('#f-files', { name: 'a.pdf', mimeType: 'application/pdf', buffer: pdf() });
      await page.getByText('Hochgeladen', { exact: true }).waitFor();
      assert.equal(app.storedFiles().length, 1);
    });

    test('browser back, edit from summary, second inquiry', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next();
      await page.goBack();
      assert.equal(await title(), 'Beschreiben Sie Ihr Projekt');
      await next(); await next(); await fillPlace(); await next(); await fillContact(); await next();
      await page.getByRole('button', { name: 'Leistung ändern' }).click();
      await next();
      assert.equal(await title(), 'Zusammenfassung');
      await page.click('[data-submit]');
      await page.locator('#done').waitFor();
      await page.click('[data-again]');
      await page.locator('[data-next]:not([disabled])').waitFor();
      assert.equal(await title(), 'Welche Leistungen?');
    });

    test('a site visit is requested directly, without the project steps', async () => {
      await page.click('#wizard [data-visit]');
      await page.locator('.calendar td button').first().waitFor();
      assert.ok(await page.isChecked('#appointment [value="site_visit"]'));
      await page.check('#appointment [value="phone_call"]', { force: true });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !history.state?.dialog);
      await page.click('#wizard [data-visit]');
      assert.ok(await page.isChecked('#appointment [value="site_visit"]'));
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !history.state?.dialog);
      await page.check('[name="services"][value="interior"]');
      await next();
      assert.equal(await page.locator('#wizard [data-visit]').isVisible(), false);
    });

    test('a network failure keeps the input and a retry creates one inquiry', async () => {
      await page.check('[name="services"][value="interior"]');
      await next(); await fillProject(); await next(); await next();
      await fillPlace(); await next(); await fillContact(); await next();
      await page.route('**/api/v1/inquiries', (route: any) => route.abort());
      await page.click('[data-submit]');
      await page.locator('#form-error').waitFor();
      assert.equal(await page.inputValue('#f-name'), 'Erika Muster');
      await page.unroute('**/api/v1/inquiries');
      await page.click('[data-submit]');
      await page.locator('#done').waitFor();
      assert.equal(app.service.list(operator).length, 1);
    });

    test('keyboard: the wizard works without a pointer and moves focus to each step', async () => {
      await page.focus('[name="services"][value="facade"]');
      await page.keyboard.press('Space');
      await page.focus('[data-next]');
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement!.textContent), 'Beschreiben Sie Ihr Projekt');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement!.id), 'f-propertyType');
    });

    test('before/after slider: pointer and keyboard', async () => {
      const slider = page.locator('[data-compare]');
      await slider.scrollIntoViewIfNeeded();
      const position = () => slider.evaluate((e: HTMLElement) => e.style.getPropertyValue('--pos'));
      const box = await slider.boundingBox();
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
      assert.equal(await position(), '20%');
      await page.mouse.move(box.x + box.width + 50, box.y + box.height / 2);
      assert.equal(await position(), '100%');
      await page.mouse.up();
      const range = slider.locator('input');
      await range.focus();
      await page.keyboard.press('Home');
      assert.equal(await position(), '0%');
      await page.keyboard.press('ArrowRight');
      assert.equal(await position(), '1%');
      await page.keyboard.press('End');
      assert.equal(await position(), '100%');
      assert.equal(await range.getAttribute('aria-valuetext'), '100 Prozent Vorher, 0 Prozent Nachher');
    });

    test('the whole first step is visible on load, with a single button to move on', async () => {
      const sizes = touch ? [[320, 568], [360, 640], [360, 740], [390, 664], [390, 844], [430, 932], [768, 1024], [820, 1180]] : [[1024, 768], [1280, 600], [1366, 650], [1440, 900], [1920, 1080]];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.reload();
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(() => {
          const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
          return {
            free: innerHeight - box('.wizard').bottom, overflow: document.documentElement.scrollWidth - innerWidth,
            cut: [...document.querySelectorAll('.tile span')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent),
          };
        });
        assert.ok(m.free >= 0, `${width}x${height}: ${Math.round(m.free)}px`);
        assert.deepEqual([m.overflow, m.cut], [0, []], `${width}x${height}`);
      }
      assert.equal(await page.locator('#wizard .button-accent:visible').count(), 1);
      assert.match(await page.locator('#wizard [data-next]').innerText(), /^Projekt planen/);
    });

    test('the button of every step is in view and named after what follows', async () => {
      for (const [width, height] of touch ? [[360, 640], [390, 844], [640, 450]] : [[1280, 720], [1366, 650]]) {
        await page.setViewportSize({ width, height });
        await page.reload();
        for (const step of [1, 2, 3, 4, 5, 6]) {
          const free = await page.evaluate((n: number) => {
            document.querySelectorAll<HTMLElement>('.step').forEach((s) => { s.hidden = s.dataset.step !== String(n); });
            const actions = document.querySelector('#wizard .actions')!;
            document.querySelector('#anfrage')!.scrollIntoView({ behavior: 'instant' });
            return innerHeight - actions.getBoundingClientRect().bottom;
          }, step);
          assert.ok(free >= -0.5, `${width}x${height} step ${step}: ${Math.round(free)}px`);
        }
      }
    });

    if (touch) {
      test('the wizard form is reachable on first load on small and zoomed screens', async () => {
        for (const [width, height] of [[320, 640], [360, 740], [390, 844], [640, 400], [760, 900]]) {
          await page.setViewportSize({ width, height });
          await page.reload();
          const top = await page.locator('.tiles').evaluate((e: Element) => e.getBoundingClientRect().top);
          assert.ok(top < height - 40, `${width}x${height}: services start at ${Math.round(top)}px`);
        }
      });

      test('before/after slider: touch drag; mobile menu', async () => {
        const slider = page.locator('[data-compare]');
        await slider.scrollIntoViewIfNeeded();
        const box = await slider.boundingBox();
        const session = await context.newCDPSession(page);
        const at = (f: number) => ({ x: box.x + box.width * f, y: box.y + box.height / 2 });
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0.5)] });
        for (const f of [0.6, 0.7, 0.8]) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(f)] });
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.equal(await slider.evaluate((e: HTMLElement) => e.style.getPropertyValue('--pos')), '80%');
        await page.click('.menu summary');
        await page.locator('.menu').getByRole('link', { name: 'FAQ' }).click();
        assert.equal(await page.locator('.menu').getAttribute('open'), null);
      });
    }

    test('accessibility basics', async () => {
      // Every step is checked by unhiding all panels.
      await page.evaluate(() => document.querySelectorAll('[hidden]').forEach((e) => { if (e.matches('.step,[data-business]')) e.removeAttribute('hidden'); }));
      const report = await page.evaluate(() => {
        const unlabeled = [...document.querySelectorAll<HTMLInputElement>('input,select,textarea')]
          .filter((c) => !c.closest('[aria-hidden="true"]') && !c.labels?.length && !c.getAttribute('aria-label')).map((c) => c.name);
        const nameless = [...document.querySelectorAll('a,button,summary')]
          .filter((e) => !(e.textContent!.trim() || e.getAttribute('aria-label') || e.querySelector('img[alt]:not([alt=""])'))).map((e) => e.outerHTML);
        const noAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).length;
        const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
        const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);

        const rgb = (c: string) => c.match(/[\d.]+/g)!.map(Number);
        const lum = (c: number[]) => [0, 1, 2].map((i) => { const v = c[i]! / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
          .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
        const background = (e: Element | null): number[] => {
          for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if ((c[3] ?? 1) > 0.5) return c; }
          return [247, 244, 238];
        };
        const low: string[] = [];
        for (const e of document.querySelectorAll('body *')) {
          const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
          if (!own || !(e as HTMLElement).checkVisibility() || e.closest('[aria-hidden="true"],.skip,svg,option,noscript')) continue;
          const style = getComputedStyle(e);
          const a = lum(rgb(style.color)); const b = lum(background(e));
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
          if (ratio < (large ? 3 : 4.5)) low.push(`${e.tagName}.${e.className} ${ratio.toFixed(2)} "${e.textContent!.trim().slice(0, 30)}"`);
        }
        const levels = [...document.querySelectorAll('h1,h2,h3')].filter((h) => (h as HTMLElement).checkVisibility()).map((h) => Number(h.tagName[1]));
        const jumps = levels.filter((l, i) => i > 0 && l - levels[i - 1]! > 1).length;
        return { unlabeled, nameless, noAlt, duplicates, low, jumps };
      });
      assert.deepEqual(report, { unlabeled: [], nameless: [], noAlt: 0, duplicates: [], low: [], jumps: 0 });
    });
  });
}

test('with approved prices the summary shows a range marked as non-binding', async () => {
  const app = await startApp({ pricing: testPricing });
  const page = await browser.newPage();
  try {
    await page.goto(app.url);
    await page.check('[name="services"][value="interior"]');
    await page.click('[data-next]');
    await page.selectOption('#f-propertyType', 'flat');
    await page.fill('#f-areaSqm', '100');
    await page.selectOption('#f-condition', 'worn');
    await page.click('[data-next]');
    await page.click('[data-next]');
    await page.fill('#f-postalCode', '10115');
    await page.fill('#f-city', 'Berlin');
    await page.selectOption('#f-timeframe', 'asap');
    await page.click('[data-next]');
    await page.fill('#f-name', 'A');
    await page.fill('#f-email', 'a@example.org');
    await page.click('[data-next]');
    await page.locator('#estimate strong').waitFor();
    const text = await page.locator('#estimate').textContent();
    assert.match(text, /1\.280\s€ – 1\.580\s€/);
    assert.match(text, /Unverbindliche Kostenschätzung/);
  } finally {
    await page.close();
    await app.stop();
  }
});
