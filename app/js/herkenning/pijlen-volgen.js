// Vergelijkt elk rustig beeld met het vorige: een netwerk wijst nieuwe pijlen aan, een tweede legt de punt vast,
// en per pijl wordt gekeken of hij er nog in zit. Alles gebeurt op het toestel.
import { polar, scoreAt } from '../spel/bord.js';
import { ANCHORS, solveH, apply, inv, pose, opMaat } from './geometrie.js';
import { Net, SPEC_PUNT, SPEC_ZOEK, CW, CH, ZN, cropTip, cellToPix, cropBoard, cellToBoard, afmaken } from './netwerk.js';
import { PUNT, ZOEKER } from './gewichten.js';

/** De netwerken; bij het meten kan training/ er andere in zetten. */
export const netten = { punt: new Net(PUNT, SPEC_PUNT, CW, CH), zoeker: new Net(ZOEKER, SPEC_ZOEK, ZN, ZN) };
/** stapel: zoveel stille beelden middelen tegen ruis; stil: zo lang (ms) moet het beeld stilstaan; donker: hoeveel zwaarder een verschil telt op een donkere plek. */
export const opties = { stapel: 2, stil: 130, donker: .9 };
const HAP = 6; // zoveel ms achter elkaar rekenen, daarna mag het scherm weer
const PROC = 1000;   // lange zijde van het analysebeeld
const LEN = 142;    // zichtbare lengte van een pijl in mm, punt tot flight

/** Haalt de pixels van een pijl uit het verschil, zodat hij niet nog eens meetelt. */
const wis = (df, c) => { for (const i of c.pixels) df[i] = df.hard[i] = 0; };

