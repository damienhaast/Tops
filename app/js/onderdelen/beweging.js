// Animaties. Staan uit als het toestel om minder beweging vraagt.
export const rustig = matchMedia('(prefers-reduced-motion:reduce)');
const UIT = 'cubic-bezier(.2,.8,.2,1)';
export const VEER = 'cubic-bezier(.2,1.3,.4,1)';
export const beweeg = (el, frames, duration = 300, o = {}) =>
  el && !rustig.matches ? el.animate(frames, { duration, easing: UIT, ...o }) : null;
/** Beweegt van `begin` naar hoe het element er gewoon uitziet. */
export const vanaf = (el, begin, duration, o) => beweeg(el, [begin, {}], duration, o);
let teruggaan = false;
/** Wat `doe` laat zien komt van links binnen, want je gaat terug. */
export function keerTerug(doe) {
  teruggaan = true;
  try {
    doe();
  } finally {
    teruggaan = false;
  }
}
/** Zet een klasse even aan, zodat een later hertekend stuk niet opnieuw beweegt. */
export function kort(el, cls, ms = 900) {
  if (!el) return;
  clearTimeout(el._k);
  if (cls === 'in') el.toggleAttribute('data-terug', teruggaan);
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el._k = setTimeout(() => el.classList.remove(cls), ms);
}
export const plek = b => b && { l: b.offsetLeft, w: b.offsetWidth };
/** Laat het gekozen vlak van de oude naar de nieuwe knop schuiven. */
export function schuif(van, b, pseudoElement = '::before') {
  const n = plek(b);
  if (!van || !n || van.l === n.l) return;
  vanaf(b, { left: `${van.l - n.l}px`, width: `${van.w}px` }, 280, { pseudoElement });
}
/** Laat `vak` in hoogte meegroeien met wat `verander` erin zet. Klaar als de beweging klaar is. */
export async function groeiMee(vak, verander) {
  const van = vak.offsetHeight;
  verander();
  const naar = vak.offsetHeight;
  if (van === naar) return;
  await beweeg(vak, [{ height: `${van}px`, overflow: 'clip' }, { height: `${naar}px`, overflow: 'clip' }], 420)?.finished;
}
/** Laat een getal naar de nieuwe stand lopen. `toon` maakt er tekst van. */
export function tel(el, van, naar, toon = Math.round, ms = 450) {
  if (rustig.matches || !el) return;
  const t0 = performance.now();
  const stap = t => {
    const k = Math.min(1, Math.max(0, (t - t0) / ms));
    el.textContent = toon(van + (naar - van) * (1 - (1 - k) ** 3));
    if (k < 1 && el.isConnected) requestAnimationFrame(stap);
  };
  el.textContent = toon(van);
  requestAnimationFrame(stap);
}
/** Laat het hele scherm zacht overvloeien, bijvoorbeeld van donker naar licht. */
export function vloei(verander) {
  if (rustig.matches || !document.startViewTransition) verander();
  else document.startViewTransition(verander);
}
