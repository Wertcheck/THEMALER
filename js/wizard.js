// Multi-step inquiry wizard. The server validates everything again; this only guides.
const form = document.getElementById('wizard');
const panels = [...form.querySelectorAll('.step')];
const progress = [...document.querySelectorAll('.progress li')];
const back = form.querySelector('[data-back]');
const next = form.querySelector('[data-next]');
const submit = form.querySelector('[data-submit]');
const visit = form.querySelector('[data-visit]');
const formError = document.getElementById('form-error');
const fileInput = document.getElementById('f-files');
const fileList = document.getElementById('files');
const limits = {
  files: Number(form.dataset.maxFiles),
  file: Number(form.dataset.maxFile),
  total: Number(form.dataset.maxTotal),
};
const stepOf = (name) => {
  const el = form.querySelector(`[name="${name}"], #e-${name}`);
  return Number(el?.closest('.step')?.dataset.step ?? 0);
};

let current = 1;
let draft = null; // { draftId, token }
let draftPromise = null;
let uploads = []; // { id, name, bytes, state: 'uploading' | 'done' }
let sending = false;
// The one button that moves the wizard on; it names where it leads.
const nextLabels = ['Projekt planen', 'Weiter zu Fotos', 'Weiter zum Ort', 'Weiter zum Kontakt', 'Angaben prüfen', ''];
let editing = false; // true after "Ändern" in the summary
// The server accepts few parallel uploads per visitor, so the rest waits its turn.
const MAX_ACTIVE = 2;
let active = 0;
const waiting = [];
const slot = () => (active < MAX_ACTIVE ? (active++, Promise.resolve()) : new Promise((resolve) => waiting.push(resolve)));
const release = () => { if (waiting.length) waiting.shift()(); else active--; };

const value = (name) => {
  const field = form.elements.namedItem(name);
  return field instanceof RadioNodeList ? field.value : (field?.value ?? '').trim();
};
// Same rule as parseDecimal on the server: "1.250" is above a thousand, "84.5" is not.
function decimal(text) {
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(text)) return Number(text.replaceAll('.', '').replace(',', '.'));
  return /^\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}
const chosenServices = () => [...form.querySelectorAll('[name="services"]:checked')].map((i) => i.value);

function setError(name, message) {
  const slot = document.getElementById(`e-${name}`);
  if (slot) {
    slot.textContent = message ?? '';
    slot.hidden = !message;
  }
  for (const control of name === 'files' ? [fileInput] : form.querySelectorAll(`[name="${name}"]`)) {
    if (message) control.setAttribute('aria-invalid', 'true');
    else control.removeAttribute('aria-invalid');
  }
}

const WAIT = 'Bitte warten Sie, bis die Uploads abgeschlossen sind.';
const rules = {
  1: { services: () => (chosenServices().length ? '' : 'Bitte wählen Sie mindestens eine Leistung.') },
  2: {
    propertyType: () => (value('propertyType') ? '' : 'Bitte wählen Sie die Art des Objekts.'),
    areaSqm: () => {
      const area = decimal(value('areaSqm'));
      return !value('areaSqm') || (area >= 1 && area <= 100000) ? '' : 'Bitte eine Fläche zwischen 1 und 100.000 m² angeben.';
    },
    condition: () => (value('condition') ? '' : 'Bitte wählen Sie den Zustand.'),
  },
  3: { files: () => (uploads.some((u) => u.state === 'uploading') ? WAIT : '') },
  4: {
    postalCode: () => (/^\d{5}$/.test(value('postalCode')) ? '' : 'Die Postleitzahl hat fünf Ziffern.'),
    city: () => (value('city') ? '' : 'Bitte geben Sie den Ort an.'),
    timeframe: () => (value('timeframe') ? '' : 'Bitte wählen Sie einen Zeitraum.'),
  },
  5: {
    company: () => (value('customerType') !== 'business' || value('company') ? '' : 'Bitte geben Sie die Firma an.'),
    name: () => (value('name') ? '' : 'Bitte geben Sie Ihren Namen an.'),
    email: () => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value('email')) ? '' : 'Bitte prüfen Sie die E-Mail-Adresse.'),
    phone: () => {
      if (!value('phone')) return value('preferredChannel') === 'phone' ? 'Für einen Rückruf brauchen wir Ihre Telefonnummer.' : '';
      return /^\+?[0-9 ()/.-]{6,30}$/.test(value('phone')) && value('phone').replace(/\D/g, '').length >= 5 ? '' : 'Bitte prüfen Sie die Telefonnummer.';
    },
  },
};

