// Before/after comparison. The range input provides keyboard and screen reader support;
// pointer events make the whole picture draggable with mouse and touch.
for (const root of document.querySelectorAll('[data-compare]')) {
  const range = root.querySelector('input[type="range"]');
  const set = (value) => {
    const v = Math.round(Math.min(100, Math.max(0, value)));
    range.value = String(v);
    range.setAttribute('aria-valuetext', `${v} Prozent Vorher, ${100 - v} Prozent Nachher`);
    root.style.setProperty('--pos', `${v}%`);
  };
  // Whoever takes hold of it needs no demonstration any more.
  const used = () => root.classList.remove('unpainted', 'painting');
  const fromPointer = (e) => {
    const box = root.getBoundingClientRect();
    set(((e.clientX - box.left) / box.width) * 100);
  };
  range.addEventListener('input', () => { used(); set(Number(range.value)); });
  range.addEventListener('focus', used);
  // Mouse: react at once. Touch and pen: only after a tap or a sideways drag, never while scrolling.
  let start = null;
  const grab = (e) => {
    start = null;
    used();
    root.setPointerCapture(e.pointerId);
    fromPointer(e);
    range.focus({ preventScroll: true });
  };
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      grab(e);
    } else start = { x: e.clientX, y: e.clientY };
  });
  root.addEventListener('pointermove', (e) => {
    if (root.hasPointerCapture(e.pointerId)) { root.classList.add('dragging'); return fromPointer(e); }
    if (!start) return;
    const [dx, dy] = [Math.abs(e.clientX - start.x), Math.abs(e.clientY - start.y)];
    if (dx > 8 && dx > dy) grab(e);
  });
  root.addEventListener('pointerup', (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 8) grab(e);
  });
  root.addEventListener('pointercancel', () => { start = null; });
  root.addEventListener('lostpointercapture', () => root.classList.remove('dragging'));
  set(Number(range.value));
}
