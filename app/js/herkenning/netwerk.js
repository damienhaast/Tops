// Twee kleine neurale netwerken, getraind op nagespeelde worpen (zie README).
//   Zoeker: kijkt naar het hele bord, nu en net voor de worp, en wijst aan waar nieuwe pijlen zitten.
//   Punt:   kijkt van dichtbij naar één pijl en legt de punt precies vast (kaart van 48 x 16 vakjes van 2 mm).
export const ZN = 144; const ZC = 3; // het hele bord als ${ZN} x ${ZN} vakjes van 3 mm
/**
 * Bord recht van voren, gedraaid zodat elke pijl vanaf zijn punt naar rechts wijst.
 * at(x, y) geeft de plek in het beeld van een punt op het bord; dir = kant waar de pijlen heen wijzen; k(i) = lichtcorrectie per pixel.
 */
export function cropBoard(now, before, w, h, at, dir, k) {
  const out = new Uint8Array(ZN * ZN * 6), [c, s] = dir, sum = new Float32Array(6);
  for (let v = 0; v < ZN; v++) for (let u = 0; u < ZN; u++) {
    sum.fill(0); let n = 0;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const X = (u + .5 + a / 3 - ZN / 2) * ZC, Y = (v + .5 + b / 3 - ZN / 2) * ZC, p = at(X * c - Y * s, X * s + Y * c), x = p[0] | 0, y = p[1] | 0;
      if (p[0] < 0 || p[1] < 0 || x >= w || y >= h) continue;
      const i = y * w + x, g = k(i, x, y); n++; for (let q = 0; q < 3; q++) { sum[q] += Math.min(255, now[i * 3 + q] / g[q]); sum[q + 3] += before[i * 3 + q]; }
    }
    if (n) for (let q = 0, o = (v * ZN + u) * 6; q < 6; q++) out[o + q] = sum[q] / n;
  }
  return out;
}
/** Vakje van de kaart (mag een breuk zijn) naar millimeters op het bord en terug. */
export const cellToBoard = (u, v, [c, s]) => { const X = (u + .5 - ZN / 2) * ZC, Y = (v + .5 - ZN / 2) * ZC; return [X * c - Y * s, X * s + Y * c]; };
export const boardToCell = (x, y, [c, s]) => [(x * c + y * s) / ZC + ZN / 2 - .5, (-x * s + y * c) / ZC + ZN / 2 - .5];

export const CW = 96, CH = 32; const AHEAD = 50; // uitsnede in mm; AHEAD = stuk voorbij de geschatte punt

/** Uitsnede met de as van de pijl horizontaal. dir (ux, uy) wijst van de punt naar de flight. */
export function cropTip(now, before, w, h, tip, ux, uy, mm) {
  const out = new Uint8Array(CW * CH * 6);
  for (let v = 0; v < CH; v++) for (let u = 0; u < CW; u++) {
    const s = (u + .5 - AHEAD) * mm, q = (v + .5 - CH / 2) * mm;
    const X = Math.min(w - 1.01, Math.max(0, tip[0] + ux * s - uy * q)), Y = Math.min(h - 1.01, Math.max(0, tip[1] + uy * s + ux * q));
    const x = X | 0, y = Y | 0, a = X - x, b = Y - y, i = (y * w + x) * 3, o = (v * CW + u) * 6, r = w * 3;
    for (let c = 0; c < 3; c++) {
      const f = p => (p[i + c] * (1 - a) + p[i + c + 3] * a) * (1 - b) + (p[i + c + r] * (1 - a) + p[i + c + r + 3] * a) * b;
      out[o + c] = f(now); out[o + 3 + c] = f(before);
    }
  }
  return out;
}
/** Plek (px) van het midden van uitvoervakje (gx, gy), beide mogen breuken zijn. */
export const cellToPix = (gx, gy, tip, ux, uy, mm) => { const s = (gx * 2 + 1 - AHEAD) * mm, q = (gy * 2 + 1 - CH / 2) * mm; return [tip[0] + ux * s - uy * q, tip[1] + uy * s + ux * q]; };

