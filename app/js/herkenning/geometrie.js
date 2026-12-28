// Van camerabeeld naar bord en terug: waar ligt een punt van het bord in het beeld, en hoe staat de camera?
import { R, polar } from '../spel/bord.js';

/** De vier ijkpunten: waar de draad de buitenrand van de dubbelring raakt (5/20, 13/6, 17/3, 8/11). */
export const ANCHORS = [-9, 81, 171, 261].map(a => polar(a, R.dOut));

export function solveH(src, dst) {
  const m = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    const d = m[c][c] || 1e-12;
    for (let r = 0; r < 8; r++) if (r !== c) {
      const f = m[r][c] / d;
      if (f) for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  return [...m.map((r, i) => r[8] / (r[i] || 1e-12)), 1];
}
export const apply = (h, x, y) => {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
};
export function inv(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
}

/** Camerastand uit de homografie; vast = brandpunt in pixels als dat al bekend is: geeft project(x,y,z) met z = mm uit het bord richting de werper. */
export function pose(H, w, h, vast) {
  const cx = w / 2, cy = h / 2, M = Math.max(w, h);
  const g = H.slice();
  for (let k = 0; k < 3; k++) { g[k] -= cx * H[6 + k]; g[3 + k] -= cy * H[6 + k]; }
  const a1 = g[0] * g[1] + g[3] * g[4], b1 = g[6] * g[7];
  const a2 = g[0] ** 2 + g[3] ** 2 - g[1] ** 2 - g[4] ** 2, b2 = g[6] ** 2 - g[7] ** 2;
  const u = -(a1 * b1 + a2 * b2) / (a1 * a1 + a2 * a2 + 1e-30);
  let f = u > 0 ? Math.sqrt(1 / u) : M * .85;
  f = vast || Math.min(M * 2.2, Math.max(M * .3, f)); // een brede lens zit rond M * .42
  let r1 = [g[0] / f, g[3] / f, g[6]], r2 = [g[1] / f, g[4] / f, g[7]], t = [g[2] / f, g[5] / f, g[8]];
  const n = (Math.hypot(...r1) + Math.hypot(...r2)) / 2 * Math.sign(t[2]);
  r1 = r1.map(v => v / n); r2 = r2.map(v => v / n); t = t.map(v => v / n);
  let r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  if (r3[0] * t[0] + r3[1] * t[1] + r3[2] * t[2] > 0) r3 = r3.map(v => -v);
  const T = Math.hypot(...t);
  const cos = -(r3[0] * t[0] + r3[1] * t[1] + r3[2] * t[2]) / T;
  return {
    f, stand: { R: [0, 1, 2].flatMap(i => [r1[i], r2[i], r3[i]]), t },
    angle: Math.acos(Math.min(1, Math.max(-1, cos))) * 180 / Math.PI,
    roll: Math.atan2(-r2[0], r2[1]) * 180 / Math.PI, // 0 = camera waterpas
    project(x, y, z) {
      const X = r1[0] * x + r2[0] * y + r3[0] * z + t[0], Y = r1[1] * x + r2[1] * y + r3[1] * z + t[1], Z = r1[2] * x + r2[2] * y + r3[2] * z + t[2];
      return [f * X / Z + cx, f * Y / Z + cy];
    },
    /** Homografie van het vlak op hoogte z voor het bord. */
    planeH: z => [0, 1, 2].flatMap(i => {
      const c = [r1[i], r2[i], r3[i] * z + t[i]];
      return i < 2 ? c.map((v, k) => v * f + (i ? cy : cx) * [r1[2], r2[2], r3[2] * z + t[2]][k]) : c;
    }),
  };
}

/**
 * Elk merk bord heeft net iets andere ringen. ringen = hoeveel mm de binnen- en buitenkant van de tripel- en dubbelring afwijken.
 * Schuift een punt zo dat het bij de standaardmaten in hetzelfde vak valt.
 */
export function opMaat(x, y, ringen) {
  const r = Math.hypot(x, y); if (!ringen || r < R.outer) return [x, y];
  const st = [R.outer, R.tIn, R.tOut, R.dIn, R.dOut], ec = st.map((v, i) => i ? v + ringen[i - 1] : v); let i = 0; while (i < 4 && r > ec[i + 1]) i++;
  const q = i > 3 ? r - ringen[3] : st[i] + (r - ec[i]) / (ec[i + 1] - ec[i]) * (st[i + 1] - st[i]); return [x / r * q, y / r * q];
}
