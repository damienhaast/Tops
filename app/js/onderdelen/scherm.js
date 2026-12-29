// Bouwstenen die alle schermen delen: elementen zoeken, meldingen, vensters, kop, rijen en keuzeknoppen.
import { save, set } from '../opslag.js';
import { keerTerug, plek, schuif, vanaf } from './beweging.js';
import { icon } from './logo-iconen.js';
import { LAND, t } from './taal.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const app = $('#app');
const sheet = $('#sheet');
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
export const komma = v => v.toLocaleString(LAND, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function theme() {
  document.documentElement.dataset.theme = set.theme;
}
const RANDKLEUR = ['#b92128', '#0e6540', '#533c29', '#d9c7a1', '#1c4b93', '#e18320']; // per spelerskleur
/** Kleur van de tijdbalk (`vlak`: een spelerskleur, 'start' of niets): precies die van de rand eronder, dus met vilt en stralen meegerekend. */
export function bar(vlak) {
  const kleur = vlak === 'start' ? '#0d633e' : RANDKLEUR[vlak];
  $('meta[name=theme-color]').content = kleur ?? getComputedStyle(document.body).backgroundColor;
}

let toastT;
export function toast(text, act, fn) {
  const vak = $('#toast');
  vak.innerHTML = `<span>${esc(text)}</span>${act ? `<button id="toast-act">${esc(act)}</button>` : ''}`;
  if (vak.classList.contains('open')) vanaf(vak, { opacity: 0.5, scale: 0.96 }, 220);
  vak.classList.add('open');
  if (act)
    $('#toast-act').onclick = () => {
      vak.classList.remove('open');
      fn();
    };
  clearTimeout(toastT);
  toastT = setTimeout(() => vak.classList.remove('open'), act ? 12000 : 3200);
}
export function dialog(html, wire) {
  sheet.innerHTML = `<div class="in">${html}</div>`;
  if (sheet.open) vanaf(sheet.firstElementChild, { opacity: 0, translate: '0 10px' }, 240);
  else sheet.showModal();
  for (const knop of $$('[data-close]', sheet)) knop.onclick = () => sheet.close();
  wire?.(sheet);
}
sheet.addEventListener('click', e => {
  if (e.target === sheet) sheet.close();
});

export const header = (title, back) => {
  queueMicrotask(() => {
    const b = $('#back');
    if (b) b.onclick = () => keerTerug(back);
  });
  return `<header class="top"><button class="icon" id="back" aria-label="${t`Terug`}">${icon('back')}</button><h1>${title}</h1></header>`;
};
export const rij = (t, c, sub) => `<div class="row"><span>${t}${sub ? `<small>${sub}</small>` : ''}</span>${c}</div>`;
export const seg = (id, opts, cur, name) =>
  `<div class="seg" id="${id}" role="group" aria-label="${esc(name || id)}">${opts.map(([v, t]) => `<button data-v="${v}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;
export const onSeg = (id, fn) => {
  const el = $('#' + id);
  if (el)
    el.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      const van = plek($('[aria-pressed=true]', el));
      $$('button', el).forEach(x => x.setAttribute('aria-pressed', x === b));
      fn(b.dataset.v);
      schuif(van, $(`#${id} [aria-pressed=true]`));
    };
};
export const stepper = (id, v, name) =>
  `<div class="step" id="${id}" role="group" aria-label="${name}"><button aria-label="${t`Minder`}">${icon('minus')}</button><output>${v}</output><button aria-label="${t`Meer`}">${icon('plus')}</button></div>`;
export function onStep(id, get, put, min, max) {
  const el = $('#' + id);
  if (!el) return;
  const [a, b] = $$('button', el);
  const uit = $('output', el);
  const f = d => {
    const oud = get();
    const v = Math.min(max, Math.max(min, oud + d));
    put(v);
    uit.textContent = v;
    save();
    if (v !== oud) vanaf(uit, { translate: `0 ${d * 10}px`, opacity: 0 }, 200);
  };
  a.onclick = () => f(-1);
  b.onclick = () => f(1);
}

let onResize = null;
addEventListener('resize', () => onResize?.());
document.fonts?.ready.then(() => onResize?.());
/** Wat er moet gebeuren als het scherm van formaat verandert; null als er niets te passen valt. */
export const bijFormaat = fn => {
  onResize = fn;
};
