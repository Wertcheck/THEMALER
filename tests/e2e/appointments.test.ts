/** Direct contact ways: call button and appointment request (Chromium). */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { berlinDate, addDays } from '../../src/core/time.ts';
import { operator, startApp } from '../helpers.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
let browser: any;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

const devices = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
} as const;
const number = '+49 (0)30 000000'; // test value only

async function open(t: any, device: keyof typeof devices, options: Parameters<typeof startApp>[0] = {}, context: object = {}) {
  const app = await startApp(options);
  const ctx = await browser.newContext({ ...devices[device], ...context });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const problems: string[] = [];
  page.on('pageerror', (e: Error) => problems.push(e.message));
  page.on('console', (m: any) => { if (m.type() === 'error' && !/status of [45]\d\d|ERR_/.test(m.text())) problems.push(m.text()); });
  t.after(async () => { await ctx.close(); await app.stop(); assert.deepEqual(problems, []); });
  await page.goto(app.url);
  const start = async () => {
    await page.click('.header-icons > [data-appointment]');
    await page.locator('.calendar td button').first().waitFor();
  };
  const choose = async (window = 'morning') => {
    await page.click('.calendar td button:not([aria-disabled])');
    await page.check(`#t-windows [value="${window}"]`, { force: true });
    await page.click('#appointment [data-continue]');
  };
  const contact = async () => {
    await page.fill('#t-name', 'Erika Muster');
    await page.fill('#t-email', 'erika@example.org');
    await page.fill('#t-phone', '030 1234567');
    await page.fill('#t-postalCode', '10115');
  };
  return { app, page, start, choose, contact, send: async () => { await page.waitForTimeout(420); await page.click('#appointment [type="submit"]'); } };
}

for (const device of ['desktop', 'phone'] as const) {
  test(`${device}: without a number nothing pretends that calling works`, async (t) => {
    const { page } = await open(t, device);
    assert.equal(await page.locator('a[href^="tel:"]').count(), 0);
    assert.equal(await page.getByText('Jetzt anrufen').count(), 0);
    assert.equal(await page.locator('.header-icons > a').count(), 1);
    await page.click('.header-icons [popovertarget]');
    assert.match(await page.locator('#no-phone').innerText(), /noch nicht erreichbar/);
    await page.click('#no-phone [data-appointment]');
    assert.ok(await page.locator('#appointment').isVisible());
    await page.locator('#no-phone').waitFor({ state: 'hidden' });
  });

  test(`${device}: call buttons use the configured number`, async (t) => {
    const { page } = await open(t, device, { settings: (s) => { s.company.phone = number; } });
    const button = page.locator('.header-icons a[href^="tel:"]');
    assert.equal((await page.locator('.header-icons').innerText()).trim(), '', 'icons only');
    assert.match(await button.getAttribute('aria-label'), /Jetzt anrufen: \+49/);
    assert.equal(await page.locator('.button[href^="tel:"], .header .button[data-appointment]').count(), 0, 'no buttons');
    assert.equal(await button.getAttribute('href'), 'tel:+4930000000');
    const hrefs = await page.locator('a[href^="tel:"]').evaluateAll((all: any[]) => all.map((a) => a.getAttribute('href')));
    assert.ok(hrefs.length >= 5);
    assert.deepEqual([...new Set(hrefs)], ['tel:+4930000000']);
    const box = await button.boundingBox();
    assert.ok(box.height >= 44 && box.width >= 44);
    await page.setViewportSize({ width: 320, height: 700 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  });

  test(`${device}: complete appointment request`, async (t) => {
    const { app, page, start, choose, contact, send } = await open(t, device);
    await start();
    assert.equal(await page.locator('.calendar td [aria-disabled]').evaluateAll((all: any[]) => all.some((b) => b.tabIndex === 0)), false);
    await page.click('#appointment [data-continue]');
    assert.match(await page.locator('#te-date').textContent(), /Tag/);
    const today = page.locator(`.calendar [data-date="${berlinDate(new Date())}"]`);
    if (await today.count()) {
      assert.equal(await today.getAttribute('aria-disabled'), 'true');
      await today.click({ force: true });
      assert.equal(await page.locator('#t-windows').isVisible(), false, 'today cannot be chosen');
    }
    await page.click('.calendar td button:not([aria-disabled])');
    await page.click('#appointment [data-continue]');
    assert.match(await page.locator('#te-window').textContent(), /Zeitfenster/);
    await choose('afternoon');
    await send();
    for (const id of ['name', 'email', 'phone', 'postalCode']) assert.ok(await page.locator(`#te-${id}`).isVisible(), id);
    assert.equal(await page.evaluate(() => document.activeElement!.id), 't-name');
    await contact();
    await page.click('#appointment [data-change]');
    await page.click('#appointment [data-continue]');
    assert.equal(await page.inputValue('#t-name'), 'Erika Muster');
    await send();
    await page.locator('#appointment [data-done]').waitFor();
    assert.match(await page.locator('#appointment [data-done]').textContent(), /noch nicht bestätigt/);
    const reference = await page.locator('#t-reference').textContent();
    const { appointment } = app.appointments.get(operator, reference);
    assert.deepEqual([appointment.status, appointment.requestedWindow, appointment.startsAt], ['requested', 'afternoon', null]);
    assert.equal(await page.evaluate(() => document.querySelector('#appointment')!.scrollWidth - document.querySelector('#appointment')!.clientWidth), 0);
  });
}

test('keyboard only: grid navigation, month change, focus returns after closing', async (t) => {
  const { app, page, contact } = await open(t, 'desktop', { rules: { approved: false, enabledTypes: ['site_visit', 'phone_call'], weekdays: [1, 2, 3, 4, 5, 6, 7], windows: [{ id: 'morning', label: 'Vormittag', from: '08:00', to: '12:00' }], leadDays: 1, horizonDays: 60, closedDates: [], retentionDays: 90 } });
  await page.focus('.header-icons > [data-appointment]');
  await page.keyboard.press('Enter');
  await page.locator('.calendar td button').first().waitFor();
  assert.equal(await page.evaluate(() => document.activeElement!.id), 't-title');
  const focused = () => page.evaluate(() => (document.activeElement as HTMLElement).dataset.date);
  for (let i = 0; i < 8 && !await focused(); i++) await page.keyboard.press('Tab');
  const start = await focused();
  assert.ok(start);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(), addDays(start, 7));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('PageDown');
  assert.notEqual((await focused())!.slice(0, 7), addDays(start, 7).slice(0, 7));
  await page.keyboard.press('PageUp');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.calendar [aria-selected="true"]').count(), 1);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter'); // like "Weiter"
  await contact();
  await page.waitForTimeout(420);
  await page.keyboard.press('Enter');
  await page.locator('#appointment [data-done]').waitFor();
  assert.equal(app.appointments.list(operator).length, 1);
  await page.keyboard.press('Escape');
  await page.locator('#appointment').waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate(() => document.activeElement!.hasAttribute('data-appointment')));
});

