// Vindt het bord in een camerabeeld aan het rood/groene patroon van de dubbel- en tripelring.
import { R, polar } from '../spel/bord.js';
import { ANCHORS, solveH, apply, pose } from './geometrie.js';
import { verfijn } from './bord-stand.js';

const blur = (src, w, h, r) => {
  if (r < 1) return src;
  const n = 2 * r + 1, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
  }
  return out;
};

// Meetpunten met de verwachte kleur: +1 rood, -1 groen, 0 kleurloos.
const makeSamples = (angles, on, off) => {
  const s = [];
  for (let i = 0; i < 20; i++) for (const da of angles) {
    for (const r of on) s.push([...polar(i * 18 + da, r), i % 2 ? -1 : 1]);
    for (const r of off) s.push([...polar(i * 18 + da, r), 0]);
  }
  for (let a = 0; a < 360; a += 30) s.push([...polar(a, 3), 1], [...polar(a, 11), -1], [...polar(a, 22), 0]);
  return s;
};
const SAMPLES = makeSamples([-6, -2, 2, 6], [164, 168, 101, 105], [157, 175, 94, 112]);
// Fijnstelling: ook vlak naast de randen meten, zodat een verschuiving van een halve pixel al telt.
const FINE = makeSamples([-7.9, -3, 3, 7.9], [162.9, 166, 169.1, 99.9, 103, 106.1], [156, 160.3, 171.7, 176, 93, 97.3, 108.7, 113]);

function fit(map, w, h, pts, set = SAMPLES) {
  const H = solveH(ANCHORS, pts);
  let s = 0;
  for (const [x, y, c] of set) {
    const q = H[6] * x + H[7] * y + 1;
    if (q <= .05) return -9;
    const fu = (H[0] * x + H[1] * y + H[2]) / q - .5, fv = (H[3] * x + H[4] * y + H[5]) / q - .5, u = Math.floor(fu), v = Math.floor(fv);
    if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) { s -= .02; continue; }
    const a = fu - u, b = fv - v, i = v * w + u;
    const k = (map[i] * (1 - a) + map[i + 1] * a) * (1 - b) + (map[i + w] * (1 - a) + map[i + w + 1] * a) * b;
    s += c ? k * c : -Math.abs(k) * .5;
  }
  return s / set.length;
}

const STAPPEN = (() => {
  const m = [];
  for (let i = 0; i < 8; i++) m.push(Array.from({ length: 8 }, (_, k) => +(k === i)));
  const f = fn => m.push(ANCHORS.flatMap(([x, y]) => fn(x / R.dOut, y / R.dOut)));
  f(() => [1, 0]); f(() => [0, 1]); f((x, y) => [x, y]); f((x, y) => [-y, x]); f((x, y) => [x, -y]); f((x, y) => [y, x]);
  f((x, y) => [x * x, x * y]); f((x, y) => [x * y, y * y]);
  return m;
})();

function climb(map, w, h, pts, step, end, set) {
  let p = pts.flat(), best = fit(map, w, h, pts, set);
  const un = q => [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]];
  while (step > end) {
    let better = false;
    for (const m of STAPPEN) for (const sg of [step, -step]) {
      const q = p.map((v, i) => v + m[i] * sg), s = fit(map, w, h, un(q), set);
      if (s > best + 1e-6) { best = s; p = q; better = true; }
    }
    if (!better) step *= .6;
  }
  return { pts: un(p), score: best };
}

/**
 * Ellipsen die door de buitenkant van de gekleurde vlakken lopen. Een houten vloer of een logo doet niet mee,
 * want RANSAC houdt alleen punten over die samen op een ellips liggen. Ook goed als het bord deels buiten beeld valt.
 */
