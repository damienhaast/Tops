// Bepaalt de stand van de camera precies: meet alle kruisingen van draden en ringen, gooit uitschieters weg
// en verfijnt daarna draaiing, plek, brandpunt, bolling en de stralen van de ringen samen (Levenberg-Marquardt).
// Die stralen horen erbij omdat elk merk bord net andere ringen heeft; ervan uitgaan dat ze kloppen geeft een scheve stand.
import { polar } from '../spel/bord.js';
import { ANCHORS, solveH, apply, pose } from './geometrie.js';
import { buig } from './lens.js';

const RINGEN = [[99, 103, -1], [107, 103, 1], [162, 166, -1], [170, 166, 1]]; // straal, midden van die ring, kant waar de ring ophoudt

/** Alle kruisingen die in beeld te vinden zijn: [x, y op het bord, u, v in het beeld]. map: rood +, groen -. */
export function kruisingen(map, w, h, naar) {
  const at = (r, g) => { const [u, v] = naar(...polar(g, r)), x = u - .5, y = v - .5, a = x | 0, b = y | 0; if (!(x >= 0 && y >= 0) || a >= w - 1 || b >= h - 1) return NaN; const f = x - a, q = y - b, i = b * w + a; return (map[i] * (1 - f) + map[i + 1] * f) * (1 - q) + (map[i + w] * (1 - f) + map[i + w + 1] * f) * q; };
  // sprong in een reeks metingen om de halve millimeter: waar is het verschil tussen links en rechts het grootst?
  const sprong = p => {
    let m = 0, best = -1; const s = [];
    for (let i = 6; i < p.length - 6; i++) { let l = 0, r = 0; for (let k = 1; k <= 5; k++) { l += p[i - k]; r += p[i + k]; } s[i] = (l - r) / 5; if (s[i] > m) { m = s[i]; best = i; } }
    if (!(m > .09) || !(s[best - 1] > 0) || !(s[best + 1] > 0)) return null;
    return (best + (s[best - 1] - s[best + 1]) / 2 / (s[best - 1] + s[best + 1] - 2 * m || -1e-9) - (p.length - 1) / 2) / 2;
  };
  const N = 25, uit = [];
  for (let i = 0; i < 20; i++) {
    const g = i * 18 + 9, kleur = i % 2 ? -1 : 1, zij = {}; // links van deze draad ligt vak i
    for (const m of [103, 166]) { const p = []; for (let k = 0; k < N; k++) { let s = 0; for (const o of [-2, 0, 2]) s += at(m + o, g + (k - 12) / 2 / m * 57.296); p.push(s / 3 * kleur); } zij[m] = sprong(p); }
    for (const [r, m, kant] of RINGEN) {
      if (zij[m] === null) continue; const p = [];
      for (let k = 0; k < N; k++) { let s = 0; for (const o of [-9, -6, -3.5, 3.5, 6, 9]) s += at(r + (k - 12) / 2 * kant, g + o / r * 57.296) * (o < 0 ? kleur : -kleur); p.push(s / 6); }
      const d = sprong(p); if (d === null) continue;
      uit.push([...polar(g, r), ...naar(...polar(g + zij[m] / m * 57.296, r + d * kant)), RINGEN.findIndex(q => q[0] === r)]);
    }
  }
  return uit.filter(q => q.every(Number.isFinite));
}

/** Homografie waar de meeste kruisingen bij passen. Geeft de kruisingen die meedoen. */
function ransac(K, lim) {
  let sd = 11, best = []; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  for (let it = 0; it < 300; it++) {
    const s = new Set(); while (s.size < 4) s.add(rnd() * K.length | 0); const q = [...s].map(i => K[i]), H = solveH(q.map(p => [p[0], p[1]]), q.map(p => [p[2], p[3]]));
    const goed = K.filter(p => { const [u, v] = apply(H, p[0], p[1]); return Math.hypot(u - p[2], v - p[3]) < lim; }); if (goed.length > best.length) best = goed;
  }
  return best;
}

const draai = ([a, b, c]) => { const t = Math.hypot(a, b, c); if (t < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; const x = a / t, y = b / t, z = c / t, s = Math.sin(t), q = Math.cos(t), k = 1 - q; return [q + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, q + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, q + z * z * k]; };
const maal = (A, B) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]));

/** Maakt de drie assen precies haaks en even lang. */
const haaks = r => {
  let a = [r[0], r[3], r[6]], b = [r[1], r[4], r[7]]; const c = [r[2], r[5], r[8]], n = v => { const l = Math.hypot(...v); return v.map(q => q / l); }, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  a = n(a); b = n(b.map((v, i) => v - dot(a, b) * a[i])); let d = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; if (dot(d, c) < 0) d = d.map(v => -v);
  return [0, 1, 2].flatMap(i => [a[i], b[i], d[i]]);
};