for (const timezoneId of ['Pacific/Auckland', 'America/Los_Angeles']) {
  test(`a visitor in ${timezoneId} asks for exactly the day that was clicked`, async (t) => {
    const { app, page, start, choose, contact, send } = await open(t, 'desktop', {}, { timezoneId });
    await start();
    const date = await page.locator('.calendar td button:not([aria-disabled])').first().getAttribute('data-date');
    await choose();
    assert.match(await page.locator('#t-chosen').textContent(), new RegExp(` ${Number(date.slice(8))}\\. `));
    await contact();
    await send();
    await page.locator('#appointment [data-done]').waitFor();
    assert.equal(app.appointments.list(operator)[0]!.requestedDate, date);
  });
}

test('failures never look like success; a retry does not duplicate', async (t) => {
  const { app, page, start, choose, contact, send } = await open(t, 'desktop');
  await start();
  await choose();
  await contact();
  // The server stores the request, but the answer is lost on the way back.
  await page.route('**/api/v1/appointments', async (route: any) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await send();
  await page.locator('#t-error:visible').waitFor();
  assert.equal(await page.locator('#appointment [data-done]').isVisible(), false);
  await send();
  await page.locator('#appointment [data-done]').waitFor();
  assert.equal(app.appointments.list(operator).length, 1);
});

test('a day that is no longer available leads back to the calendar', async (t) => {
  const { app, page, start, choose, contact, send } = await open(t, 'desktop');
  await start();
  await choose();
  await contact();
  await page.route('**/api/v1/appointments', (route: any) => route.fulfill({ status: 422, contentType: 'application/json', body: '{"error":{"code":"validation","message":"x","fields":{"date":"Dieser Tag ist nicht wählbar."}}}' }), { times: 1 });
  await send();
  await page.locator('#te-date:visible').waitFor();
  assert.equal(app.appointments.list(operator).length, 0);
  assert.ok(await page.locator('.calendar').isVisible());
});

test('calendar cannot be loaded: message and retry', async (t) => {
  const { page } = await open(t, 'phone');
  await page.route('**/availability', (route: any) => route.abort(), { times: 1 });
  await page.click('.header-icons > [data-appointment]');
  await page.locator('#appointment [data-retry]:visible').waitFor();
  assert.match(await page.locator('#t-load').textContent(), /nicht geladen/);
  await page.click('#appointment [data-retry]');
  await page.locator('.calendar td button').first().waitFor();
});

test('from the finished wizard: contact data is kept and the appointment belongs to the inquiry', async (t) => {
  const { app, page, choose, send } = await open(t, 'desktop');
  const next = () => page.click('#wizard [data-next]');
  await page.check('[name="services"][value="interior"]');
  await next();
  await page.selectOption('#f-propertyType', 'flat');
  await page.selectOption('#f-condition', 'worn');
  await next(); await next();
  await page.fill('#f-postalCode', '10115'); await page.fill('#f-city', 'Berlin'); await page.selectOption('#f-timeframe', 'flexible');
  await next();
  await page.fill('#f-name', 'Erika Muster'); await page.fill('#f-email', 'erika@example.org');
  assert.ok(await page.locator('[data-direct] [data-appointment]').isVisible());
  await next();
  await page.click('#wizard [data-submit]');
  await page.click('#done [data-appointment]');
  await page.locator('.calendar td button').first().waitFor();
  await choose();
  assert.equal(await page.inputValue('#t-email'), 'erika@example.org');
  assert.equal(await page.inputValue('#t-postalCode'), '10115');
  await page.fill('#t-phone', '030 1234567');
  await send();
  await page.locator('#appointment [data-done]').waitFor();
  assert.ok(app.appointments.list(operator)[0]!.inquiryId);
});

test('phone consultation asks for no place; other pages lead into the dialog', async (t) => {
  const { app, page, choose } = await open(t, 'desktop');
  await page.goto(`${app.url}/impressum`);
  await page.click('.footer [data-appointment]');
  await page.locator('.calendar td button').first().waitFor();
  assert.ok(!page.url().includes('#termin'));
  await page.check('#appointment [value="phone_call"]', { force: true });
  await choose();
  assert.equal(await page.locator('#t-postalCode').isVisible(), false);
});

test('"Projekt anfragen" moves focus into the wizard', async (t) => {
  const { page } = await open(t, 'desktop');
  // Beside the open wizard the header needs no second call to action.
  assert.equal(await page.locator('.header-cta').isVisible(), false);
  await page.locator('#faq').scrollIntoViewIfNeeded();
  await page.click('.header-cta');
  await page.waitForFunction(() => document.activeElement!.id === 's-1');
});

test('switched off in the configuration, no appointment control remains', async (t) => {
  const { app, page } = await open(t, 'desktop', { settings: (s) => { s.appointments.enabledTypes = []; } });
  assert.equal(await page.locator('[data-appointment], #appointment').count(), 0);
  assert.equal((await fetch(`${app.url}/api/v1/appointments/availability`)).status, 503);
});

test('buttons: one height, radius and font; disabled state is readable; touch targets', async (t) => {
  const { page } = await open(t, 'phone', { settings: (s) => { s.company.phone = number; } });
  await page.click('.header-icons > [data-appointment]');
  await page.locator('.calendar td button').first().waitFor();
  // Sizes count at rest, not while a pressed button springs back.
  await page.waitForFunction(() => document.getAnimations().every((x) => x.timeline !== document.timeline || x.playState !== 'running'));
  const small = await page.locator('#appointment button:visible, #appointment .segmented label:visible').evaluateAll((all: any[]) => all.map((e) => [e.textContent.trim(), e.getBoundingClientRect()]).filter(([, r]) => r.height < 44 || r.width < 40).map(([n]) => n));
  assert.deepEqual(small, []);
  await page.keyboard.press('Escape');
  const styles = await page.locator('.button:visible').evaluateAll((all: any[]) => [...new Set(all.map((e) => { const s = getComputedStyle(e); return [s.fontFamily, s.fontWeight, s.borderRadius, Math.round(e.getBoundingClientRect().height)].join('|'); }))]);
  assert.equal(styles.length, 1, styles.join('\n'));
});

test('clicks inside and text selections keep the dialog open; the backdrop closes it', async (t) => {
  const { app, page, start, choose, contact } = await open(t, 'desktop');
  await start();
  const box = await page.locator('#appointment').boundingBox();
  await page.mouse.click(box.x + 6, box.y + 60);
  await page.click('.calendar td button:not([aria-disabled])');
  await page.click('#t-windows label');
  await page.dblclick('#appointment [data-continue]');
  assert.ok(await page.locator('#t-name').isVisible());
  assert.equal(await page.locator('#te-name').isVisible(), false, 'the second click must not submit');
  await contact();
  const name = await page.locator('#t-name').boundingBox();
  await page.mouse.move(name.x + 20, name.y + 10);
  await page.mouse.down();
  await page.mouse.move(10, 10);
  await page.mouse.up();
  assert.ok(await page.locator('#appointment').isVisible());
  await page.mouse.click(10, 10);
  await page.locator('#appointment').waitFor({ state: 'hidden' });
  assert.equal(app.appointments.list(operator).length, 0);
});

test('a failed refresh keeps the chosen day; sending still confirms', async (t) => {
  const { app, page, start, choose, contact, send } = await open(t, 'desktop');
  await page.clock.install();
  await start();
  await choose();
  await contact();
  await page.keyboard.press('Escape');
  await page.clock.fastForward(400_000);
  await page.route('**/availability', (route: any) => route.abort());
  await page.click('.header-icons > [data-appointment]');
  await page.waitForTimeout(100);
  await page.clock.fastForward(1000);
  await send();
  await page.locator('#appointment [data-done]').waitFor();
  assert.equal(app.appointments.list(operator).length, 1);
});

test('slow server: nothing can be changed meanwhile, and the confirmation survives closing', async (t) => {
  const { page, start, choose, contact, send } = await open(t, 'desktop');
  await start();
  await choose();
  const chosen = await page.locator('#t-chosen').textContent();
  await contact();
  let answer = () => {};
  const wait = new Promise<void>((r) => { answer = r; });
  await page.route('**/api/v1/appointments', async (route: any) => { await wait; await route.continue(); });
  await page.waitForTimeout(450);
  await send();
  assert.ok(await page.evaluate(() => (document.querySelector('[data-view="who"]') as HTMLElement).inert && (document.querySelector('[data-return]') as HTMLButtonElement).disabled));
  await page.keyboard.press('Escape');
  const answered = page.waitForResponse('**/api/v1/appointments');
  answer();
  await answered;
  await page.waitForFunction(() => document.querySelector('#t-reference')!.textContent);
  await page.click('.header-icons > [data-appointment]');
  assert.equal(await page.locator('#t-result').textContent(), chosen);
  await page.locator('[data-done] [data-close]').click();
  await page.click('.header-icons > [data-appointment]');
  assert.equal(await page.locator('.calendar [aria-selected="true"]').count(), 0);
});

test('browser back closes the dialog and leaves the wizard where it was', async (t) => {
  const { app, page, start } = await open(t, 'phone');
  await page.check('[name="services"][value="interior"]');
  await page.click('#wizard [data-next]');
  assert.match(await page.locator('#wizard [data-next]').innerText(), /^Weiter zu Fotos/);
  await page.fill('#f-rooms', 'Flur');
  await start();
  await page.goBack();
  await page.locator('#appointment').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('[data-step="2"]').isVisible());
  await start();
  await page.click('#appointment [data-close]');
  await page.waitForFunction(() => !history.state?.dialog);
  assert.ok(await page.locator('[data-step="2"]').isVisible());
  assert.equal(await page.inputValue('#f-rooms'), 'Flur');
  await page.goBack();
  assert.ok(await page.locator('[data-step="1"]').isVisible());
  assert.equal(page.url(), `${app.url}/`);
});

test('the chosen day stays readable under the pointer', async (t) => {
  const { page, start } = await open(t, 'desktop');
  await start();
  await page.click('.calendar td button:not([aria-disabled])');
  const style = await page.locator('.calendar [aria-selected="true"] button').evaluate((e: Element) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
  assert.deepEqual(style, ['rgb(255, 185, 0)', 'rgb(14, 13, 12)']);
});

test('without JavaScript no appointment control leads nowhere', async (t) => {
  const { page } = await open(t, 'desktop', {}, { javaScriptEnabled: false });
  assert.equal(await page.locator('[data-appointment]:visible').count(), 0);
});
