// Bordgeometrie in millimeters. Oorsprong = midden van de bull, x naar rechts, y naar beneden (20 = boven).
export const R = { bull: 6.35, outer: 15.9, tIn: 99, tOut: 107, dIn: 162, dOut: 170, board: 225.5 };
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const RAD = Math.PI / 180;

/** Punt op hoek (graden, met de klok mee vanaf 20) en straal. */
export const polar = (deg, r) => [Math.sin(deg * RAD) * r, -Math.cos(deg * RAD) * r];

/** Score van een punt op het bord. seg 0 = mis, seg 25 = bull (mul 1 of 2). */
export function scoreAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= R.bull) return { seg: 25, mul: 2 };
  if (r <= R.outer) return { seg: 25, mul: 1 };
  if (r > R.dOut) return { seg: 0, mul: 0 };
  const a = (Math.atan2(x, -y) / RAD + 360 + 9) % 360;
  const seg = ORDER[Math.floor(a / 18) % 20];
  const mul = r >= R.dIn ? 2 : r >= R.tIn && r <= R.tOut ? 3 : 1;
  return { seg, mul };
}

export const value = d => d.seg * d.mul;
export const label = d =>
  !d.seg ? 'Mis' : d.seg === 25 ? (d.mul === 2 ? 'Bull' : '25') : (d.mul === 3 ? 'T' : d.mul === 2 ? 'D' : '') + d.seg;

/** Middelpunt van een vak, om op te mikken of een marker te tekenen. */
export function posOf(seg, mul) {
  if (!seg) return polar(135, 195);
  if (seg === 25) return mul === 2 ? [0, 0] : [0, 11];
  return polar(ORDER.indexOf(seg) * 18, mul === 3 ? 103 : mul === 2 ? 166 : 134);
}
