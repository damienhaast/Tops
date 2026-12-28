// Meet de herkenning op de echte foto's in training/fotos (staan niet in git). Alleen om te meten, nooit om op te trainen.
import { label, polar } from '../app/js/spel/bord.js';
import { ANCHORS, solveH, apply, inv } from '../app/js/herkenning/geometrie.js';
import { calibrate } from '../app/js/herkenning/bord-zoeken.js';
import { Tracker } from '../app/js/herkenning/pijlen-volgen.js';
import { projectie } from '../app/js/herkenning/bord-stand.js';
import { naarBol, naarRecht, Rechttrekker } from '../app/js/herkenning/lens.js';
import { maakToeval } from './wereld.js';

const MAP = '/training/fotos/', doek = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export const laad = async (reeks, i) => createImageBitmap(await (await fetch(`${MAP}${reeks}/${i}.jpg`)).blob());
const antwoorden = async () => (await fetch(MAP + 'antwoorden.json')).json();
const pixels = (bron, w, h) => { const c = doek(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'medium'; g.drawImage(bron, 0, 0, w, h); return g.getImageData(0, 0, w, h); };

/** Zoekt het bord net als Cam.find: grof op 640 px, dan fijn op 1280 px. Goed = elk ijkpunt binnen 1% van de beeldbreedte. */
export async function bord(reeks, i) {
  const f = await laad(reeks, i), { width: w, height: h } = f, echt = (await antwoorden()).reeksen[reeks].bord[i].map(([x, y]) => [x * w, y * h]);
  const kijk = (max, start) => { const k = Math.min(1, max / Math.max(w, h)), r = calibrate(pixels(f, Math.round(w * k), Math.round(h * k)), start?.map(p => p.map(v => v * k))); return { quality: r.quality, pts: r.pts.map(p => p.map(v => v / k)) }; };
  const mis = r => Math.max(...r.pts.map((p, j) => Math.hypot(p[0] - echt[j][0], p[1] - echt[j][1]))) / w * 100;
  let r = kijk(640); const grof = r.quality; if (grof >= .62) r = kijk(1280, r.pts);
  const hand = kijk(1280, echt); // vanaf de goede punten: blijft hij daar liggen?
  return { reeks, i, w, h, grof, kwaliteit: r.quality, fout: mis(r), goed: grof >= .62 && mis(r) < 1, hand: mis(hand), handKwaliteit: hand.quality };
}

/** Foto i op de plek van foto 0 leggen, aan de hand van de ijkpunten. Buiten de foto blijft foto 0 staan. */
export function recht(f, basis, van, naar) {
  const { width: w, height: h } = basis, uit = pixels(basis, w, h), src = pixels(f, f.width, f.height), W = src.width, M = inv(solveH(van, naar)), s = src.data, d = uit.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [u, v] = apply(M, x + .5, y + .5).map(q => q - .5), a = Math.floor(u), b = Math.floor(v); if (a < 0 || b < 0 || a >= W - 1 || b >= src.height - 1) continue;
    const fx = u - a, fy = v - b, i = (b * W + a) * 4, j = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) d[j + c] = (s[i + c] * (1 - fx) + s[i + 4 + c] * fx) * (1 - fy) + (s[i + W * 4 + c] * (1 - fx) + s[i + W * 4 + 4 + c] * fx) * fy;
  }
  const c = doek(w, h); c.getContext('2d').putImageData(uit, 0, 0); return c;
}

/**
 * Speelt een reeks af alsof de camera vastzit: elke foto blijft 3 seconden staan.
 * keer 0 is het kale beeld met de goede ijkpunten; daarna met ruis, wisselend licht, ijkpunten die iets verschuiven en 1,5 tot 5 seconden per foto.
 * Een pijl telt pas als hij gemeld wordt bij de foto waar hij bij kwam. In reeks 1 tot en met 3 verspringen eerdere pijlen, want de camera bewoog: dat is zwaarder dan met een vaste camera.
 */
