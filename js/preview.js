// Static hosting has no server. Say so when someone sends or uploads; nothing leaves the browser.
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const offline = (message) => ({ error: { code: 'offline', message } });
window.fetch = async (url) => {
  if (String(url).includes('/drafts')) return reply({ draftId: 'static', token: 'static' }, 201);
  if (String(url).includes('/inquiries')) return reply(offline('Der Online-Versand ist noch nicht freigeschaltet. Ihre Anfrage wurde nicht gesendet.'), 503);
  return reply({ available: false });
};
window.XMLHttpRequest = class {
  upload = {};
  open() {}
  setRequestHeader() {}
  abort() { clearTimeout(this.timer); this.onabort?.(); }
  send() {
    this.timer = setTimeout(() => {
      this.status = 503;
      this.responseText = JSON.stringify(offline('Der Upload ist noch nicht freigeschaltet. Sie können ohne Dateien fortfahren.'));
      this.onload?.();
    }, 300);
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
  note('Diese Seite ist noch nicht verfügbar.');
});
function note(text) {
  const bar = Object.assign(document.createElement('p'), { textContent: text, className: 'page-note' });
  document.body.append(bar);
  setTimeout(() => bar.remove(), 3500);
}
