// Titels waar je doorheen veegt. De gekozen titel staat altijd precies in het midden; links en rechts piept een buur om de rand.
// Na de laatste komt de eerste weer.
import { rustig } from './beweging.js';

const RAND = 26;
const KLEIN = 0.82; // zichtbaar stuk van een buur in px, en hoe klein hij is

/** el: het vak met de titels als kinderen. gekozen(i) wordt aangeroepen zodra een andere titel het dichtst bij het midden is. */
export function carrousel(el, start, gekozen) {
  const titels = [...el.children];
  const N = titels.length;
  const rond = i => ((i % N) + N) % N;
  let pos = start;
  let nu = start;
  let B = 1;
  let breed = [];
  let loop = 0;
  let greep = null;
  const teken = () =>
    titels.forEach((t, i) => {
      const d = rond(i - pos + N / 2) - N / 2;
      const a = Math.abs(d);
      const buur = B / 2 - RAND + (breed[i] * KLEIN) / 2; // hier staat hij als buur
      t.style.visibility = a < 1.6 ? '' : 'hidden';
      t.style.opacity = Math.max(0, 1 - 0.75 * Math.min(1, a) - Math.max(0, a - 1) * 0.5);
      t.style.transform = `translateX(${Math.sign(d) * (Math.min(1, a) * buur + Math.max(0, a - 1) * B * 0.5)}px) scale(${1 - (1 - KLEIN) * Math.min(1, a)})`;
    });
  const zet = p => {
    pos = p;
    teken();
    const i = rond(Math.round(p));
    if (i !== nu) {
      nu = i;
      gekozen(i);
    }
  };
  /** Veert naar titel p en eindigt daar precies op. */
  const naar = (p, v = 0) => {
    cancelAnimationFrame(loop);
    if (rustig.matches) return zet(p);
    let t0 = performance.now();
    const stap = t => {
      if (!el.isConnected) return; // het potje is al begonnen
      let dt = Math.min(0.032, Math.max(0, (t - t0) / 1000));
      t0 = t;
      for (; dt > 0; dt -= 0.004) {
        const h = Math.min(0.004, dt);
        v += (-260 * (pos - p) - 30 * v) * h;
        pos += v * h;
      }
      if (Math.abs(pos - p) < 0.002 && Math.abs(v) < 0.02) return zet(rond(p));
      zet(pos);
      loop = requestAnimationFrame(stap);
    };
    loop = requestAnimationFrame(stap);
  };
  /** Kies titel i, langs de kortste kant. */
  const kies = i => naar(Math.round(pos + rond(i - pos + N / 2) - N / 2));
  /** Maakt elke titel zo groot als er past en zet alles op zijn plek. */
  const pas = () => {
    B = el.clientWidth;
    const H = el.clientHeight;
    titels.forEach(t => {
      t.style.fontSize = '100px';
      t.style.fontSize = 100 * Math.min((B - 2 * RAND - 32) / t.offsetWidth, H / 90, 2.62) + 'px';
    });
    breed = titels.map(t => t.offsetWidth);
    teken();
  };
  el.onpointerdown = e => {
    if (!e.isPrimary || e.button > 0) return;
    cancelAnimationFrame(loop);
    greep = { x: e.clientX, x0: e.clientX, van: Math.round(pos), t: e.timeStamp, v: 0 };
    el.setPointerCapture(e.pointerId);
  };
  el.onpointermove = e => {
    if (!greep || !e.isPrimary) return;
    const d = -(e.clientX - greep.x) / (B * 0.7);
    const dt = Math.max(1, e.timeStamp - greep.t) / 1000;
    greep.v = greep.v * 0.5 + (d / dt) * 0.5;
    greep.x = e.clientX;
    greep.t = e.timeStamp;
    zet(pos + d);
  };
  el.onpointerup = el.onpointercancel = e => {
    if (!greep || !e.isPrimary) return;
    const { x0, van, v, t } = greep;
    const d = e.clientX - x0;
    greep = null;
    if (e.type === 'pointerup' && Math.abs(d) < 8) {
      const x = e.clientX - el.getBoundingClientRect().left;
      return naar(van + (x < B * 0.2 ? -1 : x > B * 0.8 ? 1 : 0));
    } // tik op een buur
    const vaart = e.timeStamp - t < 80 ? v : 0;
    naar(
      Math.max(van - 1, Math.min(van + 1, Math.abs(vaart) > 0.8 ? van + Math.sign(vaart) : Math.round(pos))),
      Math.max(-6, Math.min(6, vaart)),
    );
  };
  el.onkeydown = e => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      naar(Math.round(pos) + d);
    }
  };
  return { kies, pas };
}