function validate(step) {
  let first = null;
  for (const [name, check] of Object.entries(rules[step] ?? {})) {
    const message = check();
    setError(name, message);
    if (message && !first) first = name;
  }
  if (first) {
    const control = form.querySelector(`[name="${first}"]`) ?? (first === 'files' ? fileInput : null);
    control?.focus();
  }
  return !first;
}

function show(step, focus = true, record = focus) {
  if (step === panels.length) editing = false;
  if (record && step !== current) history.pushState({ step, editing }, '');
  form.dataset.direction = step < current ? 'back' : 'forward';
  current = step;
  form.classList.toggle('moved', focus);
  panels.forEach((p) => { p.hidden = Number(p.dataset.step) !== step; });
  progress.forEach((li, i) => {
    if (i + 1 === step) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
    li.classList.toggle('complete', i + 1 < step);
  });
  back.hidden = step === 1;
  next.hidden = step === panels.length;
  next.firstChild.textContent = `${editing ? 'Zur Zusammenfassung' : nextLabels[step - 1]} `;
  submit.hidden = step !== panels.length;
  if (visit) visit.hidden = step > 1;
  form.querySelector('[data-direct]').hidden = step < 5;
  formError.hidden = true;
  if (step === panels.length) renderSummary();
  form.querySelector('.fresh')?.classList.remove('fresh');
  if (focus) {
    panels[step - 1].querySelector('h3').focus({ preventScroll: true });
    const card = document.getElementById('anfrage');
    const { top } = card.getBoundingClientRect();
    // Phone and tablet: the card starts below the photo, so the new step moves up to where it can be read.
    if (top < 0 || (matchMedia('(max-width: 1020px)').matches && top > 100)) card.scrollIntoView();
  }
}

function labelOf(name) {
  const select = form.elements.namedItem(name);
  return select.value ? select.options[select.selectedIndex].text : '';
}

function renderSummary() {
  const list = document.getElementById('summary');
  list.replaceChildren();
  const serviceLabels = chosenServices().map((id) => form.querySelector(`[name="services"][value="${id}"]`).closest('label').textContent.trim());
  const rows = [
    ['Leistung', serviceLabels.join(', ') || 'noch offen', 1],
    ['Objekt', [labelOf('propertyType'), value('rooms'), value('areaSqm') && `${value('areaSqm')} m²`, value('dimensions')].filter(Boolean).join(' · ') || 'noch offen', 2],
    ['Zustand', labelOf('condition') || 'noch offen', 2],
    ['Ausführung', [value('finish'), value('requirements')].filter(Boolean).join('\n'), 2],
    ['Dateien', uploads.filter((u) => u.state === 'done').map((u) => u.name).join('\n'), 3],
    ['Ort', [value('street'), `${value('postalCode')} ${value('city')}`].filter(Boolean).join(', '), 4],
    ['Zeitraum', labelOf('timeframe'), 4],
    ['Kontakt', [value('name'), value('customerType') === 'business' ? value('company') : '', value('email'), value('phone')].filter(Boolean).join('\n'), 5],
  ];
  for (const [term, text, step] of rows) {
    if (!text) continue;
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = term;
    dd.textContent = text;
    row.append(dt, dd);
    if (step) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'link';
      edit.textContent = 'Ändern';
      edit.setAttribute('aria-label', `${term} ändern`);
      edit.addEventListener('click', () => {
        editing = true;
        show(step);
      });
      const cell = document.createElement('dd');
      cell.append(edit);
      row.append(cell);
    }
    list.append(row);
  }
  renderEstimate();
}

