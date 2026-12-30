// Meet hoe goed de Tracker nagespeelde beurten volgt.
import { Wereld, speel } from './wereld.js';
import { scoreAt } from '../app/js/spel/bord.js';
import { ANCHORS, solveH, apply, inv, opMaat } from '../app/js/herkenning/geometrie.js';
import { calibrate } from '../app/js/herkenning/bord-zoeken.js';
import { Tracker, opties } from '../app/js/herkenning/pijlen-volgen.js';

/** Speelt een aantal beurten op bord `seed` en telt wat goed en fout ging. */
export function meet(seed, beurten, stand) {
  const W = new Wereld(seed, stand), wacht = []; let nu = 0; W.stap = opties.stap || (W.T.ring ? 250 : 40); // ms tussen twee beelden, zoals in de app
  const u = { wacht, pijlen: 0, gemist: 0, vak: 0, extra: 0, beurten: 0, leeg: 0, vroeg: 0 };
  let echt = [], zien = [], klaar = false, weg = false; W.beeld();
  const tr = new Tracker({ grab: W.grab, pts: W.pts, vw: W.width, vh: W.height, ringen: W.ringen, onDart: d => zien.push({ ...d, t: nu }), onCleared: () => { if (klaar) weg = true; else u.vroeg++; } });
  speel(W, beurten, t => { nu = t; tr.tick(t); }, {
    beurt() { echt = []; zien = []; klaar = weg = false; },
    pijl(d, t) { echt.push({ ...d, t }); },
    vol() {
      klaar = true; u.beurten++; const over = zien; zien = [];
      for (const e of echt) { // hoort bij de dichtstbijzijnde gemelde pijl binnen 14 mm
        u.pijlen++; let b = -1, m = 14; over.forEach((z, i) => { const q = Math.hypot(z.x - e.x, z.y - e.y); if (q < m) { m = q; b = i; } });
        if (b < 0) { u.gemist++; continue; }
        const [z] = over.splice(b, 1); wacht.push(z.t - e.t); const s = scoreAt(...opMaat(e.x, e.y, W.ringen)); if (z.seg === s.seg && z.mul === s.mul) u.vak++;
      }
      u.extra += over.length;
    },
    leeg() {},
    einde() { if (weg) u.leeg++; u.extra += zien.length; },
  });
  return u;
}

/** Hoe precies wordt de stand bepaald? Geeft per bord de grootste fout van de ijkpunten in mm, voor en na het verfijnen, en of het bord vanzelf is gevonden. */
export function stand(seed) {
  const W = new Wereld(seed), w = W.width, h = W.height; W.beeld();
  const kijk = (max, start) => { const k = max / Math.max(w, h), r = calibrate(W.grab(0, 0, w, h, Math.round(w * k), Math.round(h * k)), start?.map(p => p.map(v => v * k))); return { ...r, pts: r.pts.map(p => p.map(v => v / k)), ruw: r.ruw?.map(p => p.map(v => v / k)) }; };
  const Hi = inv(solveH(ANCHORS, W.pts.map((_, i) => W.P(...ANCHORS[i], 0)))), mis = pts => Math.max(...pts.map((p, i) => { const q = apply(Hi, ...p); return Math.hypot(q[0] - ANCHORS[i][0], q[1] - ANCHORS[i][1]); }));
  const g = kijk(640), r = kijk(1280, W.pts), a = g.quality >= .62 ? kijk(1280, g.pts) : null;
  return { seed, ruw: mis(r.ruw || r.pts), fijn: mis(r.pts), f: r.f && r.f * Math.max(w, h) / W.f, gevonden: !!a && mis(a.pts) < 6, fout: !!a && mis(a.pts) >= 6 };
}
