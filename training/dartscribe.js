// Echte worpen uit de openbare dataset dartscribe van Ercan Akyürek (CC BY-SA 4.0): drie vaste camera's, steeds voor en na elke pijl.
// Om op te trainen en, met sessies die nooit in de training zitten, om op te meten.
import { polar, scoreAt } from '../app/js/spel/bord.js';
import { ANCHORS, solveH, opMaat } from '../app/js/herkenning/geometrie.js';
import { pas, projectie } from '../app/js/herkenning/bord-stand.js';
import { naarRecht, Rechttrekker } from '../app/js/herkenning/lens.js';
import { Tracker } from '../app/js/herkenning/pijlen-volgen.js';
import { cropTip, boardToCell, CW, CH, ZN } from '../app/js/herkenning/netwerk.js';
import { maakToeval } from './wereld.js';

const NAAM = { TrebleInner: 0, TrebleOuter: 1, DoubleInner: 2, DoubleOuter: 3 }, STRAAL = [99, 107, 162, 170], ORDE = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** Leest een beurt van een camera: de beelden (rechtgetrokken), de ijkpunten en de pijlen in mm. */
export async function beurt([groep, cam, n]) {
  const map = `/echt/throws/${groep}/`, y = await (await fetch(map + 'data.yaml')).text(), stuk = y.split(/- name: device-/)[cam + 1], w = +/width: (\d+)/.exec(stuk)[1], h = +/height: (\d+)/.exec(stuk)[1], K = [];
  for (const m of stuk.matchAll(/ring_wire: (\w+)\s+radial_wire: Between(\d+)And(\d+)\s+position:\s+x: ([-\d.e]+)\s+y: ([-\d.e]+)/g)) { const i = NAAM[m[1]]; if (i === undefined) continue; K.push([...polar(ORDE.indexOf(+m[2]) * 18 + 9, STRAAL[i]), +m[4], +m[5], i]); }
  if (K.length < 60) return null;
  const buiten = [19, 4, 9, 14].map(i => K.find(k => k[4] === 3 && Math.hypot(k[0] - polar(i * 18 + 9, 170)[0], k[1] - polar(i * 18 + 9, 170)[1]) < 1)); if (buiten.some(b => !b)) return null;
  const s = pas(K, w, h, solveH(ANCHORS, buiten.map(b => [b[2], b[3]])), true), M = Math.max(w, h), fout = Math.sqrt(s.fout.reduce((a, v) => a + v * v, 0) / K.length); if (fout > 4) return null;
  const L = { soort: s.soort, k1: s.k1, k2: s.k2, f: s.f * M, fr: s.f * M }, T = s.soort === 'recht' ? null : new Rechttrekker(L, w, h, true); // zonder WebGL: er draaien er hier te veel tegelijk
  const pts = ANCHORS.map(p => { const q = projectie(s, w, h, ...p); return T ? naarRecht(L, w, h, ...q) : q; }), beelden = [];
  for (let i = 0; i < n; i++) { const b = await createImageBitmap(await (await fetch(`${map}throw-${i}-device-${cam}.jpg`)).blob()), c = canvas(w, h); c.getContext('2d', { willReadFrequently: true }).drawImage(T ? T.zet(b) : b, 0, 0, w, h); beelden.push(c); b.close(); }
  const k = 170 + s.ringen[3]; // hun maat loopt tot de buitenkant van de dubbelring van dit bord
  const pijlen = [...y.matchAll(/throw_number: (\d+)\s+hit:\s+segment: (\d+)\s+multiplier: (\d+)\s+score: \d+\s+board_position:\s+x: ([-\d.e]+)\s+y: ([-\d.e]+)/g)].map(m => ({ nr: +m[1], seg: +m[3] ? +m[2] : 0, mul: +m[3], x: m[4] * k, y: -m[5] * k }));
  return { w, h, pts, beelden, pijlen, ringen: s.ringen, fout, lens: s.soort };
}
const grabVan = q => (a, b, sw, sh, W, H) => { const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'medium'; g.drawImage(q.nu, a, b, sw, sh, 0, 0, W, H); return g.getImageData(0, 0, W, H); };

