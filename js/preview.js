// Static preview: no server. Requests are answered here and nothing leaves the browser.
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
window.fetch = async (url) => {
  if (String(url).includes('/drafts')) return reply({ draftId: 'preview', token: 'preview' }, 201);
  if (String(url).includes('/inquiries')) return reply({ reference: 'VORSCHAU – nicht gesendet' }, 201);
  return reply({ available: false });
};
window.XMLHttpRequest = class {
  upload = {};
  open() {}
  setRequestHeader() {}
  abort() { clearTimeout(this.timer); this.onabort?.(); }
  send() {
    this.timer = setTimeout(() => {
      this.upload.onload?.();
      this.status = 201;
      this.responseText = JSON.stringify({ id: String(Math.random()).slice(2) });
      this.onload?.();
    }, 500);
  }
};
for (const method of ['pushState', 'replaceState']) {
  const original = history[method].bind(history);
  history[method] = (state, title) => { try { original(state, title); } catch { /* sandboxed frame */ } };
}
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('a[href^="/"], a[href^="./"]');
  if (!link) return;
  e.preventDefault();
  alertBar('Unterseiten (Impressum, Datenschutz …) sind in dieser Vorschau nicht enthalten.');
});
function alertBar(text) {
  const bar = Object.assign(document.createElement('p'), { textContent: text, className: 'preview-note' });
  document.body.append(bar);
  setTimeout(() => bar.remove(), 3500);
}
