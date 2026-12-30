// Maakt oefenbeelden voor beide netwerken, met dezelfde voorbewerking als de app.
import { Wereld } from './wereld.js';
import { Tracker } from '../app/js/herkenning/pijlen-volgen.js';
import { polar } from '../app/js/spel/bord.js';
import { cropTip, boardToCell, CW, CH, ZN } from '../app/js/herkenning/netwerk.js';

/** Eén bord met een reeks worpen. Geeft uitsneden (x) en antwoorden (y) voor de zoeker en de punt; ZT = waar de flights zitten. */
export function maak(seed, reeksen, stand) {
  const W = new Wereld(seed, stand), ring = W.T.echt, { rnd, U, N, pick } = W.T, Z = [], ZY = [], ZT = [], P = [], PY = [];
  const t = new Tracker({ grab: W.grab, pts: W.pts, vw: W.width, vh: W.height }), r = t.reg;
  const pak = () => { W.beeld(); return t.take(); };
  const verschuif = s => { W.shift = [W.shift[0] + N() * s, W.shift[1] + N() * s]; W.rot += N() * s * .001; W.gain = Math.max(.7, Math.min(1.35, W.gain * (1 + N() * .03 * s))); W.warm = Math.max(-.06, Math.min(.06, W.warm + N() * .012 * s)); };
  const mens = () => ({ x: rnd() * W.width, y: W.height * U(.6, .95), b: U(60, 260), kant: rnd() < .5 ? -1 : 1, kleur: [U(10, 220), U(10, 200), U(10, 220)], huid: pick([[224, 172, 140], [120, 80, 60], [180, 130, 100]]), hand: rnd() < .7 ? [U(.1, .9) * W.width, U(.1, .8) * W.height] : null });
  for (let q = 0; q < reeksen; q++) {
    W.darts = []; W.kit(); W.shift = [0, 0]; W.rot = 0; W.shade = rnd() < .4 ? [U(0, W.width), U(0, W.height), U(200, 700), U(.08, .4)] : null; W.vast();
    let px = pak(); t.setEmpty(px);
    if (rnd() < .25) W.shade = rnd() < .5 ? null : [U(0, W.width), U(0, W.height), U(200, 700), U(.08, .4)];
    const dicht = rnd() < .6, basis = rnd() < .4 ? [0, -103] : polar(U(0, 360), Math.sqrt(rnd()) * 165), sp = U(ring ? 2 : 4, 24);
    for (let k = 0; k < 3;) {
      const m = Math.min(3 - k, rnd() < .15 ? 2 + (rnd() < .3) : 1), nieuw = [], soort = rnd(); verschuif(rnd() < .3 ? 1.6 : .4);
      if (soort < .1) W.person = mens(); // iemand voor het bord: niets aanwijzen
      else if (soort < .16 && W.darts.length) { W.darts.splice(rnd() * W.darts.length | 0, 1); if (rnd() < .6) W.gat([U(-160, 160), U(-160, 160), U(.6, 1.6), -1]); W.vast(); } // pijl eruit
      else {
        if (W.darts.length && rnd() < .3) { const o = pick(W.darts); o.tx += N() * .05; o.ty += N() * .05; }
        for (let i = 0; i < m; i++) { let p; do p = dicht ? [basis[0] + N() * sp, basis[1] + N() * sp] : polar(U(0, 360), Math.sqrt(rnd()) * 200); while (Math.hypot(...p) > 208); const d = W.pijl(...p); nieuw.push(d); W.darts.push(d); }
        W.vast();
      }
      px = t.align(pak()); t.noise(px, t.ref); const df = t.diff(px, t.ref), tips = [];
      for (const d of nieuw) {
        const e = W.P(d.x, d.y, 0), tp = [(e[0] - r.x0) * r.k, (e[1] - r.y0) * r.k]; if (tp[0] < 3 || tp[1] < 3 || tp[0] > r.w - 3 || tp[1] > r.h - 3) continue;
        const c = boardToCell(...t.toBoard(...tp), t.dir); if (c[0] < 1 || c[1] < 1 || c[0] > ZN - 2 || c[1] > ZN - 2) continue; 
        const z = W.ds.len * .85, q = W.P(d.x + d.tx * z, d.y + d.ty * z, z), s = boardToCell(...t.toBoard((q[0] - r.x0) * r.k, (q[1] - r.y0) * r.k), t.dir); tips.push([d, tp, c, s.every(v => v > 1 && v < ZN - 2) ? s : [-1, -1]]);
      }
      Z.push(t.view(px, df)); ZY.push(...[0, 1, 2].flatMap(i => tips[i] ? tips[i][2] : [-1, -1])); ZT.push(...[0, 1, 2].flatMap(i => tips[i] ? tips[i][3] : [-1, -1]));
      for (const [d, tp] of tips) for (let rep = 0; rep < 2; rep++) {
        const z = W.ds.len * .8, b = W.P(d.x + d.tx * z, d.y + d.ty * z, z), e = [(b[0] - r.x0) * r.k - tp[0], (b[1] - r.y0) * r.k - tp[1]], ang = Math.atan2(e[1], e[0]) + N() * (rnd() < .15 ? .25 : .06), ux = Math.cos(ang), uy = Math.sin(ang);
        const al = N() * (rnd() < .2 ? 12 : 4), ac = N() * (rnd() < .2 ? 5 : 2.5), ini = [tp[0] + (ux * al - uy * ac) * t.mm, tp[1] + (uy * al + ux * ac) * t.mm];
        const X = tp[0] - ini[0], Y = tp[1] - ini[1], u = (X * ux + Y * uy) / t.mm + 50, v = (-X * uy + Y * ux) / t.mm + 16; if (u < 2 || u > 94 || v < 2 || v > 30) continue;
        P.push(cropTip(px, t.ref.px, r.w, r.h, ini, ux, uy, t.mm)); PY.push(u, v);
      }
      if (W.person) { W.person = null; continue; }
      t.ref = t.makeRef(px); k += Math.max(1, nieuw.length);
    }
  }
  return { Z, ZY, ZT, P, PY };
}
/** Naam begint met 'mix'? Dan van elke 12 borden 5 vanaf Halo, 5 met een telefoon opzij en 2 met een andere hoek. */
const standVan = (naam, bord) => (naam.startsWith('mix') ? ['ring', 'zij', 'ring', 'zij', undefined, 'ring', 'zij', 'ring', 'zij', undefined, 'ring', 'zij'][bord % 12] : undefined);
export async function reeks(naam, van, tot, reeksen) {
  const A = { Z: [], ZY: [], ZT: [], P: [], PY: [] }; for (let s = van; s < tot; s++) { const m = maak(s, reeksen, standVan(naam, s));
     for (const k in A) for (const v of m[k]) A[k].push(v); }
  const plak = (L, n) => { const u = new Uint8Array(L.length * n); L.forEach((c, i) => u.set(c, i * n)); return u; };
  for (const [n, d] of [['z', plak(A.Z, ZN * ZN * 6)], ['zy', new Float32Array(A.ZY)], ['zt', new Float32Array(A.ZT)], ['p', plak(A.P, CW * CH * 6)], ['py', new Float32Array(A.PY)]]) await fetch(`/data/${naam}.${n}`, { method: 'POST', body: d });
  return [A.Z.length, A.P.length];
}
