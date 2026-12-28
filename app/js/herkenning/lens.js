// Bolling van een brede lens: rekenen met de lens, en het beeld rechttrekken met een vaste tabel.
// Soorten: 'recht' (geen bolling), 'bol' (k1 en k2) en 'visoog' (Kannala-Brandt, ook met k1 en k2).

/** Van een recht punt (gedeeld door de diepte) naar de plek waar de lens het echt afbeeldt. */
export function buig({ soort, k1 = 0, k2 = 0 }, x, y) {
  if (soort === 'bol') { const r = x * x + y * y, s = 1 + r * (k1 + r * k2); return [x * s, y * s]; }
  if (soort === 'visoog') { const r = Math.hypot(x, y); if (r < 1e-9) return [x, y]; const t = Math.atan(r), q = t * t, s = t * (1 + q * (k1 + q * k2)) / r; return [x * s, y * s]; }
  return [x, y];
}
/** Andersom: van de plek in het bolle beeld naar het rechte punt. Geeft null als dat punt niet bestaat. */
export function strek(lens, x, y) {
  if (!lens || lens.soort === 'recht') return [x, y];
  const d = Math.hypot(x, y); if (d < 1e-9) return [x, y];
  let a = 0, b = 6; const f = r => buig(lens, r, 0)[0];
  for (let r = .05, v = 0; r <= 6; r += .05) { const n = f(r); if (n <= v) { b = r; break; } v = n; if (n >= d) { b = r; break; } } // tot waar de lens oploopt
  if (f(b) < d) return null;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) < d) a = m; else b = m; }
  return [x / d * b, y / d * b];
}
/** Pixel in het rechte beeld (brandpunt fr) naar pixel in het bolle beeld, en terug. */
export const naarBol = (L, w, h, x, y) => { const q = buig(L, (x - w / 2) / L.fr, (y - h / 2) / L.fr); return [q[0] * L.f + w / 2, q[1] * L.f + h / 2]; };
export const naarRecht = (L, w, h, x, y) => { const q = strek(L, (x - w / 2) / L.f, (y - h / 2) / L.f); return q && [q[0] * L.fr + w / 2, q[1] * L.fr + h / 2]; };

/** Tabel met per pixel van het rechte beeld de plek in het bolle beeld (x, y). Hoeft maar een keer per lens. */
export function tabel(L, w, h) {
  const t = new Float32Array(w * h * 2);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 2) { const q = naarBol(L, w, h, x + .5, y + .5); t[i] = q[0]; t[i + 1] = q[1]; }
  return t;
}
/** Trekt elk beeld recht. Op de videokaart als dat kan, anders met gewoon rekenwerk. */
export class Rechttrekker {
  constructor(L, w, h, zonderGL) {
    Object.assign(this, { w, h, tab: tabel(L, w, h), canvas: Object.assign(document.createElement('canvas'), { width: w, height: h }) });
    if (!zonderGL) try { this.gl = this.opzet(); } catch { this.gl = null; }
    if (!this.gl) { if (!zonderGL) this.canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }); this.g = this.canvas.getContext('2d', { willReadFrequently: true }); this.in = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true }); this.uit = this.g.createImageData(w, h); }
  }
  opzet() {
    const g = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false }); if (!g || Math.max(this.w, this.h) > g.getParameter(g.MAX_TEXTURE_SIZE)) return null;
    const p = g.createProgram(), sh = (t, s) => { const q = g.createShader(t); g.shaderSource(q, s); g.compileShader(q); g.attachShader(p, q); };
    sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}');
    sh(g.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;uniform sampler2D b;uniform highp sampler2D t;out vec4 o;void main(){vec2 m=vec2(${this.w}.,${this.h}.);vec2 q=texelFetch(t,ivec2(gl_FragCoord.x,m.y-gl_FragCoord.y),0).xy/m;o=q.x<0.||q.y<0.||q.x>1.||q.y>1.?vec4(0.,0.,0.,1.):vec4(texture(b,q).rgb,1.);}`);
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return null; g.useProgram(p);
    const tex = (n, f) => { const q = g.createTexture(); g.activeTexture(g.TEXTURE0 + n); g.bindTexture(g.TEXTURE_2D, q); for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, f); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); };
    tex(1, g.NEAREST); g.texImage2D(g.TEXTURE_2D, 0, g.RG32F, this.w, this.h, 0, g.RG, g.FLOAT, this.tab); tex(0, g.LINEAR);
    g.uniform1i(g.getUniformLocation(p, 'b'), 0); g.uniform1i(g.getUniformLocation(p, 't'), 1); g.viewport(0, 0, this.w, this.h);
    return g.getError() ? null : g;
  }
  /** Zet een nieuw beeld recht en geeft het canvas terug. */
  zet(bron) {
    const { w, h, gl: g } = this;
    if (g && !g.isContextLost()) { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, bron); g.drawArrays(g.TRIANGLES, 0, 3); return this.canvas; }
    this.in.drawImage(bron, 0, 0, w, h); const s = this.in.getImageData(0, 0, w, h).data, d = this.uit.data, t = this.tab;
    for (let i = 0, j = 0; j < d.length; i += 2, j += 4) {
      const x = t[i] - .5, y = t[i + 1] - .5; d[j + 3] = 255; if (x < -.5 || y < -.5 || x > w - .5 || y > h - .5) { d[j] = d[j + 1] = d[j + 2] = 0; continue; }
      const X = Math.min(w - 2, Math.max(0, Math.floor(x))), Y = Math.min(h - 2, Math.max(0, Math.floor(y))), a = Math.min(1, Math.max(0, x - X)), b = Math.min(1, Math.max(0, y - Y)), q = (Y * w + X) * 4, r = q + w * 4;
      for (let c = 0; c < 3; c++) d[j + c] = (s[q + c] * (1 - a) + s[q + 4 + c] * a) * (1 - b) + (s[r + c] * (1 - a) + s[r + 4 + c] * a) * b + .5;
    }
    this.g.putImageData(this.uit, 0, 0); return this.canvas;
  }
}