async function renderEstimate() {
  const box = document.getElementById('estimate');
  const fallback = 'Wir kalkulieren Ihr Projekt persönlich. Eine Preisangabe erhalten Sie, nachdem wir Ihre Angaben geprüft haben.';
  box.textContent = fallback;
  try {
    const { data } = await api('POST', '/api/v1/estimates', {
      services: chosenServices(), areaSqm: value('areaSqm'), condition: value('condition'),
    });
    if (!data?.available) return;
    const money = new Intl.NumberFormat('de-DE', { style: 'currency', currency: data.estimate.currency, maximumFractionDigits: 0 });
    const figure = document.createElement('strong');
    figure.textContent = `${money.format(data.estimate.grossMin)} – ${money.format(data.estimate.grossMax)}`;
    box.replaceChildren('Unverbindliche Kostenschätzung inkl. MwSt.', figure, 'Kein Angebot. Der tatsächliche Preis kann nach Prüfung abweichen.');
  } catch { /* the fallback text stays */ }
}

async function api(method, url, body, token) {
  const response = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

function ensureDraft() {
  if (draft) return Promise.resolve(draft);
  draftPromise ??= api('POST', '/api/v1/drafts', {})
    .then(({ ok, data }) => {
      if (!ok) throw new Error(data?.error?.message ?? 'Keine Verbindung.');
      draft = data;
      return draft;
    })
    .finally(() => { draftPromise = null; });
  return draftPromise;
}

const allowedName = /\.(jpe?g|png|webp|heic|pdf)$/i;
const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`);

function addFiles(files) {
  const problems = [];
  for (const file of files) {
    const total = uploads.reduce((sum, u) => sum + u.bytes, 0);
    if (!allowedName.test(file.name)) problems.push(`${file.name}: Format nicht unterstützt.`);
    else if (file.size > limits.file) problems.push(`${file.name}: größer als ${size(limits.file)}.`);
    else if (uploads.length >= limits.files) problems.push(`Höchstens ${limits.files} Dateien.`);
    else if (total + file.size > limits.total) problems.push(`${file.name}: zusammen mehr als ${size(limits.total)}.`);
    else upload(file);
  }
  setError('files', [...new Set(problems)].join(' '));
}

/** The server forgot the session: earlier files are gone, so say so instead of failing forever. */
function forgetDraft(expiredId) {
  // Parallel uploads report the same expiry; a newer session must survive the late ones.
  if (draft?.draftId === expiredId) draft = null;
  const lost = uploads.filter((u) => u.state === 'done' && u.draftId === expiredId);
  for (const u of lost) u.item.remove();
  uploads = uploads.filter((u) => !lost.includes(u));
  return lost.length > 0;
}

async function upload(file) {
  const entry = { id: null, name: file.name, bytes: file.size, state: 'uploading', xhr: null, gone: false };
  uploads.push(entry);
  const item = document.createElement('li');
  const name = Object.assign(document.createElement('span'), { className: 'name', textContent: `${file.name} (${size(file.size)})` });
  const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'link', textContent: 'Entfernen' });
  remove.setAttribute('aria-label', `${file.name} entfernen`);
  const bar = Object.assign(document.createElement('progress'), { max: 100, value: 0 });
  bar.setAttribute('aria-label', `Upload ${file.name}`);
  const state = Object.assign(document.createElement('span'), { className: 'state', textContent: 'Wird hochgeladen …' });
  state.setAttribute('role', 'status');
  item.append(name, remove, bar, state);
  fileList.append(item);

  entry.item = item;

  const drop = () => { uploads = uploads.filter((u) => u !== entry); };
  const fail = (message) => {
    drop();
    bar.remove();
    item.classList.add('failed');
    state.textContent = message;
    remove.textContent = 'Ausblenden';
  };
  remove.addEventListener('click', () => {
    entry.gone = true;
    // Once the bytes are out the server will store them: wait for the id and delete it then.
    if (!entry.sent) entry.xhr?.abort();
    if (entry.id && draft) api('DELETE', `/api/v1/drafts/${draft.draftId}/files/${entry.id}`, null, draft.token).catch(() => {});
    drop();
    item.remove();
    setError('files', '');
    fileInput.focus();
  });

  await slot();
  try {
    if (entry.gone) return;
    const transfer = async () => {
      const { draftId, token } = await ensureDraft();
      if (entry.gone) return null;
      entry.draftId = draftId;
      return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      entry.xhr = xhr;
      xhr.open('PUT', `/api/v1/drafts/${draftId}/files`);
      xhr.setRequestHeader('authorization', `Bearer ${token}`);
      xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
      xhr.setRequestHeader('content-type', 'application/octet-stream');
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) bar.value = (e.loaded / e.total) * 100; };
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch { /* handled below */ }
        if (xhr.status === 201) resolve(data);
        else reject(Object.assign(new Error(data?.error?.message ?? 'Upload fehlgeschlagen.'), { code: data?.error?.code }));
      };
      xhr.upload.onload = () => { entry.sent = true; };
      xhr.onabort = () => reject(new Error('Abgebrochen.'));
      xhr.onerror = () => reject(new Error('Upload fehlgeschlagen. Bitte Verbindung prüfen.'));
      xhr.send(file);
      });
    };
    entry.sent = false;
    let result;
    try {
      result = await transfer();
    } catch (error) {
      if (error.code !== 'draft_not_found' || entry.gone) throw error;
      const lost = forgetDraft(entry.draftId);
      result = await transfer();
      if (lost) setError('files', 'Ihre Sitzung war abgelaufen. Bitte fügen Sie frühere Dateien erneut hinzu.');
    }
    if (!result) return;
    if (entry.gone) {
      if (draft) api('DELETE', `/api/v1/drafts/${draft.draftId}/files/${result.id}`, null, draft.token).catch(() => {});
      return;
    }
    entry.id = result.id;
    entry.state = 'done';
    bar.remove();
    item.classList.add('stored');
    state.textContent = 'Hochgeladen';
  } catch (error) {
    if (!entry.gone) fail(error.message);
  } finally {
    // "Please wait" has served its purpose once nothing is under way.
    if (document.getElementById('e-files').textContent === WAIT) setError('files', rules[3].files());
    release();
  }
}

function payload() {
  const data = { services: chosenServices() };
  for (const name of ['propertyType', 'rooms', 'areaSqm', 'dimensions', 'condition', 'finish', 'requirements',
    'postalCode', 'city', 'street', 'timeframe', 'customerType', 'company', 'name', 'email', 'preferredChannel', 'phone', 'hp_field']) {
    data[name] = value(name);
  }
  return data;
}

/** What is being sent is what gets confirmed: nothing can be changed meanwhile. */
function lock(on) {
  back.disabled = on;
  for (const panel of panels) panel.inert = on;
}

async function send() {
  if (sending) return;
  for (let step = 1; step < panels.length; step++) {
    show(step, false);
    if (!validate(step)) return;
  }
  show(panels.length, false);
  sending = true;
  lock(true);
  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  submit.textContent = 'Wird gesendet …';
  try {
    const fileIds = uploads.filter((u) => u.state === 'done').map((u) => u.id);
    const sent = payload();
    const { draftId, token } = await ensureDraft();
    const { ok, data } = await api('POST', '/api/v1/inquiries', { ...sent, draftId, fileIds }, token);
    if (ok) return finished(data.reference, sent);
    const error = data?.error;
    if (error?.code === 'validation') {
      const names = Object.keys(error.fields);
      show(Math.min(...names.map(stepOf).filter(Boolean), panels.length));
      for (const name of names) setError(name, error.fields[name]);
      form.querySelector('[aria-invalid="true"]')?.focus();
    } else if (error?.code === 'already_received') {
      // The files belong to the first inquiry; a further one starts afresh.
      const files = uploads.length > 0;
      draft = null;
      uploads = [];
      fileList.replaceChildren();
      renderSummary();
      if (files) error.message += ' Dateien fügen Sie bitte neu hinzu.';
    } else if (error?.code === 'draft_not_found') {
      draft = null;
      uploads = [];
      fileList.replaceChildren();
      show(3);
      setError('files', error.message);
      return;
    }
    formError.textContent = error?.message ?? 'Das Senden hat nicht geklappt. Bitte versuchen Sie es erneut.';
    formError.hidden = false;
  } catch {
    formError.textContent = 'Keine Verbindung zum Server. Ihre Eingaben bleiben erhalten – bitte erneut senden.';
    formError.hidden = false;
  } finally {
    sending = false;
    lock(false);
    submit.disabled = false;
    submit.removeAttribute('aria-busy');
    submit.textContent = 'Unverbindlich anfragen';
    // The pressed button lost the focus while it was disabled.
    if (!form.hidden && current === panels.length && document.activeElement === document.body) submit.focus();
  }
}

function finished(reference, sent) {
  document.getElementById('reference').textContent = reference;
  // Lets the appointment dialog continue without asking again.
  document.dispatchEvent(new CustomEvent('inquiry-sent', {
    detail: { reference, name: sent.name, email: sent.email, phone: sent.phone, postalCode: sent.postalCode },
  }));
  form.hidden = true;
  form.reset();
  document.getElementById('summary').replaceChildren();
  fileList.replaceChildren();
  markServices();
  uploads = [];
  draft = null;
  document.querySelector('.progress').hidden = true;
  const done = document.getElementById('done');
  done.hidden = false;
  done.querySelector('h3').focus();
}

next.addEventListener('click', () => {
  if (!validate(current)) return;
  show(editing ? panels.length : current + 1);
});
// The second half of a double click on "Angaben prüfen" may land here; the summary has to be seen first.
submit.addEventListener('click', (e) => { if (e.detail > 1) e.preventDefault(); });
back.addEventListener('click', () => show(current - 1));
form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
form.addEventListener('keydown', (e) => {
  // Enter advances like "Weiter" instead of submitting an unfinished form.
  if (e.key !== 'Enter' || !e.target.matches('input:not([type="file"])')) return;
  e.preventDefault();
  if (current < panels.length) next.click();
});
form.addEventListener('input', (e) => {
  if (e.target.name && e.target.getAttribute('aria-invalid')) setError(e.target.name, '');
});
form.addEventListener('change', (e) => {
  if (e.target.name === 'services') {
    setError('services', '');
    markServices();
    form.querySelector('.fresh')?.classList.remove('fresh');
    e.target.closest('.tile').classList.add('fresh');
  }
  if (e.target.name === 'customerType') form.querySelector('[data-business]').hidden = e.target.value !== 'business';
});

fileInput.addEventListener('change', () => { addFiles([...fileInput.files]); fileInput.value = ''; });
const dropzone = fileInput.closest('.dropzone');
for (const type of ['dragenter', 'dragover']) dropzone.addEventListener(type, (e) => { e.preventDefault(); dropzone.classList.add('over'); });
for (const type of ['dragleave', 'drop']) dropzone.addEventListener(type, (e) => { e.preventDefault(); dropzone.classList.remove('over'); });
dropzone.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));

// The list of services further down shows what is already chosen in the wizard.
function markServices() {
  const chosen = chosenServices();
  for (const link of document.querySelectorAll('[data-service]')) link.querySelector('.picked').hidden = !chosen.includes(link.dataset.service);
}
for (const link of document.querySelectorAll('[data-service]')) {
  link.addEventListener('click', () => {
    const box = form.querySelector(`[name="services"][value="${link.dataset.service}"]`);
    if (!box || form.hidden || sending) return;
    box.checked = true;
    markServices();
    setError('services', '');
    show(1, false);
  });
}

window.addEventListener('beforeunload', (e) => {
  if (!form.hidden && (current > 1 || uploads.length)) e.preventDefault();
});

// M2: the browser may restore a choice without firing "change".
const syncBusiness = () => { markServices(); form.querySelector('[data-business]').hidden = value('customerType') !== 'business'; };
window.addEventListener('pageshow', syncBusiness);
syncBusiness();

// Browser back and forward move between steps.
history.replaceState({ step: 1, editing }, '');
window.addEventListener('popstate', (e) => {
  if (form.hidden || sending || !e.state?.step) return;
  // Opening or closing the appointment dialog leaves the wizard where it is.
  if (e.state.step === current && e.state.editing === editing) return;
  editing = e.state.editing;
  // After a reload the fields are empty: do not skip what is still missing.
  const missing = Object.keys(rules).map(Number).find((s) => s < e.state.step && Object.values(rules[s]).some((check) => check()));
  show(missing ?? e.state.step, true, false);
});
// An in-page link adds a history entry without state; give it the current step.
window.addEventListener('hashchange', () => { if (!history.state) history.replaceState({ step: current, editing }, ''); });

document.querySelector('[data-again]').addEventListener('click', () => location.reload());
// Buttons stay disabled until this script runs, so a broken load cannot post the form.
for (const button of form.querySelectorAll('button')) button.disabled = false;
