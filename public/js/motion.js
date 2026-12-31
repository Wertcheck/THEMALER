// Decides when something is painted; how it looks is in motion.css. Nothing here hides content for good:
// only elements still below the fold wait, and only while motion is wanted.
const wanted = matchMedia('(prefers-reduced-motion: no-preference)').matches && 'IntersectionObserver' in window;

if (wanted) {
  // Longer sequences wait until enough of them can be seen to be followed.
  const ENOUGH = 0.4;
  const finish = (el) => el.classList.remove('unpainted', 'painting');
  const observer = new IntersectionObserver((entries) => {
    for (const { target: el, isIntersecting, intersectionRatio, boundingClientRect: box } of entries) {
      if (!el.dataset.seen) {
        // First report: what is already on screen (or above it) stays as it is.
        el.dataset.seen = 'true';
        if (isIntersecting || box.top < innerHeight) observer.unobserve(el);
        else el.classList.add('unpainted');
      } else if (isIntersecting && (el.dataset.paint === 'stroke' || intersectionRatio >= ENOUGH)) {
        observer.unobserve(el);
        if (!el.classList.contains('unpainted')) continue; // already used by the visitor
        el.classList.replace('unpainted', 'painting');
        Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => finish(el));
      }
    }
  }, { threshold: [0, ENOUGH] });
  for (const el of document.querySelectorAll('[data-paint]')) observer.observe(el);
}

// The menu shows which part of the page is being read: the last section that has reached the upper third.
const places = [...document.querySelectorAll('.nav a')].map((link) => ({ link, section: document.getElementById(link.hash.slice(1)) })).filter((p) => p.section);
if (places.length) {
  let asked = null; // chosen in the menu; stays marked until the visitor scrolls on
  let waiting = false;
  const mark = () => {
    waiting = false;
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    const read = asked ?? (atEnd ? places.at(-1) : places.findLast((p) => p.section.getBoundingClientRect().top <= innerHeight * 0.35));
    for (const p of places) {
      if (p === read) p.link.setAttribute('aria-current', 'true');
      else p.link.removeAttribute('aria-current');
    }
  };
  addEventListener('scroll', () => { if (!waiting) { waiting = true; requestAnimationFrame(mark); } }, { passive: true });
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href*="#"]');
    if (link) { asked = places.find((p) => p.link.hash === link.hash) ?? null; mark(); }
  });
  for (const type of ['wheel', 'touchmove', 'keydown']) addEventListener(type, () => { asked = null; }, { passive: true });
  mark();
}

// The button in the header rests while the wizard itself is on screen.
const cta = document.querySelector('.header-cta');
const wizard = document.getElementById('anfrage');
if (cta && wizard) {
  cta.classList.add('watched');
  new IntersectionObserver(([e]) => cta.classList.toggle('resting', e.isIntersecting), { rootMargin: '-72px 0px 0px 0px' }).observe(wizard);
}
