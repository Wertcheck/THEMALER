// Appointment request: day → time window → contact. The server decides what may be chosen.
const dialog = document.getElementById('appointment');
if (dialog) {
  const form = dialog.querySelector('form');
  const $ = (selector) => dialog.querySelector(selector);
  const [when, who, done] = [$('[data-view="when"]'), $('[data-view="who"]'), $('[data-done]')];
  const [back, next, submit, retry, load] = [$('[data-return]'), $('[data-continue]'), $('[type="submit"]'), $('[data-retry]'), $('#t-load')];
  const windowsBox = $('#t-windows');
  const wizard = document.getElementById('wizard');

  let offer = null; // { days: Map(date → window ids), windows, loadedAt }
  let month = ''; // 'YYYY-MM'
  let picked = ''; // 'YYYY-MM-DD'
  let cursor = ''; // the day that takes keyboard focus
  let inquiryReference = null;
  let sending = false;
  let opener = null;
  let openedAt = 0;
  let unseen = false; // the answer arrived while the dialog was closed
  let shownAt = 0;
  let request = { body: '', key: '' };

  // Days are plain dates. Formatting them in UTC keeps the visitor's own time zone out of it.
  const at = (date) => new Date(`${date}T00:00:00Z`);
  const format = (options) => { const f = new Intl.DateTimeFormat('de-DE', { ...options, timeZone: 'UTC' }); return (date) => f.format(at(date)); };
  const longDay = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const monthName = format({ month: 'long', year: 'numeric' });
  const shift = (date, days) => new Date(at(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);
  const shiftMonth = (value, by) => { const d = at(`${value}-01`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };
  const windowLabel = (w) => `${w.label}, ${w.from}–${w.to} Uhr`;
  const checked = (name) => form.querySelector(`[name="${name}"]:checked`)?.value ?? '';
  const isVisit = () => checked('type') === 'site_visit';

  function setError(name, message) {
    const slot = document.getElementById(`te-${name}`);
    if (slot) { slot.textContent = message ?? ''; slot.hidden = !message; }
    const control = form.querySelector(`input[name="${name}"]:not([type="radio"])`);
    if (message) control?.setAttribute('aria-invalid', 'true');
    else control?.removeAttribute('aria-invalid');
  }
  function fail(message) { const box = $('#t-error'); box.textContent = message ?? ''; box.hidden = !message; }

  /* Calendar */
  const months = () => { const days = [...offer.days.keys()]; return [days[0].slice(0, 7), days.at(-1).slice(0, 7)]; };

  function render(focus = false) {
    const [first, last] = months();
    document.getElementById('t-month').textContent = monthName(`${month}-01`);
    $('[data-month="-1"]').disabled = month <= first;
    $('[data-month="1"]').disabled = month >= last;
    if (!cursor.startsWith(month)) {
      cursor = picked.startsWith(month) ? picked : [...offer.days.keys()].find((d) => d.startsWith(month)) ?? `${month}-01`;
    }
    const body = $('tbody');
    body.replaceChildren();
    let day = shift(`${month}-01`, -((at(`${month}-01`).getUTCDay() || 7) - 1));
    do {
      const row = document.createElement('tr');
      for (let i = 0; i < 7; i++, day = shift(day, 1)) {
        const cell = document.createElement('td');
        cell.setAttribute('role', 'gridcell');
        if (day.startsWith(month)) {
          const open = offer.days.has(day);
          const button = Object.assign(document.createElement('button'), { type: 'button', textContent: String(Number(day.slice(8))), tabIndex: day === cursor ? 0 : -1 });
          button.dataset.date = day;
          button.setAttribute('aria-label', longDay(day) + (open ? '' : ', nicht wählbar'));
          // Stays focusable so that arrow keys never get stuck.
          if (!open) button.setAttribute('aria-disabled', 'true');
          cell.setAttribute('aria-selected', String(day === picked));
          cell.append(button);
        }
        row.append(cell);
      }
      body.append(row);
    } while (day.startsWith(month));
    if (focus) body.querySelector(`[data-date="${cursor}"]`).focus();
  }

  /** The new month comes from the side it lies on. */
  function turn(to) {
    if (to !== month && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      $('tbody').animate({ opacity: [0, 1], translate: [`${to > month ? 14 : -14}px 0`, '0 0'] }, { duration: 220, easing: 'ease-out' });
    }
    month = to;
  }

  function renderWindows() {
    const earlier = checked('window');
    const ids = offer.days.get(picked) ?? [];
    windowsBox.hidden = ids.length === 0;
    $('#t-pick').hidden = ids.length > 0;
    if (!ids.length) return;
    windowsBox.querySelector('legend').textContent = `Zeitfenster am ${longDay(picked)}`;
    windowsBox.querySelectorAll('label').forEach((l) => l.remove());
    for (const w of offer.windows.filter((x) => ids.includes(x.id))) {
      const label = document.createElement('label');
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'window', value: w.id, checked: w.id === earlier });
      const text = document.createElement('span');
      text.append(w.label, Object.assign(document.createElement('small'), { textContent: `${w.from}–${w.to} Uhr` }));
      label.append(input, text);
      windowsBox.append(label);
    }
  }

  function pick(date) {
    if (!offer.days.has(date)) return;
    picked = cursor = date;
    setError('date', '');
    render(true);
    renderWindows();
    windowsBox.scrollIntoView({ block: 'nearest' });
  }

  class Refusal extends Error {} // its message comes from the server and may be shown

  async function refresh(force = false) {
    if (!force && offer && Date.now() - offer.loadedAt < 300_000) return;
    retry.hidden = true;
    if (!offer) { $('table').hidden = true; load.textContent = 'Kalender wird geladen …'; load.hidden = false; }
    try {
      const response = await fetch('/api/v1/appointments/availability', { signal: AbortSignal.timeout(10_000) });
      const data = await response.json();
      if (!response.ok) throw new Refusal(data?.error?.message);
      // "booking" may follow one day; an unknown mode must not be shown as a wish calendar.
      if (data.mode !== 'request' || !data.days.length) throw new Refusal('Derzeit sind keine Terminanfragen möglich.');
      offer = { days: new Map(data.days.map((d) => [d.date, d.windows])), windows: data.windows, loadedAt: Date.now() };
      const lost = picked && !offer.days.has(picked);
      if (lost) picked = '';
      const [first, last] = months();
      if (!month || month < first || month > last) {
        // At the end of a month the next one offers more than a handful of crossed-out days.
        month = first < last && [...offer.days.keys()].filter((d) => d.startsWith(first)).length < 5 ? shiftMonth(first, 1) : first;
      }
      load.hidden = true;
      $('table').hidden = false;
      render();
      renderWindows();
      if (lost && !who.hidden && !sending) {
        view('when');
        setError('date', 'Der gewählte Tag ist nicht mehr wählbar.');
      }
    } catch (error) {
      if (offer) return; // the days already shown stay usable; the server checks them again
      load.textContent = (error instanceof Refusal && error.message) || 'Der Kalender konnte nicht geladen werden.';
      load.hidden = false;
      retry.hidden = false;
    }
  }

  // A press must start and end on the backdrop; the padding and a text selection do not count.
  const outside = (e) => {
    const box = dialog.getBoundingClientRect();
    return e.target === dialog && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom);
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
  dialog.addEventListener('click', (e) => {
    const target = e.target.closest('button');
    // A double click on the opener must not close what the first click opened.
    if ((pressedOutside && outside(e) && Date.now() - openedAt > 400) || target?.hasAttribute('data-close')) return dialog.close();
    if (target?.dataset.date) return pick(target.dataset.date);
    if (target?.dataset.month) { turn(shiftMonth(month, Number(target.dataset.month))); render(); }
  });
  $('table').addEventListener('keydown', (e) => {
    const from = e.target.dataset?.date;
    if (!from) return;
    const weekday = at(from).getUTCDay() || 7;
    const sameDay = (by) => {
      const target = shiftMonth(from.slice(0, 7), by);
      const last = Number(shift(`${shiftMonth(target, 1)}-01`, -1).slice(8));
      return `${target}-${String(Math.min(Number(from.slice(8)), last)).padStart(2, '0')}`;
    };
    const to = {
      ArrowLeft: () => shift(from, -1), ArrowRight: () => shift(from, 1), ArrowUp: () => shift(from, -7), ArrowDown: () => shift(from, 7),
      Home: () => shift(from, 1 - weekday), End: () => shift(from, 7 - weekday), PageUp: () => sameDay(-1), PageDown: () => sameDay(1),
    }[e.key]?.();
    if (!to) return;
    e.preventDefault();
    const [first, last] = months();
    if (to.slice(0, 7) < first || to.slice(0, 7) > last) return;
    cursor = to;
    turn(to.slice(0, 7));
    render(true);
  });

  /* Steps */
  function view(name, focus = true) {
    dialog.classList.toggle('moved', focus);
    dialog.dataset.direction = name === 'when' ? 'back' : 'forward';
    when.hidden = name !== 'when';
    who.hidden = name !== 'who';
    form.hidden = name === 'done';
    done.hidden = name !== 'done';
    back.hidden = submit.hidden = name !== 'who';
    next.hidden = name !== 'when';
    fail('');
    shownAt = Date.now();
    dialog.scrollTop = 0;
    if (name === 'who') {
      $('#t-chosen').textContent = summary();
      $('[data-place]').hidden = !isVisit();
    }
    if (focus) ({ when: $('#t-title'), who: $('#t-name'), done: done.querySelector('h3') })[name].focus();
  }
  const summary = () => {
    const type = form.querySelector('[name="type"]:checked').nextElementSibling.textContent;
    return `${type} · ${longDay(picked)} · ${windowLabel(offer.windows.find((w) => w.id === checked('window')))}`;
  };

  next.addEventListener('click', () => {
    setError('date', picked ? '' : 'Bitte wählen Sie einen Tag.');
    setError('window', !picked || checked('window') ? '' : 'Bitte wählen Sie ein Zeitfenster.');
    if (!picked) return void $('td [tabindex="0"]')?.focus();
    if (!checked('window')) return void windowsBox.querySelector('input').focus();
    view('who');
  });
  back.addEventListener('click', () => view('when'));
  $('[data-change]').addEventListener('click', () => view('when'));
  retry.addEventListener('click', () => refresh(true));
  form.addEventListener('input', (e) => setError(e.target.name, ''));

  const field = (name) => form.elements.namedItem(name).value.trim();
  const checks = {
    name: () => (field('name') ? '' : 'Bitte geben Sie Ihren Namen an.'),
    email: () => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(field('email')) ? '' : 'Bitte prüfen Sie die E-Mail-Adresse.'),
    phone: () => (/^\+?[0-9 ()/.-]{6,30}$/.test(field('phone')) ? '' : 'Bitte prüfen Sie die Telefonnummer.'),
    postalCode: () => (!isVisit() || /^\d{5}$/.test(field('postalCode')) ? '' : 'Die Postleitzahl hat fünf Ziffern.'),
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (when.hidden === false) return next.click(); // Enter in the first step
    // The second half of a double click on "Weiter" lands on this button.
    if (sending || Date.now() - shownAt < 400) return;
    let first = null;
    for (const [name, check] of Object.entries(checks)) {
      const message = check();
      setError(name, message);
      if (message) first ??= name;
    }
    if (first) return form.elements.namedItem(first).focus();

    const data = {
      type: checked('type'), date: picked, window: checked('window'), name: field('name'), email: field('email'), phone: field('phone'),
      ...(isVisit() ? { postalCode: field('postalCode') } : {}), ...(inquiryReference ? { inquiryReference } : {}), hp_field: field('hp_field'),
    };
    // Unchanged data keeps its key: sending again after a lost connection cannot create a second request.
    const body = JSON.stringify(data);
    if (body !== request.body) {
      request = { body, key: [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('') };
    }
    const sent = summary(); // what is sent is what gets confirmed
    sending = submit.disabled = back.disabled = who.inert = true;
    submit.setAttribute('aria-busy', 'true');
    submit.textContent = 'Wird gesendet …';
    fail('');
    try {
      const response = await fetch('/api/v1/appointments', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, requestKey: request.key }), signal: AbortSignal.timeout(30_000),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.reference) {
        $('#t-result').textContent = sent;
        $('#t-reference').textContent = result.reference;
        unseen = !dialog.open;
        view('done');
        form.reset();
        picked = '';
        request = { body: '', key: '' };
        render();
        renderWindows();
        return;
      }
      const fields = result?.error?.fields ?? {};
      if (fields.date || fields.window || fields.type) {
        await refresh(true);
        view('when');
      }
      for (const [name, message] of Object.entries(fields)) setError(name, message);
      if (Object.keys(fields).length) form.querySelector('[aria-invalid="true"]')?.focus();
      else fail(result?.error?.message ?? 'Das Senden hat nicht geklappt. Bitte versuchen Sie es erneut.');
    } catch {
      fail('Keine Verbindung zum Server. Es wurde nichts bestätigt; Ihre Eingaben bleiben erhalten – bitte erneut senden.');
      submit.disabled = false;
      submit.focus();
    } finally {
      sending = submit.disabled = back.disabled = who.inert = false;
      submit.removeAttribute('aria-busy');
      submit.textContent = 'Terminanfrage senden';
    }
  });

  /* Opening: from any link, or from another page via /#termin */
  function open(record = true, type = '') {
    if (dialog.open) return;
    if (form.hidden && !unseen) view('when', false);
    const wanted = type && form.querySelector(`[name="type"][value="${type}"]`);
    if (wanted && !wanted.checked && !sending) {
      wanted.checked = true;
      if (!who.hidden) view('when', false);
    }
    // "Back" closes the dialog instead of leaving the page.
    if (record) history.pushState({ ...history.state, dialog: true }, '');
    // Do not ask twice for what was already typed into the wizard.
    for (const name of ['name', 'email', 'phone', 'postalCode']) {
      const own = form.elements.namedItem(name);
      if (!own.value) own.value = wizard?.elements.namedItem(name)?.value ?? '';
    }
    openedAt = Date.now();
    dialog.showModal();
    (unseen ? done.querySelector('h3') : $('#t-title')).focus();
    unseen = false;
    refresh();
  }
  dialog.addEventListener('close', () => {
    if (history.state?.dialog) history.back();
    // The link that opened it may sit in a menu or note that has closed since.
    if (opener && !opener.checkVisibility()) {
      (opener.closest('.menu')?.querySelector('summary') ?? document.querySelector(`[popovertarget="${opener.closest('[popover]')?.id}"]`))?.focus();
    }
  });
  window.addEventListener('popstate', (e) => {
    if (e.state?.dialog) open(false);
    else if (dialog.open) dialog.close();
  });
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-appointment]');
    if (link) { e.preventDefault(); opener = link; open(true, link.dataset.appointment); }
  });
  document.addEventListener('inquiry-sent', (e) => {
    inquiryReference = e.detail.reference;
    for (const name of ['name', 'email', 'phone', 'postalCode']) form.elements.namedItem(name).value = e.detail[name];
  });
  const fromHash = () => {
    if (location.hash !== '#termin') return;
    history.replaceState(history.state, '', location.pathname + location.search);
    open();
  };
  window.addEventListener('hashchange', fromHash);
  fromHash();
}
