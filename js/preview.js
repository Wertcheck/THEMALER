// Static hosting has no server. Say so when someone sends or uploads; nothing leaves the browser.
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const offline = (message) => ({ error: { code: 'offline', message } });
window.fetch = async (url) => {
  if (String(url).includes('/drafts')) return reply({ draftId: 'static', token: 'static' }, 201);
  if (String(url).includes('/inquiries')) return reply(offline('Der Online-Versand ist noch nicht freigeschaltet. Ihre Anfrage wurde nicht gesendet.'), 503);
  const appointments = {"mode": "request", "timeZone": "Europe/Berlin", "types": [{"id": "site_visit", "label": "Vor-Ort-Besichtigung", "hint": "Wir sehen uns die Flächen bei Ihnen an."}, {"id": "phone_call", "label": "Telefonische Beratung", "hint": "Wir rufen Sie an."}], "windows": [{"id": "morning", "label": "Vormittag", "from": "08:00", "to": "12:00"}, {"id": "afternoon", "label": "Nachmittag", "from": "12:00", "to": "17:00"}], "days": [{"date": "2026-12-31", "windows": ["morning", "afternoon"]}, {"date": "2027-01-04", "windows": ["morning", "afternoon"]}, {"date": "2027-01-05", "windows": ["morning", "afternoon"]}, {"date": "2027-01-06", "windows": ["morning", "afternoon"]}, {"date": "2027-01-07", "windows": ["morning", "afternoon"]}, {"date": "2027-01-08", "windows": ["morning", "afternoon"]}, {"date": "2027-01-11", "windows": ["morning", "afternoon"]}, {"date": "2027-01-12", "windows": ["morning", "afternoon"]}, {"date": "2027-01-13", "windows": ["morning", "afternoon"]}, {"date": "2027-01-14", "windows": ["morning", "afternoon"]}, {"date": "2027-01-15", "windows": ["morning", "afternoon"]}, {"date": "2027-01-18", "windows": ["morning", "afternoon"]}, {"date": "2027-01-19", "windows": ["morning", "afternoon"]}, {"date": "2027-01-20", "windows": ["morning", "afternoon"]}, {"date": "2027-01-21", "windows": ["morning", "afternoon"]}, {"date": "2027-01-22", "windows": ["morning", "afternoon"]}, {"date": "2027-01-25", "windows": ["morning", "afternoon"]}, {"date": "2027-01-26", "windows": ["morning", "afternoon"]}, {"date": "2027-01-27", "windows": ["morning", "afternoon"]}, {"date": "2027-01-28", "windows": ["morning", "afternoon"]}, {"date": "2027-01-29", "windows": ["morning", "afternoon"]}, {"date": "2027-02-01", "windows": ["morning", "afternoon"]}, {"date": "2027-02-02", "windows": ["morning", "afternoon"]}, {"date": "2027-02-03", "windows": ["morning", "afternoon"]}, {"date": "2027-02-04", "windows": ["morning", "afternoon"]}, {"date": "2027-02-05", "windows": ["morning", "afternoon"]}, {"date": "2027-02-08", "windows": ["morning", "afternoon"]}, {"date": "2027-02-09", "windows": ["morning", "afternoon"]}, {"date": "2027-02-10", "windows": ["morning", "afternoon"]}, {"date": "2027-02-11", "windows": ["morning", "afternoon"]}, {"date": "2027-02-12", "windows": ["morning", "afternoon"]}, {"date": "2027-02-15", "windows": ["morning", "afternoon"]}, {"date": "2027-02-16", "windows": ["morning", "afternoon"]}, {"date": "2027-02-17", "windows": ["morning", "afternoon"]}, {"date": "2027-02-18", "windows": ["morning", "afternoon"]}, {"date": "2027-02-19", "windows": ["morning", "afternoon"]}, {"date": "2027-02-22", "windows": ["morning", "afternoon"]}, {"date": "2027-02-23", "windows": ["morning", "afternoon"]}, {"date": "2027-02-24", "windows": ["morning", "afternoon"]}, {"date": "2027-02-25", "windows": ["morning", "afternoon"]}, {"date": "2027-02-26", "windows": ["morning", "afternoon"]}]};
  if (String(url).includes('/availability')) {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
    return reply({ ...appointments, days: appointments.days.filter((d) => d.date > today) });
  }
  if (String(url).includes('/appointments')) return reply(offline('Der Online-Versand ist noch nicht freigeschaltet. Ihre Terminanfrage wurde nicht gesendet.'), 503);
  // end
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
