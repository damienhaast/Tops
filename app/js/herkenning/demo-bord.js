// Demo-bord: een nagemaakte camera op een nagemaakt bord. De herkenning krijgt precies dezelfde soort beelden als van een echte camera.
import { R, ORDER, polar } from '../spel/bord.js';

export class SimCamera {
  constructor({ width = 1280, height = 720, yaw = -34, pitch = -20, roll = 1.5, dist = 760, f = 1050, light = 1, noise = 0 } = {}) {
    Object.assign(this, { width, height, noise, darts: [], light });
    const c = Math.cos, s = Math.sin, a = yaw * Math.PI / 180, b = pitch * Math.PI / 180, r = roll * Math.PI / 180;
    // camera kijkt vanaf (yaw, pitch) naar de bull; bordas z wijst naar de werper
    const n = [s(a) * c(b), s(b), c(a) * c(b)], z = n.map(v => -v);
    let x = [z[2], 0, -z[0]].map(v => -v), l = Math.hypot(...x); x = x.map(v => v / l);
    if (x[0] < 0) x = x.map(v => -v);
    let y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    if (y[1] < 0) y = y.map(v => -v);
    const X = x.map((v, i) => v * c(r) + y[i] * s(r)), Y = y.map((v, i) => v * c(r) - x[i] * s(r));
    this.pos = n.map(v => v * dist);
    this.P = (px, py, pz) => { const d = [px - this.pos[0], py - this.pos[1], pz - this.pos[2]], q = [X, Y, z].map(k => k[0] * d[0] + k[1] * d[1] + k[2] * d[2]); return [f * q[0] / q[2] + width / 2, f * q[1] / q[2] + height / 2, f / q[2]]; };
    this.ray = (u, v) => { const g = [(u - width / 2) / f, (v - height / 2) / f, 1], d = [0, 1, 2].map(i => X[i] * g[0] + Y[i] * g[1] + z[i] * g[2]), t = -this.pos[2] / d[2]; return [this.pos[0] + d[0] * t, this.pos[1] + d[1] * t]; };
    this.canvas = Object.assign(document.createElement('canvas'), { width, height });
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.bg = Object.assign(document.createElement('canvas'), { width, height });
    this.paint(); this.draw();
  }
  paint() {
    const { width: w, height: h } = this, g = this.bg.getContext('2d'), im = g.createImageData(w, h), d = im.data;
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const col = (x, y) => {
      const r = Math.hypot(x, y), a = (Math.atan2(x, -y) * 57.29578 + 369) % 360, i = Math.floor(a / 18), k = i % 2;
      if (r > 345) return [96, 88, 80];
      if (r > R.board) { const e = 26 + 14 * Math.max(0, 1 - Math.abs(r - 285) / 60); return [e, e, e + 2]; }
      const wire = r > R.outer - .7 && r < 176 && Math.min(a % 18, 18 - a % 18) * r / 57.3 < .65;
      if (wire || [R.bull, R.outer, R.tIn, R.tOut, R.dIn, R.dOut].some(q => Math.abs(r - q) < .7)) return [178, 180, 182];
      if (r > R.dOut) return [24, 24, 25];
      if (r < R.bull) return [186, 38, 40]; if (r < R.outer) return [22, 112, 72];
      if ((r > R.tIn && r < R.tOut) || r > R.dIn) return k ? [22, 112, 72] : [186, 38, 40];
      return k ? [214, 200, 168] : [30, 29, 29];
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let c = [0, 0, 0]; for (const [a, b] of [[.25, .25], [.75, .75]]) { const q = col(...this.ray(x + a, y + b)); for (let i = 0; i < 3; i++) c[i] += q[i] / 2; }
      const [bx, by] = this.ray(x, y), l = this.light * (1.08 - Math.hypot(bx - 60, by + 160) / 1500), t = (rnd() - .5) * 13, i = (y * w + x) * 4;
      d[i] = c[0] * l + t; d[i + 1] = c[1] * l + t; d[i + 2] = c[2] * l + t; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    g.fillStyle = '#d5d5d2'; g.font = '600 30px Archivo, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    ORDER.forEach((n, i) => {
      const [x, y] = polar(i * 18, 197), o = this.P(x, y, 0), ux = polar(i * 18 + 90, 1), a = this.P(x + ux[0], y + ux[1], 0), uy = polar(i * 18 + 180, 1), b = this.P(x + uy[0], y + uy[1], 0);
      g.setTransform(a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]); g.fillText(n, 0, 0);
    });
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  /** Gooi een pijl op (x, y) in mm. */
  throw(x, y) { const j = () => (Math.random() - .5); this.darts.push({ x, y, tx: j() * .22, ty: -.1 + j() * .2, rot: Math.random() * 1.5, hue: '#1d63d8' }); this.draw(); }
  clear() { this.darts = []; this.draw(); }
  draw() {
    const g = this.ctx, P = this.P; g.drawImage(this.bg, 0, 0);
    const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); };
    const seg = (a, b, wa, wb, c) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, A = wa * a[2] / 2, B = wb * b[2] / 2; poly([[a[0] + nx * A, a[1] + ny * A], [b[0] + nx * B, b[1] + ny * B], [b[0] - nx * B, b[1] - ny * B], [a[0] - nx * A, a[1] - ny * A]], c); };
    for (const pass of [0, 1]) for (const d of this.darts) {
      const at = z => [d.x + d.tx * z, d.y + d.ty * z, z], Q = z => P(...at(z));
      if (!pass) { const s = z => { const [x, y] = at(z); return P(x - z * .22, y + z * .42, 0); }; g.globalAlpha = .4; seg(s(0), s(88), 2, 6, '#000'); seg(s(88), s(140), 16, 30, '#000'); g.globalAlpha = 1; continue; }
      seg(Q(0), Q(28), 1.6, 2.4, '#a9adb2'); seg(Q(28), Q(78), 6.4, 7, '#8b9096');
      for (let z = 34; z < 74; z += 6) seg(Q(z), Q(z + 2), 6.8, 6.8, '#55595e');
      seg(Q(78), Q(112), 5, 4.4, '#17181a');
      for (let k = 0; k < 4; k++) { const a = d.rot + k * Math.PI / 2, u = Math.cos(a), v = Math.sin(a), f = (z, r) => { const [x, y] = at(z); return P(x + u * r, y + v * r, z); }; poly([f(100, 1), f(112, 18), f(138, 19), f(142, 1)], k % 2 ? d.hue : '#f2f2f0'); }
    }
    if (this.noise) { const im = g.getImageData(0, 0, this.width, this.height), q = im.data; for (let i = 0; i < q.length; i += 4) { const t = (Math.random() - .5) * 2 * this.noise; q[i] += t; q[i + 1] += t; q[i + 2] += t; } g.putImageData(im, 0, 0); }
  }
}