export async function pijlen(reeks, keren) {
  const A = await antwoorden(), q = A.reeksen[reeks].bord, f = await Promise.all(q.map((_, i) => laad(reeks, i))), { width: w, height: h } = f[0];
  const fijn = q.map((p, i) => verfijnd(f[i], p.map(([x, y]) => [x * f[i].width, y * f[i].height]))), P = fijn.map(r => r.pts), vast = reeks.startsWith('4');
  const beeld = f.map((b, i) => i && !vast ? recht(b, f[0], P[i], P[0]) : b), uit = [];
  const kl = {}; // verkleinde beelden, per uitsnede
  for (const keer of keren) {
    const T = maakToeval(keer + 1), { N, rnd } = T, ruis = Float32Array.from({ length: 65536 }, () => N()), pts = P[0].map(p => p.map(v => v + (keer ? N() * w * .0008 : 0)));
    let nu = 0, licht = 1, gezien = [], staat = [], leeg = 0;
    const grab = (sx, sy, sw, sh, W, H) => {
      const k = [nu, sx, sy, sw, sh, W, H].join();
      const b = kl[k] ??= (() => { const c = doek(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'medium'; g.drawImage(beeld[nu], sx, sy, sw, sh, 0, 0, W, H); return g.getImageData(0, 0, W, H); })();
      const im = new ImageData(new Uint8ClampedArray(b.data), W, H); if (!keer) return im;
      const z = 3 * Math.min(1, .15 + W / sw), d = im.data; let o = rnd() * 65536 | 0;
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * licht + ruis[o = (o * 5 + 1) & 65535] * z;
      return im;
    };
    const tr = new Tracker({ grab, pts, ringen: fijn[0].lens?.ringen, vw: w, vh: h, onDart: d => gezien.push(d), onCleared: () => leeg++, onState: s => staat.push(s) });
    const u = { reeks, keer, goed: 0, gemist: 0, vak: 0, extra: 0, stap: [] }; let t = 0;
    for (nu = 0; nu < f.length; nu++) {
      gezien = []; staat = []; leeg = 0; if (keer) licht = 1 + N() * .02;
      for (const eind = t + (keer ? 1500 + rnd() * 3500 : 3000); t < eind; t += 75) tr.tick(t);
      const over = gezien.map(d => ({ naam: label(d), x: d.x, y: d.y, twijfel: d.doubt })), wil = A.nieuwe_pijl[nu];
      u.stap.push({ wil, zag: over.slice(), eind: tr.state, leeg });
      if (wil) { const i = over.findIndex(d => d.naam === wil); if (i >= 0) { u.goed++; over.splice(i, 1); } else if (over.length) { u.vak++; over.shift(); } else u.gemist++; }
      u.extra += over.length;
    }
    uit.push(u);
  }
  return uit;
}

/** Maakt een foto kunstmatig bol, zoekt daarin het bord en de bolling, trekt hem weer recht en vergelijkt met de echte foto. */
export async function bol(reeks, i, soort, k1, k2) {
  const foto = await laad(reeks, i), { width: w, height: h } = foto, M = Math.max(w, h), goed = verfijnd(foto, (await antwoorden()).reeksen[reeks].bord[i].map(([x, y]) => [x * w, y * h])), echt = goed.pts;
  // het echte beeld is recht met brandpunt f0; reken het om naar een lens met deze bolling
  const f0 = goed.f * M, L = { soort, k1, k2, f: f0, fr: f0 }, s = pixels(foto, w, h), d = new ImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = naarRecht(L, w, h, x + .5, y + .5), j = (y * w + x) * 4; d.data[j + 3] = 255; if (!q) continue; const u = q[0] - .5, v = q[1] - .5, a = Math.floor(u), b = Math.floor(v); if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) continue;
    const e = u - a, g = v - b, o = (b * w + a) * 4; for (let c = 0; c < 3; c++) d.data[j + c] = (s.data[o + c] * (1 - e) + s.data[o + 4 + c] * e) * (1 - g) + (s.data[o + w * 4 + c] * (1 - e) + s.data[o + w * 4 + 4 + c] * e) * g;
  }
  const c = doek(w, h); c.getContext('2d').putImageData(d, 0, 0); const krom = echt.map(p => naarBol(L, w, h, ...p));
  const kijk = (max, start) => { const k = Math.min(1, max / M), r = calibrate(pixels(c, Math.round(w * k), Math.round(h * k)), start?.map(p => p.map(v => v * k)), true); return { ...r, pts: r.pts.map(p => p.map(v => v / k)), ruw: r.ruw?.map(p => p.map(v => v / k)) }; };
  const g = kijk(640), r = kijk(1280, g.pts); if (!r.lens) return { reeks, i, soort, k1, mislukt: true, grof: g.quality };
  // rechttrekken met de gevonden lens, naar hetzelfde brandpunt als de echte foto
  const V = { soort: r.lens.soort, k1: r.lens.k1, k2: r.lens.k2, f: r.lens.f * M, fr: f0 }; let krul = 0, zonder = 0, n = 0;
  // hoeveel wijkt het bord (en 2 cm eromheen) na het rechttrekken af, in mm? Eerst de verschuiving en schaal eruit via de gevonden stand.
  const H0 = solveH(ANCHORS, r.lens && ANCHORS.map(p => { const q = projectie(r.lens, w, h, ...p); return naarRecht(V, w, h, ...q); })), Hi = inv(H0), Hk = inv(solveH(ANCHORS, krom)), He = solveH(ANCHORS, echt);
  for (let a = 0; a < 360; a += 10) for (const R of [16, 60, 103, 140, 166, 190]) { const p = polar(a, R), z = naarBol(L, w, h, ...apply(He, ...p)); if (z[0] < 0 || z[1] < 0 || z[0] > w || z[1] > h) continue; const t = apply(Hi, ...naarRecht(V, w, h, ...z)), o = apply(Hk, ...z); n++; krul = Math.max(krul, Math.hypot(t[0] - p[0], t[1] - p[1])); zonder = Math.max(zonder, Math.hypot(o[0] - p[0], o[1] - p[1])); }
  // en klopt het beeld zelf, op de videokaart en zonder?
  const beeld = zonderGL => { const T = new Rechttrekker(V, w, h, zonderGL), t0 = performance.now(), u = pixels(T.zet(c), w, h).data; return { gl: !!T.gl, ms: performance.now() - t0, u }; }, A = beeld(false), B = beeld(true); let vs = 0, gb = 0, m = 0;
  for (let y = h * .35 | 0; y < h * .65; y += 3) for (let x = w * .2 | 0; x < w * .8; x += 3) { const j = (y * w + x) * 4 + 1; m++; vs += Math.abs(A.u[j] - s.data[j]); gb += Math.abs(A.u[j] - B.u[j]); }
  return { reeks, i, soort, k1, k2, gevonden: r.lens.soort, g1: +r.lens.k1.toFixed(3), g2: +r.lens.k2.toFixed(3), f: +(r.lens.f * M / f0).toFixed(3), grof: +g.quality.toFixed(2), px: +r.fout.toFixed(2), zonder: +zonder.toFixed(1), krul: +krul.toFixed(2), gl: A.gl, beeldfout: +(vs / m).toFixed(1), glVerschil: +(gb / m).toFixed(2) };
}
/** De goede ijkpunten uit antwoorden.json, precies gelegd zoals de app dat doet. */
const verfijnd = (foto, pts) => { const M = Math.max(foto.width, foto.height), k = Math.min(1, 1280 / M), r = calibrate(pixels(foto, Math.round(foto.width * k), Math.round(foto.height * k)), pts.map(p => p.map(v => v * k))); return { ...r, pts: r.pts.map(p => p.map(v => v / k)) }; };
