// Small progressive enhancements shared by all pages.
const menu = document.querySelector('.menu');
menu?.addEventListener('click', (e) => { if (e.target.closest('a')) menu.open = false; });
document.addEventListener('click', (e) => { if (menu?.open && !menu.contains(e.target)) menu.open = false; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); }
});

// Phone: offer a way back to the wizard once it has scrolled out of view.
const sticky = document.querySelector('[data-sticky]');
const wizard = document.getElementById('anfrage');
if (sticky && wizard) {
  const contact = document.getElementById('kontakt');
  const seen = new Map();
  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) seen.set(e.target, e.isIntersecting);
    sticky.hidden = [...seen.values()].some(Boolean) || wizard.getBoundingClientRect().bottom > 0;
  });
  observer.observe(wizard);
  observer.observe(contact);
}
