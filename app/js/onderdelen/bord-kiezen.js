// Een vak kiezen op het dartbord. Kort tikken kiest het vak onder je vinger. Slepen of vasthouden opent
// een vergrootglas boven je vinger; loslaten telt, en van het bord af slepen telt niet.
import { set } from '../opslag.js';
import { label, scoreAt } from '../spel/bord.js';
import { beweeg } from './beweging.js';
import { echtePlek, tikPlek, vakVorm } from './dartbord.js';
import { t } from './taal.js';

const LOEP = 148; // doorsnee van het vergrootglas in px, net als in style.css
const ZOOM = 2.2;
const AFSTAND = 112; // van je vinger tot het midden van het glas
const SLEEP = 8; // zoveel px mag een tik verschuiven
const VASTHOUDEN = 240; // ms
const BUITEN = 12; // zoveel px naast het vlak telt niet meer
const ROL = { ms: 80, px: 12, rust: 120 }; // bij het optillen rolt een vinger vaak nog net een ander vak in

/** box: het vlak met boardSVG erin. gekozen(d) krijgt de worp. mag() zegt of er nu gekozen mag worden. */
export function bindBoard(box, gekozen, mag = () => true) {
  const svg = box.querySelector('.dartboard');
  const onder = svg.querySelector('.onder');
  const loep = document.createElement('div');
  loep.className = 'loep';
  loep.innerHTML = '<svg aria-hidden="true"><use href="#bord"/></svg><b></b>';
  box.append(loep);
  const beeld = loep.querySelector('svg');
  const naam = loep.querySelector('b');

  /* De vinger die nu kiest, of null.
     begin    waar hij neerkwam
     worp     het vak eronder, met sinds wanneer en op welke plek hij daar het laatst was
     vorige   het vak daarvoor
     sleept   het vergrootglas is open
     buiten   naast het bord, dus niet tellen */
  let greep = null;
  let wacht = 0;
  let gloed = null;

  const opBord = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());

  function richt(e) {
    const p = opBord(e);
    const [x, y] = greep.sleept ? echtePlek(p.x, p.y) : tikPlek(p.x, p.y);
    const worp = { ...scoreAt(x, y), x: +x.toFixed(1), y: +y.toFixed(1) };
    const oud = greep.worp;
    const zelfde = oud && oud.d.seg === worp.seg && oud.d.mul === worp.mul;
    if (!zelfde) {
      greep.vorige = oud && { ...oud, duur: e.timeStamp - oud.sinds };
      if (greep.sleept && set.vibrate) navigator.vibrate?.(6);
      onder.innerHTML = vakVorm(worp);
    }
    greep.worp = { d: worp, sinds: zelfde ? oud.sinds : e.timeStamp, x: e.clientX, y: e.clientY };
    greep.punt = p;
  }

  function isBuiten(e) {
    const b = box.getBoundingClientRect();
    return (
      e.clientX < b.left - BUITEN ||
      e.clientX > b.right + BUITEN ||
      e.clientY < b.top - BUITEN ||
      e.clientY > b.bottom + BUITEN
    );
  }

  /** Het glas staat boven je vinger. Is daar geen plek, dan ernaast. */
  function plaatsLoep({ x, y }) {
    const half = LOEP / 2 + 8;
    const past = y - AFSTAND >= half;
    const opzij = x > innerWidth / 2 ? -AFSTAND : AFSTAND;
    const links = Math.min(innerWidth - half, Math.max(half, past ? x : x + opzij));
    const boven = past ? y - AFSTAND : Math.max(half, y);
    loep.style.left = `${links}px`;
    loep.style.top = `${boven}px`;
  }

  function toonLoep() {
    const { punt, worp, buiten } = greep;
    const half = LOEP / 2 / svg.getScreenCTM().a / ZOOM;
    beeld.setAttribute('viewBox', `${punt.x - half} ${punt.y - half} ${half * 2} ${half * 2}`);
    naam.textContent = buiten ? t`Niet tellen` : t(label(worp.d));
    onder.style.opacity = buiten ? 0 : '';
    loep.classList.toggle('buiten', buiten);
    loep.classList.add('open');
    plaatsLoep(worp);
  }

  /** Opent het glas of schuift het mee. Vanaf nu telt precies wat je ziet. */
  function sleep(e) {
    clearTimeout(wacht);
    greep.sleept = true;
    richt(e);
    toonLoep();
  }

  function klaar() {
    clearTimeout(wacht);
    greep = null;
    loep.classList.remove('open');
    onder.style.opacity = '';
  }

  /** Het vak dat telt bij loslaten; een vinger die bij het optillen verrolt telt niet mee. */
  function keuze(e) {
    const { worp, vorige } = greep;
    const verrold =
      vorige &&
      vorige.duur > ROL.rust &&
      e.timeStamp - worp.sinds < ROL.ms &&
      Math.hypot(worp.x - vorige.x, worp.y - vorige.y) < ROL.px;
    return verrold ? vorige.d : worp.d;
  }

  /** Laat het gekozen vak nog even nagloeien, want je vinger zat ervoor. */
  function gloeiNa(d) {
    onder.innerHTML = vakVorm(d);
    gloed = beweeg(onder, [{ opacity: 1 }, { opacity: 0 }], 500);
    if (!gloed) onder.innerHTML = '';
    else gloed.onfinish = () => (onder.innerHTML = '');
  }

  svg.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button > 0 || !mag()) return;
    svg.setPointerCapture(e.pointerId);
    gloed?.cancel();
    onder.innerHTML = '';
    greep = { begin: { x: e.clientX, y: e.clientY }, worp: null, vorige: null, sleept: false, buiten: false };
    richt(e);
    clearTimeout(wacht);
    wacht = setTimeout(() => sleep(e), VASTHOUDEN);
  });
  svg.addEventListener('pointermove', e => {
    if (!greep || !e.isPrimary) return;
    const { begin, sleept } = greep;
    if (!sleept && Math.hypot(e.clientX - begin.x, e.clientY - begin.y) < SLEEP) return;
    greep.buiten = isBuiten(e);
    sleep(e);
  });
  svg.addEventListener('pointerup', e => {
    if (!greep || !e.isPrimary) return;
    const d = greep.buiten ? null : keuze(e);
    klaar();
    if (!d) return void (onder.innerHTML = '');
    gloeiNa(d);
    gekozen(d);
  });
  svg.addEventListener('pointercancel', e => {
    if (!greep || !e.isPrimary) return;
    klaar();
    onder.innerHTML = '';
  });
  svg.addEventListener('contextmenu', e => e.preventDefault());
}