export class Tracker {
  /**
   * grab(sx, sy, sw, sh, w, h) geeft ImageData van een uitsnede van het camerabeeld.
   * pts: ijkpunten in camerapixels; vw, vh: cameraformaat; ringen: afwijking van de ringen in mm (zie opMaat).
   */
  constructor({ grab, pts, vw, vh, ringen, onDart, onCleared, onState }) {
    Object.assign(this, { grab, vw, vh, ringen, onDart, onCleared, onState });
    this.setPoints(pts);
  }
  setPoints(pts) {
    this.pts = pts;
    const { vw, vh } = this, H = solveH(ANCHORS, pts), P = pose(H, vw, vh);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let a = 0; a < 360; a += 15) for (const z of [0, 150]) {
      const [x, y] = P.project(...polar(a, z ? 185 : 200), z);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(vw, Math.ceil(x1)); y1 = Math.min(vh, Math.ceil(y1));
    const k = Math.min(1, PROC / Math.max(x1 - x0, y1 - y0));
    this.reg = { x0, y0, sw: x1 - x0, sh: y1 - y0, k, w: Math.round((x1 - x0) * k), h: Math.round((y1 - y0) * k) };
    const { w, h } = this.reg;
    this.toBoard = (u, v) => apply(this.Hi, u / k + x0, v / k + y0);
    this.toPix = (x, y, z = 0) => { const p = z ? P.project(x, y, z) : apply(H, x, y); return [(p[0] - x0) * k, (p[1] - y0) * k]; };
    this.Hi = inv(H);
    { const q = apply(this.Hi, ...P.project(0, 0, 100)), l = Math.hypot(...q) || 1; this.dir = q.map(v => v / l); } // kant waar pijlen in beeld heen wijzen
    const top = inv(P.planeH(LEN));
    const tailPlane = (u, v) => apply(top, u / k + x0, v / k + y0);
    this.tails = [0, 1, 2, 3].map(i => inv(P.planeH(95 + i * 18)));
    // Per pixel: ligt hij in het gebied waar een pijl kan zitten?
    this.zone = new Uint8Array(w * h); this.disc = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [a, b] = this.toBoard(x, y), r = Math.hypot(a, b);
      if (r < 175) { this.zone[y * w + x] = 2; this.disc++; }
      else { const q = tailPlane(x, y); if (r < 235 || Math.hypot(...q) < 200) this.zone[y * w + x] = 1; }
    }
    this.mm = Math.sqrt(this.disc / (Math.PI * 175 * 175)); // pixels per mm
    this.reset();
  }
  reset() {
    this.ref = this.empty = this.prev = this.feat = null; this.darts = []; this.count = this.seen = 0; this.T = 26; this.person = false;
    this.lastMotion = this.t0 = -1e9; this.retry = 0; this.werk = this.wacht = null; this.pending = true; this.state = 'start';
  }
  setState(s) { if (s !== this.state) { this.state = s; this.onState?.(s); } }

  /** Een beeld voor de middeling. Geeft true als er genoeg zijn. */
  spaar() {
    const { x0, y0, sw, sh, w, h } = this.reg;
    this.stapel ??= [];
    this.stapel.push(this.grab(x0, y0, sw, sh, w, h).data);
    if (this.stapel.length > opties.stapel) this.stapel.shift();
    return this.stapel.length >= opties.stapel;
  }
  take() {
    if (!this.stapel?.length) this.spaar();
    const { w, h } = this.reg, L = this.stapel, n1 = L.length; this.stapel = null; let d = L[0];
    if (n1 > 1) { d = new Uint8ClampedArray(d.length); for (let i = 0; i < d.length; i++) { let t = 0; for (let k = 0; k < n1; k++) t += L[k][i]; d[i] = t / n1; } }
    // 3x3 blur per kanaal tegen ruis: eerst 1-2-1 opzij, dan 1-2-1 omhoog
    const o = new Uint8ClampedArray(w * h * 3), m = new Uint16Array(w * h * 3), rij = w * 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 4, i = (y * w + x) * 3, l = x ? j - 4 : j, r = x < w - 1 ? j + 4 : j;
      m[i] = d[l] + 2 * d[j] + d[r]; m[i + 1] = d[l + 1] + 2 * d[j + 1] + d[r + 1]; m[i + 2] = d[l + 2] + 2 * d[j + 2] + d[r + 2];
    }
    for (let y = 0; y < h; y++) {
      const op = y ? -rij : 0, neer = y < h - 1 ? rij : 0, eind = (y + 1) * rij;
      for (let i = y * rij; i < eind; i++) o[i] = (m[i + op] + 2 * m[i] + m[i + neer]) >> 4;
    }
    return o;
  }
  /** Referentie met per pixel het bereik van de buren: maakt draden en randen ongevoelig voor trillen. */
  makeRef(px) {
    const { w, h } = this.reg, lo = new Uint8ClampedArray(px), hi = new Uint8ClampedArray(px);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const q = i + c, a = px[q - 3], b = px[q + 3], e = px[q - w * 3], f = px[q + w * 3];
        lo[q] = Math.min(px[q], a, b, e, f); hi[q] = Math.max(px[q], a, b, e, f);
      }
    }
    return { px, lo, hi };
  }
  /** Herkenningspunten op het lege bord: plekken met een scherpe rand, verspreid over het bord. */
  makeFeat(px) {
    const { w, h } = this.reg, L = i => (px[i * 3] * 2 + px[i * 3 + 1] * 5 + px[i * 3 + 2]) / 8, F = [];
    const cel = Math.max(6, Math.round(Math.sqrt(this.disc / 2600)));
    for (let Y = 2; Y < h - cel - 2; Y += cel) for (let X = 2; X < w - cel - 2; X += cel) {
      let top = 0, b = null;
      for (let y = Y; y < Y + cel; y += 2) for (let x = X; x < X + cel; x += 2) {
        const i = y * w + x; if (this.zone[i] !== 2) continue;
        const gx = (L(i + 1) - L(i - 1)) / 2, gy = (L(i + w) - L(i - w)) / 2, m = gx * gx + gy * gy; if (m > top) { top = m; b = [x, y, gx, gy, L(i)]; }
      }
      if (b && top > 20) F.push(b);
    }
    return F;
  }
  /** Zoekt hoe het beeld is verschoven sinds het lege bord (bord duwt terug, toestel zakt iets) en zet het recht. */
  align(px) {
    const F = this.feat; if (!F || F.length < 60) return px;
    const { w, h } = this.reg, cx = w / 2, cy = h / 2, S = Math.max(w, h) / 2, L = (x, y) => {
      const X = x | 0, Y = y | 0, a = x - X, b = y - Y, i = (Y * w + X) * 3, l = j => px[j] * 2 + px[j + 1] * 5 + px[j + 2];
      return ((l(i) * (1 - a) + l(i + 3) * a) * (1 - b) + (l(i + w * 3) * (1 - a) + l(i + w * 3 + 3) * a) * b) / 8;
    };
    const zoek = p => { // p: dx, dy, draai, schaal, contrast, helderheid
      let goed = 0;
      for (let it = 0; it < 9; it++) {
        const A = [...Array(6)].map(() => new Float64Array(7)); let n = 0; goed = 0; const lim = it < 3 ? 26 : 11;
        for (const [x, y, gx, gy, I] of F) {
          const X = (x - cx) / S, Y = (y - cy) / S, u = x + p[0] - Y * p[2] + X * p[3], q = y + p[1] + X * p[2] + Y * p[3];
          if (u < 1 || q < 1 || u >= w - 2 || q >= h - 2) continue;
          const e = L(u, q) - (I * p[4] + p[5]), k = 1 / (1 + (e / lim) ** 2) ** 2, J = [gx, gy, -Y * gx + X * gy, X * gx + Y * gy, -I / 64, -1];
          n++; goed += k; for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) A[i][j] += k * J[i] * J[j]; A[i][6] -= k * J[i] * e; }
        }
        for (let i = 0; i < 6; i++) A[i][i] += 1e-3 + A[i][i] * 1e-4;
        for (let c = 0; c < 6; c++) for (let i = 0; i < 6; i++) if (i !== c) { const f = A[i][c] / A[c][c]; for (let j = c; j < 7; j++) A[i][j] -= f * A[c][j]; }
        const s = A.map((q, i) => q[6] / q[i]); let stap = 0;
        for (let i = 0; i < 6; i++) { const m = i < 4 ? 3 : 9, z = Math.max(-m, Math.min(m, s[i])); p[i] += i === 4 ? z / 64 : z; if (i < 4) stap = Math.max(stap, Math.abs(z)); }
        goed /= n || 1; if (it > 3 && stap < .02) break;
      }
      return { p, goed };
    };
    let best = zoek([...(this.move || [0, 0, 0, 0]), 1, 0]);
    if (best.goed < .45) for (const [a, b] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const q = zoek([a, b, 0, 0, 1, 0]); if (q.goed > best.goed) best = q; }
    const [dx, dy, rt, sc] = best.p, far = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(rt), Math.abs(sc));
    if (best.goed < .3 || far > 14) return px; // te veel in de weg om op te vertrouwen
    this.move = [dx, dy, rt, sc]; if (far < .12) return px;
    const o = new Uint8ClampedArray(px.length), W = w * 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = (x - cx) / S, Y = (y - cy) / S, u = Math.min(w - 1.01, Math.max(0, x + dx - Y * rt + X * sc)), q = Math.min(h - 1.01, Math.max(0, y + dy + X * rt + Y * sc));
      const a = u | 0, b = q | 0, f = u - a, g = q - b, i = (b * w + a) * 3, j = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) o[j + c] = (px[i + c] * (1 - f) + px[i + 3 + c] * f) * (1 - g) + (px[i + W + c] * (1 - f) + px[i + W + 3 + c] * f) * g;
    }
    return o;
  }
  /** Lichtverschil per stuk van het bord, zodat een zachte schaduw geen pijl lijkt. */
  light(px, ref) {
    const { w, h } = this.reg, B = Math.max(24, Math.round(22 * this.mm)), W = Math.ceil(w / B) + 1, H = Math.ceil(h / B) + 1, m = new Float32Array(W * H).fill(NaN);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const r = []; for (let y = Math.max(0, j * B - B / 2 | 0); y < Math.min(h, j * B + B / 2); y += 3) for (let x = Math.max(0, i * B - B / 2 | 0); x < Math.min(w, i * B + B / 2); x += 3) {
        const q = y * w + x; if (!this.zone[q]) continue; const a = ref.px[q * 3 + 1], b = px[q * 3 + 1]; if (a > 18 && a < 246 && b < 251) r.push((b + 5) / (a + 5));
      }
      if (r.length > 12) { r.sort((p, q) => p - q); m[j * W + i] = r[r.length >> 1]; }
    }
    const o = new Float32Array(W * H).fill(1), all = [...m].filter(q => q === q).sort((p, q) => p - q), mid = all.length ? all[all.length >> 1] : 1;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const r = []; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < W && y < H && m[y * W + x] === m[y * W + x]) r.push(m[y * W + x]); }
      r.sort((p, q) => p - q); o[j * W + i] = Math.max(mid * .55, Math.min(mid * 1.6, Math.max(.4, Math.min(2.2, r.length ? r[r.length >> 1] : mid))));
    }
    return { o, B, W, H };
  }
  /** Verschil met een referentie, gecorrigeerd voor belichting; schaduw telt minder mee. */
  diff(px, ref) {
    const { w, h } = this.reg, n = w * h, out = new Uint8ClampedArray(n), g = [1, 1, 1]; out.hard = new Uint8ClampedArray(n);
    for (let c = 0; c < 3; c++) {
      const r = [];
      for (let i = 0; i < n; i += 37) if (this.zone[i] === 2) { const a = ref.px[i * 3 + c], b = px[i * 3 + c]; if (a > 35 && a < 245 && b < 250) r.push(b / a); }
      if (r.length > 50) { r.sort((p, q) => p - q); g[c] = Math.min(1.5, Math.max(.66, r[r.length >> 1])); }
    }
    // licht per plek, kleurzweem over het hele beeld
    { const k = g[1]; for (let c = 0; c < 3; c++) g[c] /= k; }
    const lt = this.light(px, ref);
    for (let i = 0; i < n; i++) {
      if (!this.zone[i]) continue;
      const gx = (i % w) / lt.B, gy = (i / w | 0) / lt.B, a0 = gx | 0, b0 = gy | 0, fa = gx - a0, fb = gy - b0, q0 = b0 * lt.W + a0, G = (lt.o[q0] * (1 - fa) + lt.o[q0 + 1] * fa) * (1 - fb) + (lt.o[q0 + lt.W] * (1 - fa) + lt.o[q0 + lt.W + 1] * fa) * fb;
      let m = 0, dark = true, soft = 1; const j = i * 3;
      for (let c = 0; c < 3; c++) {
        const v = px[j + c] / (g[c] * G), d = v < ref.lo[j + c] ? ref.lo[j + c] - v : v > ref.hi[j + c] ? v - ref.hi[j + c] : 0;
        if (d > m) m = d;
        if (v > ref.px[j + c]) dark = false;
      }
      const top = Math.max(ref.px[j], ref.px[j + 1], ref.px[j + 2], px[j] / G, px[j + 1] / G, px[j + 2] / G); if (top < 70) m *= 1 + opties.donker * (1 - top / 70); // donkere pijl voor een donkere lat: het verschil is klein maar echt
      if (dark && m > 8) {
        const a = (px[j] / G + 6) / (ref.px[j] + 6), b = (px[j + 1] / G + 6) / (ref.px[j + 1] + 6), e = (px[j + 2] / G + 6) / (ref.px[j + 2] + 6);
        const lo = Math.min(a, b, e), hi = Math.max(a, b, e);
        if (lo > .4 && hi - lo < .13) soft = .15;
      }
      out[i] = soft < 1 ? m * .5 : m; out.hard[i] = m * soft;
    }
    out.licht = (i, x, y) => { const gx = x / lt.B, gy = y / lt.B, a = gx | 0, b = gy | 0, u = gx - a, v = gy - b, q = b * lt.W + a, G = (lt.o[q] * (1 - u) + lt.o[q + 1] * u) * (1 - v) + (lt.o[q + lt.W] * (1 - u) + lt.o[q + lt.W + 1] * u) * v; return [g[0] * G, g[1] * G, g[2] * G]; };
    return out;
  }

  /** Rekent een hap verder aan het vorige beeld. Wacht op de videochip als die bezig is. */
  werkDoor() {
    const { werk } = this, eind = performance.now() + HAP;
    while (!this.wacht && performance.now() < eind) {
      const { done, value } = werk.next();
      if (done) { if (this.werk === werk) this.werk = null; return; }
      if (value instanceof Promise) { this.wacht = value; value.then(() => { if (this.wacht === value) this.wacht = null; }); }
    }
  }
  /** Aanroepen bij elk camerabeeld (12 tot 25 keer per seconde). */
  tick(now) {
    if (this.werk) return this.werkDoor(); // nog bezig met het vorige beeld
    const stap = now - (this.vorigeTik ?? now); this.vorigeTik = now;
    const { x0, y0, sw, sh } = this.reg, k = 150 / Math.max(sw, sh), w = Math.round(sw * k), h = Math.round(sh * k);
    const d = this.grab(x0, y0, sw, sh, w, h).data, cur = new Uint8Array(w * h);
    for (let i = 0; i < cur.length; i++) cur[i] = (d[i * 4] * 2 + d[i * 4 + 1] * 5 + d[i * 4 + 2]) >> 3;
    let mv = 0;
    if (this.prev && this.prev.length === cur.length) for (let i = 0; i < cur.length; i++) if (Math.abs(cur[i] - this.prev[i]) > 17) mv++;
    this.prev = cur;
    if (mv > 5) { this.lastMotion = now; this.pending = true; this.retry = 0; this.stapel = null; if (this.ref) this.setState('motion'); }
    this.still = now - this.lastMotion; if (now < this.retry) return;
    if (!this.pending && now - this.t0 < 2500) return;
    if (this.still < opties.stil - (opties.stapel - 1) * stap) return; // bijna lang genoeg stil: bewaar de beelden alvast
    const genoeg = this.spaar(); if (!genoeg || this.still < opties.stil) return;
    this.t0 = now; this.retry = now + 500; this.pending = false;
    if (this.rustig) this.werk = this.work(); else this.analyze();
  }

  /** Drempel volgt de ruis van de camera, dus er is niets in te stellen. */
  noise(px, ref) {
    const r = []; for (let i = 0; i < px.length / 3; i += 53) if (this.zone[i] === 2) r.push(Math.abs(px[i * 3 + 1] - ref.px[i * 3 + 1])); r.sort((a, b) => a - b);
    this.T = Math.max(17, Math.min(32, 15 + r[r.length * .4 | 0] * 2.6));
  }
  setEmpty(px) { this.ref = this.empty = this.makeRef(px); this.feat = this.makeFeat(px); this.move = null; this.darts = []; this.count = this.seen = 0; this.person = false; }
  analyze() { afmaken(this.work()); }
  /** Beoordeelt een stil beeld. Met pauzes, zodat het scherm op een trage telefoon blijft bewegen. */
  *work() {
    const raw = this.take(); yield;
    if (!this.ref) { this.setEmpty(raw); this.setState('ready'); return; }
    const px = this.align(raw); this.noise(px, this.ref); yield;
    const mm2 = this.mm * this.mm, df = this.diff(px, this.ref); yield;
    let de = null, area = 0; for (let i = 0; i < df.length; i++) if (df[i] > this.T) area++;
    if (area < 14 * mm2) { // niets veranderd: licht langzaam meenemen
      if (!this.count && area < 3 * mm2) this.ref = this.empty = this.makeRef(px); else if (area < 2 * mm2) this.ref = this.makeRef(px);
      this.setState('ready'); return;
    }
    // Zo lang stil staat niemand: het beeld is gewoon anders. Ga daarvan uit, anders blijft hij voor altijd wachten.
    const stil = () => {
      if (this.still < 3500 || this.pulling) return false;
      if (this.count) this.ref = this.makeRef(px); else this.setEmpty(raw);
      this.person = false; this.setState('ready'); return true;
    };
    const block = () => {
      if (stil()) return;
      this.person = true; this.pending = true; this.setState('blocked');
    };
    // Welke pijlen zijn weg? Dat zie je per pijl: lijkt die plek weer op het lege bord?
    if (this.count) {
      de = this.diff(px, this.empty); yield; const er = this.darts.filter(d => !this.gone(de, d));
      if (!er.length) {
        let e = 0; for (let i = 0; i < de.length; i++) if (de[i] > this.T) e++;
        if (e < 2500 * mm2) return this.cleared(raw);
        // alle pijlen eruit, maar er staat nog iemand voor: het oude lege bord blijft gelden
        this.ref = this.empty; this.darts = []; this.count = this.seen = 0; this.pulling = false; block(); this.onCleared?.(); return;
      }
      if (area > 17000 * mm2) return block();
      if (er.length < this.darts.length) {
        const weg = this.darts.filter(d => !er.includes(d)); this.darts = er; this.count = er.length; this.pulling = this.person || this.seen > 2;
        for (const d of weg) wis(df, d);
        if (this.pulling) { this.ref = this.makeRef(px); this.pending = true; return; }
      }
      if (this.pulling) { block(); return; } // eerst alles eruit, dan pas weer nieuwe pijlen
    } else { this.pulling = false; if (area > 17000 * mm2) return block(); }
    de ??= df.slice(); // zonder pijlen op het bord is het vorige beeld het lege bord
    const nieuw = yield* this.find(px, df); yield;
    let left = 0; for (let i = 0; i < df.length; i++) if (df[i] > this.T) left++;
    if (left > 3800 * mm2) return block(); // er is meer veranderd dan pijlen verklaren: er staat iemand voor
    if (!nieuw.length) { if (left > 900 * mm2) { if (stil()) return; this.pending = true; this.setState('blocked'); } else this.setState('ready'); return; }
    this.person = false;
    for (const c of nieuw) {
      this.darts.push(c); this.count++; this.seen++; const [x, y] = opMaat(c.x, c.y, this.ringen), s = scoreAt(x, y);
      this.onDart?.({ ...s, x: +x.toFixed(1), y: +y.toFixed(1), conf: c.conf, doubt: c.net.sure < .5 || c.net.same < .72 || c.conf < .6 });
    }
    this.ref = this.makeRef(px);
    // onthoud per pijl welke pixels van hem alleen zijn
    for (const d of this.darts) { const own = d.own ? d.own.filter(i => de[i] > this.T * .8) : d.pixels.filter(i => de[i] > this.T); d.own = own.length > 25 * mm2 ? own : d.own || own; }
    this.setState('ready');
  }
  /** Is deze pijl weg? de = verschil van nu met het lege bord. */
  gone(de, d) {
    let n = 0, weg = 0; const ander = this.darts.length > 1 ? new Set(this.darts.filter(q => q !== d).flatMap(q => q.own || q.pixels)) : null;
    for (const i of d.own || d.pixels) { if (ander?.has(i)) continue; n++; if (de[i] < this.T * .7) weg++; }
    if (n < 12 * this.mm * this.mm) { n = weg = 0; for (const i of d.own || d.pixels) { n++; if (de[i] < this.T * .7) weg++; } }
    return !n || weg > n * .72;
  }
  cleared(px) { this.setEmpty(px); this.pulling = false; this.setState('ready'); this.onCleared?.(); }

  /** Uitsnede van het hele bord voor de zoeker. */
  view(px, df) { return cropBoard(px, this.ref.px, this.reg.w, this.reg.h, (x, y) => this.toPix(x, y), this.dir, df.licht); }
  /** De zoeker wijst nieuwe pijlen aan, daarna legt het tweede netwerk elke punt precies vast. */
  *find(px, df) {
    const uit = [], vol = df.slice();
    const { zoeker } = netten, kaart = yield* zoeker.lagen(this.view(px, df)), top = zoeker.peaks(kaart, .08), flights = zoeker.spec.at(-1)[1] > 16 ? zoeker.peaks(kaart, .3, 16) : [];
    // de flight die bij deze punt hoort: in de goede richting en op een lengte die kan
    const flight = q => { let b = null, m = 0; for (const f of flights) { const x = f.u - q.u, y = f.v - q.v, l = Math.hypot(x, y); if (l < 8 || x < .5 * l) continue; if (f.p > m) { m = f.p; b = f; } } return b && this.toPix(...cellToBoard(b.u, b.v, this.dir)); };
    for (const q of top) {
      if (uit.length > 2 || q.p < .2) break;
      const fl = flight(q), c = this.shape(vol, this.toPix(...cellToBoard(q.u, q.v, this.dir)), fl); yield* this.sharpen(px, c); c.conf = q.p;
      const zwak = q.p < .6 && !(fl && q.p > .35); if (c.spoor < (zwak ? .5 : .3) || c.net.sure < (zwak ? .8 : .4)) continue; // geen spoor van een hele pijl
      if (uit.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 5)) continue; // zelfde pijl twee keer aangewezen
      uit.push(c); wis(df, c);
    }
    // Vangnet: er is duidelijk iets bijgekomen dat de zoeker niet zeker weet. Zoek dan ook naar een rechte lijn.
    let rest = 0; for (let i = 0; i < df.length; i++) if (df[i] > this.T) rest++;
    if (rest > 500 * this.mm * this.mm && uit.length < 3) {
      let c = this.findDart(df.hard, 30, df) || this.findDart(df, 11, df);
      if (c) {
        yield* this.sharpen(px, c); const s = this.shape(df, c.tip); c.spoor = s.spoor; c.pixels = s.pixels; const q = top.find(q => { const p = cellToBoard(q.u, q.v, this.dir); return Math.hypot(p[0] - c.x, p[1] - c.y) < 12; });
        if (q && c.spoor > .5 && c.net.sure > .7 && !uit.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 5)) { c.conf = Math.max(.5, q.p); uit.push(c); wis(df, c); }
      }
    }
    return uit;
  }
  /** Bepaalt vanaf de punt welke kant de pijl op steekt en welke pixels erbij horen. */
  shape(df, tip, flight) {
    const { w, h } = this.reg, mm = this.mm, T = this.T, [x, y] = this.toBoard(...tip), e = this.toPix(x, y, 125), want = Math.max(20 * mm, Math.hypot(e[0] - tip[0], e[1] - tip[1])), a0 = flight ? Math.atan2(flight[1] - tip[1], flight[0] - tip[0]) : Math.atan2(e[1] - tip[1], e[0] - tip[0]), ruim = flight ? 10 : 36;
    const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : df[y * w + x]; };
    let best = -1, ux = Math.cos(a0), uy = Math.sin(a0), L = want;
    for (let g = -ruim; g <= ruim; g += 2) {
      const a = a0 + g * Math.PI / 180, cx = Math.cos(a), cy = Math.sin(a); let s = 0, gat = 0, eind = 0;
      for (let q = 4 * mm; q < want * 1.6 && gat < 22 * mm; q++) { const m = Math.min(2 * T, Math.max(at(tip[0] + cx * q, tip[1] + cy * q), at(tip[0] + cx * q - cy * mm, tip[1] + cy * q + cx * mm), at(tip[0] + cx * q + cy * mm, tip[1] + cy * q - cx * mm))); if (m > T * .6) { s += m; gat = 0; eind = q; } else gat++; }
      s *= 1 - Math.abs(g) / 120; if (s > best) { best = s; ux = cx; uy = cy; L = Math.max(want * .7, eind); }
    }
    const pixels = [], W = 11 * mm, r = L + 8 * mm, x0 = Math.max(0, Math.floor(tip[0] - r)), x1 = Math.min(w - 1, Math.ceil(tip[0] + r)), y0 = Math.max(0, Math.floor(tip[1] - r)), y1 = Math.min(h - 1, Math.ceil(tip[1] + r));
    for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) if (df[Y * w + X] > T * .5) { const p = X - tip[0], q = Y - tip[1], a = p * ux + q * uy; if (a > -4 * mm && a < L + 8 * mm && Math.abs(p * uy - q * ux) < W * (a < L * .5 ? .55 : 2)) pixels.push(Y * w + X); }
    // spoor: welk deel van de lengte is echt veranderd ten opzichte van net hiervoor
    let n = 0, ja = 0; for (let q = 6 * mm; q < want * .95; q += mm) { const X = tip[0] + ux * q, Y = tip[1] + uy * q; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; n++; if (Math.max(at(X, Y), at(X - uy * 1.5 * mm, Y + ux * 1.5 * mm), at(X + uy * 1.5 * mm, Y - ux * 1.5 * mm)) > T * .6) ja++; }
    return { x, y, tip, tail: [tip[0] + ux * L, tip[1] + uy * L], pixels, spoor: n ? ja / n : 0, conf: 0 };
  }
  /** Zoekt zonder netwerk naar een rechte streep die op een pijl lijkt. */
  findDart(df, min, full) {
    const { w, h } = this.reg, T = this.T, mm = this.mm, pts = [];
    for (let i = 0; i < df.length; i++) if (df[i] > T) pts.push(i);
    if (pts.length < 22 * mm * mm) return null;
    const step = Math.max(1, pts.length / 2600), P = [];
    for (let i = 0; i < pts.length; i += step) { const q = pts[i | 0]; P.push([q % w, (q / w) | 0, Math.min(3, df[q] / T)]); }
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const band = Math.max(1.6, 2.4 * mm), bin = Math.max(2, 2 * mm), gap = Math.ceil(16 * mm / bin);
    let best = null;
    for (let it = 0; it < 700; it++) {
      const a = P[rnd() * P.length | 0], b = P[rnd() * P.length | 0], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (L < 12 * mm || L > 190 * mm) continue;
      const ux = dx / L, uy = dy / L, bins = new Map();
      for (const p of P) {
        const X = p[0] - a[0], Y = p[1] - a[1];
        if (Math.abs(X * uy - Y * ux) < band) { const k = Math.floor((X * ux + Y * uy) / bin); bins.set(k, (bins.get(k) || 0) + p[2]); }
      }
      const ks = [...bins.keys()].sort((p, q) => p - q);
      let s = 0, run = null, st = 0;
      for (let i = 1; i <= ks.length; i++) if (i === ks.length || ks[i] - ks[i - 1] > gap) {
        let m = 0; for (let j = st; j < i; j++) m += Math.min(1, bins.get(ks[j]) * step / (bin * band * .6));
        if (m > s) { s = m; run = [ks[st], ks[i - 1] + 1]; } st = i;
      }
      if (!run) continue;
      const e1 = [a[0] + ux * run[0] * bin, a[1] + uy * run[0] * bin], e2 = [a[0] + ux * run[1] * bin, a[1] + uy * run[1] * bin];
      for (const [tip, tail] of [[e1, e2], [e2, e1]]) {
        const f = this.plausible(tip, tail) * s * bin;
        if (f && (!best || f > best.f)) best = { f, tip };
      }
    }
    if (!best || best.f < min * mm) return null;
    return this.shape(full, best.tip);
  }
  /** Hoe goed past deze lijn bij een pijl die uit het bord steekt? 0..1 */
  plausible(tip, tail) {
    const [x, y] = this.toBoard(...tip), r = Math.hypot(x, y);
    if (r > 232) return 0;
    let best = 0;
    for (let i = 0; i < 4; i++) { // pijlen steken niet allemaal even ver uit
      const z = 95 + i * 18, [a, b] = apply(this.tails[i], tail[0] / this.reg.k + this.reg.x0, tail[1] / this.reg.k + this.reg.y0);
      const e = ((a - x) / z / .36) ** 2 + (((b - y) / z + .06) / .42) ** 2;
      best = Math.max(best, Math.exp(-e / 2));
    }
    return best * (r > 172 ? .7 : 1);
  }
  /** Laat het netwerk de exacte punt aanwijzen, en uitrekenen hoe zeker het vak is. */
  *sharpen(px, c) {
    const { w, h } = this.reg, L = Math.hypot(c.tail[0] - c.tip[0], c.tail[1] - c.tip[1]) || 1, ux = (c.tail[0] - c.tip[0]) / L, uy = (c.tail[1] - c.tip[1]) / L;
    let tip = c.tip, r;
    for (let i = 0; i < 2; i++) { // tweede keer met de punt netjes in het midden
      r = netten.punt.run(yield* netten.punt.lagen(cropTip(px, this.ref.px, w, h, tip, ux, uy, this.mm)));
      const q = cellToPix(r.x, r.y, tip, ux, uy, this.mm), far = Math.hypot(q[0] - tip[0], q[1] - tip[1]);
      if (i || far < 5 * this.mm) { r.at = tip; tip = q; break; }
      tip = q;
    }
    const [x, y] = this.toBoard(...tip), vak = p => scoreAt(...opMaat(...p, this.ringen)), s = vak([x, y]);
    let same = 0; // kans dat de punt in dit vak zit
    r.p.forEach((v, i) => { if (v < .002) return; const t = vak(this.toBoard(...cellToPix(i % 48, i / 48 | 0, r.at, ux, uy, this.mm))); if (t.seg === s.seg && t.mul === s.mul) same += v; });
    c.net = { sure: r.sure, same };
    c.x = x; c.y = y; c.tip = tip; c.conf = Math.min(1, r.sure) * (r.sure < .55 ? .7 : 1);
  }
}