/** Speelt beurten af en telt per pijl of hij bij zijn eigen foto in het juiste vak wordt gemeld. */
export async function meet(L) {
  const uit = [];
  for (const l of L) {
    const B = await beurt(l); if (!B) continue; const q = { nu: null }, u = { groep: l[0], cam: l[1], pijlen: 0, goed: 0, vak: 0, gemist: 0, extra: 0, ver: [], lijst: [] }; let zag = [], t = 0;
    const tr = new Tracker({ grab: grabVan(q), pts: B.pts, vw: B.w, vh: B.h, ringen: B.ringen, onDart: d => zag.push(d) });
    B.beelden.forEach((b, i) => {
      q.nu = b; zag = []; for (const e = t + 1500; t < e; t += 75) tr.tick(t); const p = B.pijlen.find(p => p.nr === i); let over = zag.slice();
      if (p) { u.pijlen++; const [x, y] = opMaat(p.x, p.y, B.ringen); const s = over.map(d => [d.seg === p.seg && d.mul === p.mul ? 0 : 1, Math.hypot(d.x - x, d.y - y), d]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0]; if (!s) u.gemist++; else { u[s[0] ? 'vak' : 'goed']++; u.ver.push(s[1]); over = over.filter(d => d !== s[2]); } u.lijst.push([p.seg, p.mul, p.x | 0, p.y | 0, zag.map(d => [d.seg, d.mul, d.x, d.y]), tr.state]); }
      u.extra += over.length;
    });
    uit.push(u);
  }
  return uit;
}

/** Oefenbeelden uit echte beurten: per pijl het beeld ervoor en erna, een paar keer met wat andere uitsnede. */
export async function beelden(L, naam) {
  const A = { z: [], zy: [], zt: [], p: [], py: [] }; let nr = 0;
  for (const l of L) {
    const B = await beurt(l); if (!B) continue; const { N, rnd } = maakToeval(parseInt(l[0].slice(-3)) * 3 + l[1] + 1 + 1000 * ++nr), q = { nu: B.beelden[0] };
    const t = new Tracker({ grab: grabVan(q), pts: B.pts, vw: B.w, vh: B.h }), r = t.reg; let vorig = t.take(); t.setEmpty(vorig);
    for (let i = 1; i < B.beelden.length; i++) {
      q.nu = B.beelden[i]; const p = B.pijlen.find(p => p.nr === i), px = t.align(t.take()), df = t.diff(px, t.ref), tp = p && t.toPix(p.x, p.y);
      if (p && tp[0] > 3 && tp[1] > 3 && tp[0] < r.w - 3 && tp[1] < r.h - 3 && Math.hypot(p.x, p.y) < 215) {
        const c = boardToCell(p.x, p.y, t.dir), sp = t.shape(df, tp); A.z.push(t.view(px, df)); A.zy.push(...c, -1, -1, -1, -1); const e = boardToCell(...t.toBoard(...sp.tail), t.dir); A.zt.push(...(sp.spoor > .6 && e.every(v => v > 1 && v < ZN - 2) ? e : [-1, -1]), -1, -1, -1, -1);
        const ang = Math.atan2(sp.tail[1] - tp[1], sp.tail[0] - tp[0]);
        if (sp.spoor > .4) for (let k = 0; k < 3; k++) { const a = ang + N() * .06, ux = Math.cos(a), uy = Math.sin(a), al = N() * (rnd() < .2 ? 12 : 4), ac = N() * 2.5, ini = [tp[0] + (ux * al - uy * ac) * t.mm, tp[1] + (uy * al + ux * ac) * t.mm], X = tp[0] - ini[0], Y = tp[1] - ini[1], u = (X * ux + Y * uy) / t.mm + 50, v = (-X * uy + Y * ux) / t.mm + 16; if (u < 2 || u > 94 || v < 2 || v > 30) continue; A.p.push(cropTip(px, t.ref.px, r.w, r.h, ini, ux, uy, t.mm)); A.py.push(u, v); }
      } else if (!p) { A.z.push(t.view(px, df)); A.zy.push(-1, -1, -1, -1, -1, -1); A.zt.push(-1, -1, -1, -1, -1, -1); }
      t.ref = t.makeRef(px);
    }
  }
  const plak = (L, n) => { const u = new Uint8Array(L.length * n); L.forEach((c, i) => u.set(c, i * n)); return u; };
  for (const [k, d] of [['z', plak(A.z, ZN * ZN * 6)], ['zy', new Float32Array(A.zy)], ['zt', new Float32Array(A.zt)], ['p', plak(A.p, CW * CH * 6)], ['py', new Float32Array(A.py)]]) await fetch(`/data/${naam}.${k}`, { method: 'POST', body: d });
  return [A.z.length, A.p.length];
}