/* ---------- netwerk draaien ---------- */
// [in, uit, stap, verwijding]; alle filters zijn 3 x 3
export const SPEC_PUNT = [[6, 16, 1, 1], [16, 24, 2, 1], [24, 32, 1, 1], [32, 32, 1, 2], [32, 32, 1, 4], [32, 32, 1, 8], [32, 32, 1, 1], [32, 1, 1, 1]];
export const SPEC_ZOEK = [[6, 16, 2, 1], [16, 24, 1, 1], [24, 32, 2, 1], [32, 32, 1, 1], [32, 32, 1, 2], [32, 32, 1, 4], [32, 32, 1, 8], [32, 32, 1, 1], [32, 16, 1, 1]];
// Zoeker die behalve de punt ook de flight aanwijst (pijl als houding), en een grotere zoeker.
export const SPEC_POSE = [...SPEC_ZOEK.slice(0, -1), [32, 32, 1, 1]];
export const SPEC_GROOT = [[6, 24, 2, 1], [24, 40, 1, 1], [40, 56, 2, 1], [56, 56, 1, 1], [56, 56, 1, 2], [56, 56, 1, 4], [56, 56, 1, 8], [56, 56, 1, 1], [56, 16, 1, 1]];
/** Voert werk met pauzes in een keer uit. */
export const afmaken = g => { let r; while (!(r = g.next()).done); return r.value; };
export class Net {
  /** b64: gewichten als 16-bits floats, eerst alle filters van een laag en dan de drempels. */
  constructor(b64, spec, w, h) {
    Object.assign(this, { spec, w, h });
    const s = atob(b64), u = new Uint16Array(s.length / 2); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8;
    const f = v => { const e = v >> 10 & 31, m = v & 1023, g = v & 32768 ? -1 : 1; return e ? g * 2 ** (e - 15) * (1 + m / 1024) : g * 2 ** -14 * (m / 1024); };
    let o = 0; this.layers = spec.map(([a, b]) => { const n = 9 * a * b, w = Float32Array.from(u.subarray(o, o + n), f), bias = Float32Array.from(u.subarray(o + n, o + n + b), f); o += n + b; return { w, bias }; });
  }
  /** Kanaal 1-3: het beeld nu, 4-6: het verschil met net voor de worp. */
  getallen(crop) {
    return Float32Array.from(crop, (v, i) => i % 6 < 3 ? (v - 128) / 64 : (crop[i - 3] - v) / 32);
  }
  /**
   * Ruwe uitvoer van de laatste laag, met een pauze na elke laag.
   * Staat het netwerk op de videochip (gpu.js), dan geeft de pauze een belofte: ga pas verder als die klaar is.
   */
  *lagen(crop) {
    let x = this.getallen(crop);
    if (this.chip) {
      let uit = null;
      yield this.chip.reken(x).then(r => { uit = r; }, () => { this.chip = null; });
      if (uit) return uit;
    }
    let W = this.w, H = this.h; const SPEC = this.spec;
    for (let n = 0; n < SPEC.length; n++) {
      const [a, b, s, d] = SPEC[n];
      const { w, bias } = this.layers[n], w2 = W / s, h2 = H / s, y = new Float32Array(w2 * h2 * b), pad = s === 1 ? d : 0, acc = new Float32Array(b), end = n === SPEC.length - 1;
      for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) {
        acc.set(bias);
        for (let q = 0; q < 3; q++) { const Y = j * s + q * d - pad; if (Y < 0 || Y >= H) continue;
          for (let p = 0; p < 3; p++) { const X = i * s + p * d - pad; if (X < 0 || X >= W) continue;
            const at = (Y * W + X) * a, k = (q * 3 + p) * a * b;
            let c = 0, z = k; // vier kanalen tegelijk, dat scheelt de helft van de tijd
            for (; c + 3 < a; c += 4, z += 4 * b) { const v0 = x[at + c], v1 = x[at + c + 1], v2 = x[at + c + 2], v3 = x[at + c + 3]; if (v0 === 0 && v1 === 0 && v2 === 0 && v3 === 0) continue; const z1 = z + b, z2 = z1 + b, z3 = z2 + b; for (let e = 0; e < b; e++) acc[e] += v0 * w[z + e] + v1 * w[z1 + e] + v2 * w[z2 + e] + v3 * w[z3 + e]; }
            for (; c < a; c++, z += b) { const v = x[at + c]; for (let e = 0; e < b; e++) acc[e] += v * w[z + e]; } } }
        const t = (j * w2 + i) * b; for (let e = 0; e < b; e++) y[t + e] = end ? acc[e] : (acc[e] > 0 ? acc[e] : 0) + (a === b ? x[t + e] : 0);
      }
      x = y; W = w2; H = h2; yield;
    }
    return x;
  }
  /** Zoeker: plekken (in vakjes) met de kans dat daar een nieuwe punt zit, hoogste eerst. */
  peaks(l, min, vanaf = 0) { // vanaf 16: de flights, als het netwerk die ook aanwijst
    const n = ZN / 4, C = this.spec.at(-1)[1], p = new Float32Array(ZN * ZN), out = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let e = 0; e < 16; e++) p[(j * 4 + (e >> 2)) * ZN + i * 4 + (e & 3)] = 1 / (1 + Math.exp(-l[(j * n + i) * C + vanaf + e]));
    for (let y = 1; y < ZN - 1; y++) for (let x = 1; x < ZN - 1; x++) {
      const v = p[y * ZN + x]; if (v < .06) continue; let top = true, s = 0, a = 0, b = 0;
      for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) { const z = p[(y + q) * ZN + x + r]; if (z > v || (z === v && (q < 0 || (!q && r < 0)))) top = false; s += z; a += z * (x + r); b += z * (y + q); }
      if (top) out.push({ u: a / s, v: b / s, p: v });
    }
    // Meer punten achter elkaar horen bij dezelfde pijl: hun kansen tellen samen.
    if (vanaf) return out.filter(q => q.p >= min);
    const los = []; for (const q of out.sort((a, b) => b.p - a.p)) { const z = los.find(o => Math.abs(o.v - q.v) < 3 && Math.abs(o.u - q.u) < 13); if (z) z.p = Math.min(1, z.p + q.p); else los.push(q); }
    return los.filter(q => q.p >= min).sort((a, b) => b.p - a.p);
  }
  /** Punt: kansverdeling, beste plek (in vakjes) en hoe zeker het netwerk is (0..1). */
  run(l) {
    const p = new Float32Array(l.length); let m = -1e9, sum = 0; for (const v of l) if (v > m) m = v;
    for (let i = 0; i < l.length; i++) sum += p[i] = Math.exp(l[i] - m);
    let k = 0; for (let i = 0; i < p.length; i++) { p[i] /= sum; if (p[i] > p[k]) k = i; }
    const kx = k % 48, ky = k / 48 | 0; let s = 0, x = 0, y = 0;
    for (let j = Math.max(0, ky - 2); j <= Math.min(15, ky + 2); j++) for (let i = Math.max(0, kx - 2); i <= Math.min(47, kx + 2); i++) { const v = p[j * 48 + i]; s += v; x += v * i; y += v * j; }
    return { p, x: x / s, y: y / s, sure: s };
  }
}