/** Verfijnt een stand { R, t, f, k1, k2, soort }. Alles in eenheden van de lange zijde M. */
function lm(K, w, h, start, soort) {
  const M = Math.max(w, h), nl = soort === 'recht' ? 0 : 2, vrij = 11 + nl; let S = { ringen: [0, 0, 0, 0], ...start, R: haaks(start.R), soort, k1: start.soort === soort ? start.k1 : 0, k2: start.soort === soort ? start.k2 : 0 };
  const zet = (s, d) => ({ soort, R: maal(draai(d), s.R), t: [s.t[0] + d[3] * 100, s.t[1] + d[4] * 100, s.t[2] + d[5] * 100], f: s.f * Math.exp(d[6]), ringen: s.ringen.map((v, i) => v + d[7 + i]), k1: s.k1 + (d[11] || 0), k2: s.k2 + (d[12] || 0) });
  const rest = s => { const r = []; for (const p of K) { const q = projectie(s, w, h, ...ring(s, p)); r.push(q[0] - p[2], q[1] - p[3]); } r.push(...s.ringen.map(v => v * .8), s.k1 * 1, s.k2 * 8, Math.min(0, s.f - .3) * 400, Math.max(0, s.f - 2.2) * 400); return r; };
  const c2 = (1.2 * M / 1280) ** 2, som = r => { let s = 0; for (let i = 0; i < K.length; i++) { const e = r[i * 2] ** 2 + r[i * 2 + 1] ** 2; s += c2 * Math.log(1 + e / c2); } for (let i = K.length * 2; i < r.length; i++) s += r[i] ** 2; return s; };
  let r = rest(S), E = som(r), la = 1e-3;
  for (let it = 0; it < 60; it++) {
    const J = []; for (let k = 0; k < vrij; k++) { const d = Array(13).fill(0), e = 1e-5; d[k] = e; const q = rest(zet(S, d)); J.push(q.map((v, i) => (v - r[i]) / e)); }
    const W = r.map((_, i) => i < K.length * 2 ? 1 / (1 + (r[i & ~1] ** 2 + r[i | 1] ** 2) / c2) : 1), A = J.map((a, i) => [...J.map((b, j) => { if (j < i) return 0; let s = 0; for (let q = 0; q < r.length; q++) s += W[q] * a[q] * b[q]; return s; }), -a.reduce((s, v, q) => s + W[q] * v * r[q], 0)]);
    for (let i = 0; i < vrij; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
    let beter = false;
    for (let poging = 0; poging < 6 && !beter; poging++) {
      const B = A.map((a, i) => a.map((v, j) => i === j ? v * (1 + la) + 1e-9 : v));
      for (let c = 0; c < vrij; c++) for (let i = 0; i < vrij; i++) if (i !== c) { const f = B[i][c] / B[c][c]; if (f) for (let j = c; j <= vrij; j++) B[i][j] -= f * B[c][j]; }
      const d = B.map((b, i) => b[vrij] / b[i]), n = zet(S, d), q = rest(n), e = som(q);
      if (e < E) { beter = true; const klein = E - e < 1e-7 * E; S = n; r = q; E = e; la = Math.max(1e-9, la * .2); if (klein) it = 99; } else la *= 8;
    }
    if (!beter) break;
  }
  const fout = K.map((_, i) => Math.hypot(r[i * 2], r[i * 2 + 1])); return { ...S, E, fout };
}
/** Kruising op de geschatte ring in plaats van op de standaardmaat. */
const ring = (s, p) => { const k = 1 + s.ringen[p[4]] / RINGEN[p[4]][0]; return [p[0] * k, p[1] * k]; };
/** Waar komt een punt op het bord in het (bolle) beeld? */
export function projectie(s, w, h, x, y, z = 0) {
  const { R: r, t } = s, M = Math.max(w, h), Z = r[6] * x + r[7] * y + r[8] * z + t[2], q = buig(s, (r[0] * x + r[1] * y + r[2] * z + t[0]) / Z, (r[3] * x + r[4] * y + r[5] * z + t[1]) / Z);
  return [q[0] * s.f * M + w / 2, q[1] * s.f * M + h / 2];
}

/** Beste stand bij deze kruisingen [x, y, u, v, ring], met of zonder bolling. */
export function pas(K, w, h, H, bol, vorige) {
  const M = Math.max(w, h), starts = vorige ? [vorige] : [null, .45, .65, .9, 1.3].map(f => { const P = pose(H, w, h, f ? f * M : 0); return { ...P.stand, f: P.f / M, soort: 'recht', k1: 0, k2: 0 }; });
  const kies = soort => { let b = null; for (const s of starts) { const q = lm(K, w, h, s, soort); if (!b || q.E < b.E) b = q; } return b; };
  let best = kies('recht'); if (bol) for (const s of ['bol', 'visoog']) { const q = kies(s); if (q.E < best.E * (best.soort === 'recht' ? .8 : 1)) best = q; }
  return best;
}

/**
 * Van vier ruwe ijkpunten naar de precieze stand. bol: mag de lens bol zijn? Zo niet, dan blijft het beeld zoals het is.
 * Geeft { stand, pts, fout (px), aantal } of null als er te weinig kruisingen te zien zijn.
 */
export function verfijn(map, w, h, pts, bol = false) {
  const M = Math.max(w, h), H = solveH(ANCHORS, pts); let naar = (x, y) => apply(H, x, y), best = null, K = [];
  for (let ronde = 0; ronde < 4; ronde++) {
    K = kruisingen(map, w, h, naar); if (K.length < 20) return null;
    if (!ronde || !best) K = ransac(K, (bol ? .012 : .005) * M); else { const m = [...K.map(p => { const q = projectie(best, w, h, ...ring(best, p)); return Math.hypot(q[0] - p[2], q[1] - p[3]); })].sort((a, b) => a - b)[K.length >> 1], lim = Math.max(.6 * M / 1280, m * 3.5); K = K.filter(p => { const q = projectie(best, w, h, ...ring(best, p)); return Math.hypot(q[0] - p[2], q[1] - p[3]) < lim; }); }
    if (K.length < 16) return null;
    best = pas(K, w, h, H, bol, best);
    const s = best; naar = (x, y) => projectie(s, w, h, x, y);
  }
  const fout = Math.sqrt(best.fout.reduce((s, v) => s + v * v, 0) / best.fout.length); if (!(fout < .003 * M)) return null;
  return { stand: best, pts: ANCHORS.map(p => projectie(best, w, h, ...p)), fout, aantal: K.length };
}