function ellipsen(map, w, h) {
  const uit = []; let sd = 5; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  for (const [groen, thr] of [[1, .12], [1, .2], [0, .2]]) {
    const px = [], T = (x, y) => groen ? -map[y * w + x] > thr : Math.abs(map[y * w + x]) > thr;
    for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) if (T(x, y)) px.push([x, y]);
    if (px.length < 40) continue;
    const med = i => px.map(p => p[i]).sort((p, q) => p - q)[px.length >> 1], mx = med(0), my = med(1), S = Math.max(w, h);
    // per richting de overgangen van kleur naar niets, van buiten naar binnen
    const P = []; for (let g = 0; g < 360; g += 2) { const c = Math.cos(g / 57.296), s = Math.sin(g / 57.296); let n = 0, vorig = false; for (let r = S; r > 6 && n < 3; r--) { const x = Math.round(mx + c * r), y = Math.round(my + s * r); if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) { vorig = true; continue; } const nu = T(x, y); if (nu && !vorig) { P.push([(x - mx) / S, (y - my) / S, g]); n++; } vorig = nu; } }
    if (P.length < 25) continue; const top = [];
    for (let it = 0; it < 1500; it++) {
      const A = Array.from({ length: 5 }, () => { const [x, y] = P[rnd() * P.length | 0]; return [x * x, x * y, y * y, x, y, 1]; }); let ok = true; // a x2 + b xy + c y2 + d x + e y = 1
      for (let c = 0; c < 5 && ok; c++) { let p = c; for (let r = c + 1; r < 5; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-9) { ok = false; break; } [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < 5; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 6; k++) A[r][k] -= f * A[c][k]; } }
      if (!ok) continue; const [a, b, c, d, e] = A.map((q, i) => q[5] / q[i]), det = 4 * a * c - b * b; if (det <= 0) continue;
      const cx = (b * e - 2 * c * d) / det, cy = (b * d - 2 * a * e) / det, k = 1 + a * cx * cx + b * cx * cy + c * cy * cy; if (a / k <= 0) continue;
      const E = [a / k, b / k / 2, c / k], l1 = (E[0] + E[2]) / 2, l2 = Math.hypot((E[0] - E[2]) / 2, E[1]), lang = 1 / Math.sqrt(Math.max(1e-9, l1 - l2)), kort = 1 / Math.sqrt(l1 + l2); if (lang > .8 || kort < .06 || kort / lang < .3) continue;
      const vak = new Set(); for (const [x, y, g] of P) { const X = x - cx, Y = y - cy, q = Math.sqrt(E[0] * X * X + 2 * E[1] * X * Y + E[2] * Y * Y); if (Math.abs(q - 1) * kort < .006) vak.add(g); }
      top.push({ n: vak.size, cx, cy, E, kort, lang });
    }
    top.sort((p, q) => q.n - p.n); let n = 0;
    for (const t of top) { if (n > 3) break; if (uit.some(o => Math.hypot(o.cx - t.cx * S - mx, o.cy - t.cy * S - my) < .03 * S && Math.abs(o.kort / S / t.kort - 1) < .08)) continue; n++; uit.push({ cx: t.cx * S + mx, cy: t.cy * S + my, E: t.E.map(v => v / S / S), kort: t.kort * S }); }
  }
  // van ellips naar de matrix die een cirkel met straal 1 erop legt (wortel van de omgekeerde)
  return uit.map(({ cx, cy, E: [a, b, c] }) => { const D = a * c - b * b, A = c / D, B = -b / D, C = a / D, q = Math.sqrt(A * C - B * B), t = Math.sqrt(A + C + 2 * q); return [cx, cy, (A + q) / t, B / t, (C + q) / t]; });
}

function chroma(img) {
  const { data, width: w, height: h } = img, c = new Float32Array(w * h);
  for (let i = 0, j = 0; i < c.length; i++, j += 4) {
    const r = data[j], g = data[j + 1], b = data[j + 2], m = Math.max(r, g, b);
    let k = (r - g) / (m + 40);
    if (k > 0 && b > r) k = 0;
    c[i] = Math.max(-.45, Math.min(.45, k));
  }
  return c;
}

/**
 * Zoekt het bord in een beeld (ongeveer 640 px breed is genoeg).
 * start: optionele ijkpunten om vanaf te verfijnen.
 * bol: de lens kan bol zijn (camera aan de ring); een telefoon trekt het beeld zelf al recht.
 * Geeft { pts, quality 0..1 } in pixels van dit beeld, en na verfijnen ook { f, lens } (f als deel van de lange zijde).
 */
