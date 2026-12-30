// Nagespeelde camerabeelden om de herkenning te testen en te trainen.
// Elke wereld heeft een ander bord, andere pijlen, ander licht en een andere camerastand.
import { SimCamera } from '../app/js/herkenning/demo-bord.js';
import { ANCHORS } from '../app/js/herkenning/geometrie.js';
import { R, ORDER, polar } from '../app/js/spel/bord.js';
import { buig } from '../app/js/herkenning/lens.js';
import { tekenBord } from './bord-tekenen.js';

export const maakToeval = seed => {
  let sd = (seed * 7919 + 13) % 2147483647; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20; i++) rnd();
  const U = (a, b) => a + rnd() * (b - a), N = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.28318 * rnd()), pick = a => a[rnd() * a.length | 0];
  return { rnd, U, N, pick, jit: (c, s) => c.map(v => Math.max(0, Math.min(255, v + N() * s))) };
};
const css = c => `rgb(${c.map(v => v | 0).join()})`;
// Een deel van de werelden gebruikt het eigen bord van Tops, zoals eerder een foto. FM: breedte van het beeld in mm.
const FM = 453.34, foto = tekenBord({ maat: 832, half: FM / 2 });
let fotoData; { const c = new OffscreenCanvas(foto.width, foto.height), g = c.getContext('2d'); g.drawImage(foto, 0, 0); fotoData = g.getImageData(0, 0, foto.width, foto.height); }
const doek = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** Telefoon opzij: op een plank vlakbij, op een statief ernaast of bij de werplijn. Ingezoomd tot het bord het beeld vult. */
function opzij(T, staand) {
  const { rnd, U, N } = T;
  const [width, height] = staand ? [720, 1280] : [1280, 720];
  const dist = rnd() < .5 ? U(420, 900) : U(900, 2600);
  const yaw = U(28, 70) * (rnd() < .5 ? -1 : 1);
  const pitch = rnd() < .7 ? U(-15, 20) : U(-35, 35);
  const f = T.f = dist / U(480, 640) * 720; // zoveel mm past er in de korte zijde
  return { width, height, yaw, pitch, roll: N() * 4, dist, f };
}

