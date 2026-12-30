// Small progressive enhancements shared by all pages.
const menu = document.querySelector('.menu');
menu?.addEventListener('click', (e) => { if (e.target.closest('a')) menu.open = false; });
document.addEventListener('click', (e) => { if (menu?.open && !menu.contains(e.target)) menu.open = false; });
// Tabbing on closes it, otherwise it would cover what has the focus.
menu?.addEventListener('focusout', (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); }
});

// A note has done its job once its link is used.
document.addEventListener('click', (e) => e.target.closest('[popover] a')?.closest('[popover]').hidePopover());

// The wizard is often already in view, so a jump alone would look like nothing happened.
document.addEventListener('click', (e) => {
  const card = document.getElementById('anfrage');
  if (!card || !e.target.closest('a[href$="#anfrage"]:not([data-service])')) return;
  card.classList.remove('attention');
  // After the jump itself, which would take the focus away again.
  requestAnimationFrame(() => setTimeout(() => {
    card.querySelector('.step:not([hidden]) h3, .done:not([hidden]) h3')?.focus({ preventScroll: true });
    card.classList.add('attention');
  }));
});