export function calibrate(img, start, bol = false) {
  const { width: w, height: h } = img, c = chroma(img), S = Math.min(w, h);
  const maps = [Math.round(S / 70), Math.round(S / 160), 1].map(r => blur(c, w, h, r));
  const run = pts => {
    let r = climb(maps[0], w, h, pts, S * .03, S * .006);
    r = climb(maps[1], w, h, r.pts, S * .01, S * .003);
    r = climb(maps[2], w, h, r.pts, S * .004, .3);
    return climb(maps[2], w, h, r.pts, .6, .05, FINE);
  };
  const quality = pts => {
    const H = solveH(ANCHORS, pts); let ok = 0, n = 0, uit = 0;
    for (const [x, y, k] of SAMPLES) if (k) {
      const [u, v] = apply(H, x, y).map(Math.round); n++;
      if (u < 0 || v < 0 || u >= w || v >= h) uit++; else if (maps[2][v * w + u] * k > .03) ok++;
    }
    return uit > n * .35 ? 0 : ok / (n - uit); // wat buiten beeld valt telt niet mee, zolang het meeste te zien is
  };
  if (start) {
    let r = climb(maps[1], w, h, start, S * .012, S * .003); r = climb(maps[2], w, h, r.pts, S * .004, .3);
    r = climb(maps[2], w, h, r.pts, .6, .05, FINE); const p = verfijn(maps[2], w, h, r.pts, bol); // nu precies, met alle kruisingen
    if (p && (p.stand.soort !== 'recht' || quality(p.pts) >= quality(r.pts) - .03)) return { ...r, ruw: r.pts, pts: p.pts, quality: p.stand.soort === 'recht' ? quality(p.pts) : 1 - p.fout / (.01 * Math.max(w, h)), f: p.stand.f, lens: p.stand, aantal: p.aantal, fout: p.fout };
    return { ...r, quality: quality(r.pts) };
  }

  // Startschattingen: ellips door de groene (en rode) vlakken + het midden van het beeld.
  const E2 = (2656 * 27578 + 1648 * 10625 + 253 * 126) / 4557, starts = [];
  for (const thr of [-.14, -.22, 0]) {
    const px = [];
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const k = maps[2][y * w + x];
      if (thr ? k < thr : Math.abs(k) > .2) px.push([x, y]);
    }
    if (px.length < 60) continue;
    let mx = 0, my = 0, a = 0, b = 0, d = 0, keep = px;
    const med = i => px.map(p => p[i]).sort((p, q) => p - q)[px.length >> 1];
    mx = med(0); my = med(1);
    for (let it = 0; it < 12; it++) {
      if (keep.length < 40) break;
      if (it) { mx = keep.reduce((s, p) => s + p[0], 0) / keep.length; my = keep.reduce((s, p) => s + p[1], 0) / keep.length; }
      a = b = d = 0;
      for (const [x, y] of keep) { a += (x - mx) ** 2; b += (x - mx) * (y - my); d += (y - my) ** 2; }
      a /= keep.length; b /= keep.length; d /= keep.length;
      const det = a * d - b * b + 1e-9, lim = 1.3 * 170 * 170 / (E2 / 2);
      keep = px.filter(([x, y]) => (d * (x - mx) ** 2 - 2 * b * (x - mx) * (y - my) + a * (y - my) ** 2) / det < lim);
    }
    const q = Math.sqrt(Math.max(1e-6, a * d - b * b)), t = Math.sqrt(a + d + 2 * q), k = 1 / t / Math.sqrt(E2 / 2);
    starts.push([mx, my, (a + q) * k, b * k, (d + q) * k]);
  }
  starts.push([w / 2, h / 2, S * .4 / 170, 0, S * .4 / 170]);
  let best = null, rough = [];
  // Eerst duizenden standen snel scoren (draai, schaal, perspectief), dan alleen de beste verfijnen.
  for (const [mx, my, a, b, d] of starts) for (const sc of [.8, .9, 1, 1.1, 1.22]) for (let rot = -24; rot <= 24; rot += 6)
    for (const px of [-.3, -.15, 0, .15, .3]) for (const py of [-.3, -.15, 0, .15, .3]) {
      const pts = [-9, 81, 171, 261].map(g => {
        const [ax, ay] = polar(g + rot, 170 * sc), dx = a * ax + b * ay, dy = b * ax + d * ay, q = 1 + (px * ax + py * ay) / 170;
        return [mx + dx / q, my + dy / q];
      });
      rough.push({ pts, score: fit(maps[0], w, h, pts) });
    }
  // Vanaf een ellips: elke stand die de dubbelring (of tripelring) precies op die ellips legt, met de bull op een andere plek.
  const ring = [];
  for (const [mx, my, a, b, d] of ellipsen(maps[2], w, h)) for (const R1 of [170, 107]) for (let bx = -.4; bx < .45; bx += .1) for (let by = -.4; by < .45; by += .1) {
    const B2 = bx * bx + by * by; if (B2 > .2) continue; const q = Math.sqrt(1 - B2);
    for (let rot = -18; rot < 18; rot += 6) {
      const pts = [-9, 81, 171, 261].map(g => { // schuift de bull naar (bx, by) en houdt de cirkel een cirkel
        const [x, y] = polar(g + rot, 170 / R1), p = x * bx + y * by, n = 1 + p, k = B2 > 1e-9 ? p * (1 - q) / B2 : 0, X = (x * q + bx * k + bx) / n, Y = (y * q + by * k + by) / n;
        return [mx + a * X + b * Y, my + b * X + d * Y];
      });
      ring.push({ pts, score: fit(maps[0], w, h, pts) });
    }
  }
  ring.sort((p, q) => q.score - p.score);
  rough.sort((p, q) => q.score - p.score);
  rough = [...rough.slice(0, 40), ...ring.slice(0, 40)].map(r => climb(maps[0], w, h, r.pts, S * .02, S * .006));
  rough.sort((p, q) => q.score - p.score);
  for (const r of rough.slice(0, 10)) { const q = run(r.pts); if (!best || q.score > best.score) best = q; }

  // Het kleurpatroon herhaalt elke 36 graden: kies de stand waarbij de camera het meest waterpas hangt.
  let pick = null;
  for (let k = -2; k <= 2; k++) {
    const pts = rotatePts(best.pts, k);
    const roll = Math.abs(pose(solveH(ANCHORS, pts), w, h).roll);
    if (!pick || roll < pick.roll) pick = { pts, roll };
  }
  return { pts: pick.pts, score: best.score, quality: quality(pick.pts) };
}

/** Schuif het cijferpatroon n vakparen door (als het patroon goed ligt maar de 20 niet boven staat). */
export const rotatePts = (pts, n) => { const H = solveH(ANCHORS, pts); return [-9, 81, 171, 261].map(g => apply(H, ...polar(g + 36 * n, 170))); };