export class Wereld extends SimCamera {
  /**
   * stand: 'ring' is de plek van Halo, boven de 20 met een brede lens. 'zij' is een telefoon opzij van het bord,
   * van vlakbij tot naast de werplijn. Zonder stand hangt de camera ergens schuin voor het bord.
   */
  constructor(seed, stand) {
    const ring = stand === true || stand === 'ring', zij = stand === 'zij';
    const T = maakToeval(seed), { rnd, U, N } = T; T.ring = ring; T.echt = ring || zij; // echt: gewone kamer, brede ringen en donkere pijlen
    let yaw = U(24, 60) * (rnd() < .5 ? -1 : 1), pitch = U(-30, 30);
    if (rnd() < .2) { yaw = U(-12, 12); pitch = U(25, 52) * (rnd() < .7 ? -1 : 1); }
    Wereld.T = T; // nodig voordat super klaar is
    const staand = rnd() < .45; super(zij ? opzij(T, staand) : ring ? { ...(staand ? { width: 960, height: 1280 } : { width: 1280, height: 960 }), yaw: N() * 5, pitch: -46 + N() * 5, roll: N() * 3, dist: U(340, 520), f: T.f = U(.4, .62) * 1280 * (staand ? .95 : 1) } : { ...(staand ? { width: 720, height: 1280 } : {}), yaw, pitch, roll: N() * 4, dist: U(560, 1000), f: T.f = U(850, 1500) * (staand ? .85 : 1) }); this.f = T.f; this.stand = stand;
    this.T = T; this.bl = Math.max(0, U(-.4, 1.3)); this.nz = U(1, 9);
    this.shift = [0, 0]; this.rot = 0; this.gain = 1; this.warm = 0; this.shade = null; this.person = null; this.fly = null;
    this.stil = doek(this.width, this.height); this.ruis = Float32Array.from({ length: 65536 }, () => N() * .8);
    this.pts = ANCHORS.map(p => { const t = this.P(p[0], p[1], 0); return [t[0] + N() * .5, t[1] + N() * .5]; });
    this.vast();
  }
  paint() {
    if (Wereld.T.ring) this.krom();
    const { rnd, U, N, pick, jit } = Wereld.T, st = this.st = {};
    st.red = jit(pick([[186, 38, 40], [214, 90, 50], [225, 110, 70], [150, 25, 30]]), 10); st.grn = jit(pick([[22, 112, 72], [20, 150, 95], [10, 90, 50], [50, 140, 80]]), 10);
    st.lt = jit(pick([[214, 200, 168], [245, 245, 240], [235, 220, 190], [190, 175, 145]]), 8); st.dk = jit(pick([[30, 29, 29], [45, 45, 50], [18, 18, 20], [60, 56, 54]]), 5);
    st.wire = jit(pick([[178, 180, 182], [120, 120, 122], [225, 225, 225], [70, 70, 72]]), 8); st.ww = U(.35, .9); st.sur = jit(pick([[26, 26, 28], [20, 20, 60], [140, 20, 25], [70, 70, 75]]), 6); st.wall = jit(pick([[96, 88, 80], [210, 205, 195], [130, 90, 55], [40, 40, 45]]), 10);
    st.lx = U(-1, 1) * 200; st.ly = U(-250, 150); st.fall = U(500, 2500); st.g = U(.5, 1.25); st.tint = [U(.9, 1.1), 1, U(.85, 1.12)]; st.tex = U(3, 22);
    st.foto = rnd() < .4; st.fc = U(.8, 1.25); st.fl = U(-20, 20); const holes = []; for (let i = 0; i < U(0, 90); i++) { const p = polar(U(0, 360), Math.abs(N()) * 70 + (rnd() < .4 ? 70 : 0)); holes.push([p[0], p[1], U(.6, 2.2), U(-40, 30)]); }
    const g = this.bg.getContext('2d', { willReadFrequently: true }), w = this.width, h = this.height, im = g.createImageData(w, h), d = im.data;
    const ring = Wereld.T.echt, kamer = ring && this.kamer(), M = ring ? { tIn: R.tIn - U(-.2, 1.8), tOut: R.tOut + U(-.2, 1.2), dIn: R.dIn - U(-.2, 1.8), dOut: R.dOut + U(-.2, 1.6) } : R; this.ringen = ring ? [M.tIn - R.tIn, M.tOut - R.tOut, M.dIn - R.dIn, M.dOut - R.dOut] : undefined; if (ring) { st.foto = rnd() < .15; if (st.foto) this.ringen = undefined; st.cijferring = rnd() < .7 ? U(205, 220) : 0; }
    const col = (x, y) => {
      const r = Math.hypot(x, y); if (ring && r > R.board) return kamer(x, y); if (st.cijferring && Math.abs(r - st.cijferring) < 1.6) return [225, 225, 225]; if (st.foto && r < 224) { const F = fotoData, i = (Math.min(F.height - 1, (y / FM + .5) * F.height | 0) * F.width + Math.min(F.width - 1, (x / FM + .5) * F.width | 0)) * 4; return [0, 1, 2].map(k => (F.data[i + k] - 110) * st.fc + 110 + st.fl); } if (r > 345) return st.wall; if (r > R.board) return st.sur;
      const a = (Math.atan2(x, -y) * 57.29578 + 369) % 360, i = Math.floor(a / 18), k = i % 2;
      if ((r > R.outer - .7 && r < 176 && Math.min(a % 18, 18 - a % 18) * r / 57.3 < st.ww) || [R.bull, R.outer, M.tIn, M.tOut, M.dIn, M.dOut].some(q => Math.abs(r - q) < st.ww)) return st.wire;
      if (r > M.dOut) return st.dk; if (r < R.bull) return st.red; if (r < R.outer) return st.grn;
      if ((r > M.tIn && r < M.tOut) || r > M.dIn) return k ? st.grn : st.red; return k ? st.lt : st.dk;
    };
    const lf = [...Array(6)].map(() => [U(-.05, .05), U(-.05, .05), U(0, 6), U(2, 9)]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = this.ray(x + .5, y + .5), c = col(...p), l = st.g * (ring ? Math.max(.5, 1.1 - Math.hypot(p[0] - st.lx, p[1] - st.ly) / st.fall / 1.5) : 1.1 - Math.hypot(p[0] - st.lx, p[1] - st.ly) / st.fall); let t = (rnd() - .5) * st.tex;
      for (const q of lf) t += Math.sin(p[0] * q[0] + p[1] * q[1] + q[2]) * q[3] * .4;
      const i = (y * w + x) * 4; for (let k = 0; k < 3; k++) d[i + k] = (c[k] + t) * l * st.tint[k]; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    for (const q of holes) this.gat(q);
    g.fillStyle = '#ddd'; g.font = '600 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; if (!st.foto) ORDER.forEach((n, i) => { const p = this.P(...polar(i * 18, 197), 0); g.fillText(n, p[0], p[1]); });
    if (ring && !st.foto && rnd() < .7) { const t = pick(['WINNER', 'DARTS', 'ARROWS', 'BULLS']); g.fillStyle = css(st.lt); [...t].forEach((c, i) => { const p = this.P(...polar((i - (t.length - 1) / 2) * 8, 186), 0); g.font = `900 ${15 * p[2]}px Arial`; g.fillText(c, p[0], p[1]); }); }
    this.kit(Wereld.T);
  }
  /** Kleine bolling die na het rechttrekken nog over is. */
  krom() {
    const { N } = Wereld.T, L = { soort: 'bol', k1: N() * .012, k2: N() * .006 }, P = this.P, ray = this.ray, f = Wereld.T.f, a = this.width / 2, b = this.height / 2;
    this.P = (x, y, z) => { const p = P(x, y, z), q = buig(L, (p[0] - a) / f, (p[1] - b) / f); return [q[0] * f + a, q[1] * f + b, p[2]]; };
    this.ray = (u, v) => { const x = (u - a) / f, y = (v - b) / f; let X = x, Y = y; for (let i = 0; i < 3; i++) { const r = X * X + Y * Y, s = 1 + r * (L.k1 + r * L.k2); X = x / s; Y = y / s; } return ray(X * f + a, Y * f + b); };
  }
  /** Wat er rond het bord te zien is: ledring of surround, wandlatten of een gewone muur, en onderaan de vloer. */
  kamer() {
    const { U, pick, jit, rnd } = Wereld.T, hout = jit(pick([[120, 96, 84], [150, 120, 95], [95, 78, 70], [175, 150, 125]]), 10), gleuf = jit([20, 20, 22], 5), vloer = jit(pick([[140, 85, 65], [165, 110, 80], [110, 100, 95]]), 10), muur = jit(pick([[210, 205, 195], [96, 88, 80], [60, 62, 66]]), 10);
    const lat = rnd() < .7, per = U(28, 60), breed = U(.55, .8), x0 = U(0, 60), rand = pick([0, 0, 1, 1, 2]), surr = jit(pick([[235, 235, 232], [235, 235, 232], [30, 30, 32]]), 6), dik = U(260, 345), grond = rnd() < .7 ? U(520, 1100) : 1e9, led = U(300, 330), nerf = U(4, 22), f1 = U(.15, .5), f2 = U(.004, .02);
    return (x, y) => {
      const r = Math.hypot(x, y); if (rand && r < dik) return surr; if (rand === 2 && r > led && r < led + 12) return [255, 252, 245];
      if (y > grond) { const p = Math.floor(x / 90 + Math.floor(y / 400) * .4) % 3; return vloer.map(v => v * (1 + p * .06) + Math.sin(x * .3 + Math.sin(y * .02) * 3) * 6); }
      if (!lat) return muur; const q = ((x + x0) % per + per) % per / per; if (q > breed) return gleuf;
      const n = Math.sin(x * f1 + Math.sin(y * f2 + Math.floor((x + x0) / per) * 9) * 4) * nerf; return hout.map(v => v + n);
    };
  }
  gat(q) { const g = this.bg.getContext('2d'), p = this.P(q[0], q[1], 0); g.fillStyle = q[3] < 0 ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(p[0], p[1], q[2] * p[2], 0, 7); g.fill(); }
  /** Een andere set pijlen, met eigen schaduwen. */
  kit(T = this.T) {
    const { rnd, U, pick, jit } = T, G = [165, 170, 176], s = this.ds = {};
    s.need = jit(pick([G, G, [70, 70, 74], [25, 25, 28], [200, 165, 80], [215, 218, 222]]), 10); s.nw = U(1.7, 2.5); s.nl = U(3, 34); s.bl = U(38, 56); s.bw = U(5.6, 8);
    s.bar = jit(pick([[139, 144, 150], [90, 94, 100], [40, 40, 44], [180, 150, 80], [200, 204, 208], [110, 60, 60]]), 12); s.groove = U(.4, .95); s.gp = U(3, 8); s.sl = U(25, 48); s.sw = U(4, 6);
    s.sh = pick([[23, 24, 26], [230, 230, 230], [190, 30, 30], [30, 70, 190], [120, 120, 125]]); s.fr = U(14, 21); s.fl = U(32, 46);
    s.fa = pick([[29, 99, 216], [240, 240, 238], [20, 20, 22], [200, 40, 40], [40, 160, 90], [240, 200, 40]]); s.fb = rnd() < .6 ? s.fa : pick([[240, 240, 238], [20, 20, 22], [150, 150, 150]]);
    s.glans = U(0, .7); s.gp2 = U(-.35, .35); s.zacht = rnd() < .5 ? U(1, 7) : 0; s.shadows = [...Array(rnd() < .15 ? 0 : rnd() < .6 ? 1 : 2)].map(() => [U(-.6, .6), U(-.3, .7), U(.12, .5)]); 
    if (T.echt) { // donker, doorzichtig en vaak wat langer; ledlicht van alle kanten geeft veel vage schaduwen
      if (rnd() < .6) { s.fa = jit(pick([[22, 22, 26], [40, 36, 44], [55, 50, 45], [30, 40, 70]]), 5); s.fb = rnd() < .7 ? s.fa : jit([70, 60, 80], 15); s.bar = jit(pick([[40, 40, 44], [70, 66, 60], [25, 25, 28], [120, 110, 90]]), 8); s.sh = [23, 24, 26]; }
      s.door = rnd() < .45 ? U(.35, .85) : 1; s.druk = rnd() < .6 ? jit(pick([[190, 180, 70], [180, 90, 170], [120, 200, 160], [200, 200, 200]]), 15) : null; if (rnd() < .35) s.fl *= U(1.1, 1.35);
      if (rnd() < .6) { s.zacht = U(3, 9); s.shadows = Array.from({ length: U(2, 6) | 0 }, (_, i) => { const a = U(0, 6.28); return [Math.cos(a) * U(.3, .9), Math.sin(a) * U(.3, .9), U(.03, .12)]; }); }
    }
    s.len = s.nl + s.bl + s.sl + s.fl * .8;
  }
  draw() {}
  pijl(x, y) { const { N, rnd, ring } = this.T; if (ring) return { x, y, tx: N() * .17, ty: -.05 + N() * .16, rot: rnd() * 1.6 }; return { x, y, tx: N() * .12, ty: -.08 + N() * .13, rot: rnd() * 1.6 }; }
  /** Bord met de pijlen die er nu in zitten; hoeft alleen opnieuw als daar iets aan verandert. */
  vast() {
    const g = this.stil.getContext('2d', { willReadFrequently: true }); g.filter = 'none'; g.drawImage(this.bg, 0, 0);
    this.teken(g, this.darts);
    if (this.bl > .25) { g.filter = `blur(${this.bl}px)`; g.drawImage(this.stil, 0, 0); g.filter = 'none'; }
  }
  teken(g, darts, schaduw = true) {
    const P = this.P, s = this.ds, st = this.st;
    const poly = (p, c) => { g.fillStyle = c; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); };
    const seg = (a, b, wa, wb, c) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, A = wa * a[2] / 2, B = wb * b[2] / 2; poly([[a[0] + nx * A, a[1] + ny * A], [b[0] + nx * B, b[1] + ny * B], [b[0] - nx * B, b[1] - ny * B], [a[0] - nx * A, a[1] - ny * A]], c); };
    /** Teken alleen rond deze punten. Een zachte schaduw over het hele beeld is erg traag. */
    const vak = (p, mm, px) => {
      const r = Math.max(...p.map(q => q[2])) * mm + px, X = p.map(q => q[0]), Y = p.map(q => q[1]), x = Math.floor(Math.min(...X) - r), y = Math.floor(Math.min(...Y) - r);
      g.beginPath(); g.rect(x, y, Math.ceil(Math.max(...X) + r) - x, Math.ceil(Math.max(...Y) + r) - y); g.clip();
    };
    const e1 = s.nl, e2 = e1 + s.bl, e3 = e2 + s.sl, L = e3 + s.fl * .75, lit = (c, k) => css(c.map((v, i) => v * k * Math.min(1.15, st.g) * st.tint[i]));
    for (const pass of schaduw ? [0, 1] : [1]) for (const d of darts) {
      const at = z => [d.x + d.tx * z, d.y + d.ty * z, z + (d.uit || 0)], Q = z => P(...at(z));
      if (!pass) { g.filter = s.zacht ? `blur(${s.zacht}px)` : 'none'; for (const h of s.shadows) { const S = z => { const p = at(z); return P(p[0] + z * h[0], p[1] + z * h[1], 0); }; g.save(); vak([S(0), S(L)], s.fr * 2, s.zacht * 3 + 4); g.globalAlpha = h[2]; seg(S(0), S(e3), 2.2, 6, '#000'); seg(S(e3 - 8), S(L), 16, 2 * s.fr * .8, '#000'); g.restore(); } g.filter = 'none'; continue; }
      seg(Q(0), Q(e1), s.nw * .7, s.nw, lit(s.need, 1)); seg(Q(e1), Q(e2), s.bw * .9, s.bw, lit(s.bar, 1));
      for (let z = e1 + 3; z < e2 - 2; z += s.gp) seg(Q(z), Q(z + s.gp * .35), s.bw * .95, s.bw * .95, lit(s.bar, s.groove));
      if (s.glans) { const a = Q(e1), b = Q(e2), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = s.gp2 * s.bw * a[2], n = [-(b[1] - a[1]) / l * o, (b[0] - a[0]) / l * o]; g.globalAlpha = s.glans; seg([a[0] + n[0], a[1] + n[1], a[2]], [b[0] + n[0], b[1] + n[1], b[2]], s.bw * .18, s.bw * .18, lit([235, 238, 242], 1)); g.globalAlpha = 1; }
      seg(Q(e2), Q(e3), s.sw, s.sw * .9, lit(s.sh, 1));
      for (let k = 0; k < 4; k++) { const a = d.rot + k * Math.PI / 2, u = Math.cos(a), v = Math.sin(a), f = (z, r) => { const p = at(z); return P(p[0] + u * r, p[1] + v * r, p[2]); }; g.globalAlpha = s.door ?? 1; poly([f(e3 - 10, 1), f(e3 + 2, s.fr * .95), f(L - 3, s.fr), f(L, 1)], lit(k % 2 ? s.fa : s.fb, k < 2 ? 1 : .8)); g.globalAlpha = 1; if (s.druk) for (const [a1, b1, a2, b2] of [[e3, .2, L - 4, .85], [e3 + 6, .7, L - 10, .3]]) { const p = f(a1, s.fr * b1), q = f(a2, s.fr * b2); seg(p, q, .8, 1.4, lit(s.druk, k < 2 ? 1 : .7)); } }
    }
  }
  /** Zet het beeld van dit moment klaar: verschuiving, schaduw, vliegende pijl en iemand voor het bord. */
  beeld(tril = 0) {
    const g = this.ctx, w = this.width, h = this.height, { N } = this.T; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    const sx = this.shift[0] + N() * tril, sy = this.shift[1] + N() * tril, c = this.P(0, 0, 0);
    g.drawImage(this.stil, 0, 0); g.translate(c[0] + sx, c[1] + sy); g.rotate(this.rot); g.translate(-c[0], -c[1]); g.drawImage(this.stil, 0, 0); if (this.fly) this.teken(g, [this.fly], false); g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.shade) { const [x, y, r, a] = this.shade, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(0,0,0,${a})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
    const p = this.person; if (p) {
      g.fillStyle = css(p.kleur); g.beginPath(); g.ellipse(p.x, p.y, p.b, h * .75, .1 * p.kant, 0, 7); g.fill();
      if (p.hand) { const [a, b] = p.hand; g.lineCap = 'round'; g.strokeStyle = css(p.kleur); g.lineWidth = 70; g.beginPath(); g.moveTo(p.x, p.y - 40); g.lineTo(a, b); g.stroke(); g.fillStyle = css(p.huid); g.beginPath(); g.arc(a, b, 34, 0, 7); g.fill(); }
    }
  }
  grab = (a, b, sw, sh, w, h) => {
    const c = w > 200 ? this.g1 ??= doek(w, h) : this.g2 ??= doek(w, h); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'medium'; x.drawImage(this.canvas, a, b, sw, sh, 0, 0, w, h);
    const im = x.getImageData(0, 0, w, h), d = im.data, n = this.ruis, z = this.nz * Math.min(1, .15 + w / sw), G = this.gain, r = G * (1 + this.warm), l = G * (1 - this.warm); let o = this.T.rnd() * 65536 | 0;
    for (let i = 0; i < d.length; i += 4) { const t = n[o = (o * 5 + 1) & 65535] * z; d[i] = d[i] * r + t; d[i + 1] = d[i + 1] * G + t + n[(i * 7) & 65535] * z * .3; d[i + 2] = d[i + 2] * l + t; }
    return im;
  };
}

/** Speelt beurten na en geeft terug wat er echt gebeurde. stap(ms) wordt bij elk beeld aangeroepen. */
export function speel(W, beurten, stap, log) {
  const { rnd, U, N, pick } = W.T; let t = 0;
  const wacht = (ms, elk) => { const eind = t + ms; while (t < eind) { elk?.(1 - (eind - t) / ms); W.beeld(W.tril || 0); stap(t); t += W.stap || 75; } };
  wacht(900);
  for (let b = 0; b < beurten; b++) {
    if (rnd() < .5) W.kit(); const dicht = rnd() < .55, basis = rnd() < .5 ? [0, -103] : polar(U(0, 360), Math.sqrt(rnd()) * 150), sp = W.T.ring && rnd() < .4 ? U(2, 7) : U(6, 24);
    if (rnd() < .4) { W.shade = rnd() < .5 ? null : [U(0, W.width), U(0, W.height), U(250, 700), U(.08, .32)]; }
    log.beurt();
    for (let k = 0; k < 3; k++) {
      let p; do p = dicht ? [basis[0] + N() * sp, basis[1] + N() * sp] : polar(U(0, 360), Math.sqrt(rnd()) * 182); while (Math.hypot(...p) > 190);
      const d = W.pijl(...p);
      W.fly = { ...d, uit: 260 }; W.beeld(); stap(t); t += 75; W.fly = null;
      if (k && rnd() < .25) { const o = pick(W.darts); if (Math.hypot(o.x - d.x, o.y - d.y) < 30) { o.tx += N() * .05; o.ty += N() * .05; } } // vorige pijl wordt aangetikt
      W.darts.push(d); W.vast(); log.pijl(d, t); W.tril = 1.6; wacht(225); W.tril = 0;
      W.gain *= 1 + N() * .008; wacht(rnd() < .12 ? U(100, 260) : U(600, 1900));
      if (rnd() < .15) W.gain *= 1 + N() * .05; // camera regelt het licht bij
    }
    wacht(U(500, 1200)); log.vol(t);
    // speler loopt naar het bord en trekt de pijlen er een voor een uit
    const kant = rnd() < .5 ? -1 : 1, start = kant < 0 ? -260 : W.width + 260, c = W.P(0, 0, 0), doel = c[0] + kant * U(60, 420); const pr = W.person = { x: start, y: W.height * .8, b: U(130, 230), kant, kleur: [U(10, 220), U(10, 200), U(10, 220)], huid: pick([[224, 172, 140], [120, 80, 60], [180, 130, 100]]) };
    wacht(U(450, 900), f => { pr.x = start + (doel - start) * f; });
    while (W.darts.length) {
      const d = W.darts[0], q = W.P(d.x, d.y, 70); wacht(U(150, 400), f => { pr.hand = [q[0] + kant * 200 * (1 - f), q[1] + 60 * (1 - f)]; });
      W.darts.shift(); W.gat([d.x, d.y, U(.6, 1.6), rnd() < .7 ? -1 : 1]); W.vast(); wacht(U(80, 300)); if (rnd() < .2) wacht(U(300, 900));
    }
    pr.hand = null; if (rnd() < .5) { W.shift = [W.shift[0] + N() * .8, W.shift[1] + N() * .8]; W.rot += N() * .0012; } // bord of toestel verschuift iets
    W.gain = Math.min(1.25, Math.max(.8, W.gain * (1 + N() * .04))); W.warm = Math.max(-.05, Math.min(.05, W.warm + N() * .01));
    const van = pr.x; wacht(U(400, 900), f => { pr.x = van + (start - van) * f; }); W.person = null; log.leeg(t); wacht(U(1300, 2800)); log.einde(t);
  }
}
