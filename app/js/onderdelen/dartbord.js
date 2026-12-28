// Het eigen dartbord van Tops: een afbeelding met pijlen en doelen erop. Kiezen en slepen staat in bord-kiezen.js.
import { ORDER, R, polar } from '../spel/bord.js';

/* Op het scherm zijn de ringen en de bull iets breder dan in het echt, zodat je ze met een vinger raakt.
   Verander je deze maten, maak dan img/dartbord.webp opnieuw: node training/start.cjs bord.
   Bewaard wordt altijd de echte plek in millimeters. */
export const SCHERM = { bull: 12, outer: 27, tIn: 97, tOut: 111, dIn: 163, dOut: 177, board: 213 };
/* Een korte tik mag net naast een ring vallen. In het vergrootglas telt precies wat je ziet. */
const TIK = { ...SCHERM, tIn: 92, tOut: 116, dIn: 157, dOut: 182 };
export const HALF = 215; // halve breedte van de afbeelding
const RINGEN = ['bull', 'outer', 'tIn', 'tOut', 'dIn', 'dOut', 'board'];

/** Rekent een plek om van de ene maat bord naar de andere. De hoek blijft gelijk. */
function zetOm(x, y, van, naar) {
  const r = Math.hypot(x, y);
  if (!r) return [0, 0];
  let binnenVan = 0;
  let binnenNaar = 0;
  for (const ring of RINGEN) {
    if (r <= van[ring]) {
      const deel = (r - binnenVan) / (van[ring] - binnenVan);
      const k = (binnenNaar + deel * (naar[ring] - binnenNaar)) / r;
      return [x * k, y * k];
    }
    binnenVan = van[ring];
    binnenNaar = naar[ring];
  }
  const k = naar.board / r; // naast het bord: op de rand
  return [x * k, y * k];
}
export const echtePlek = (x, y) => zetOm(x, y, SCHERM, R);
export const tikPlek = (x, y) => zetOm(x, y, TIK, R);
const schermPlek = (x, y) => zetOm(x, y, R, SCHERM);

/** Een stuk ring van vak n, tussen straal r0 en r1. */
function boog(n, r0, r1) {
  const p = (hoek, r) => polar(hoek, r).map(v => v.toFixed(1));
  const g = ORDER.indexOf(n) * 18 - 9;
  return `M${p(g, r1)}A${r1} ${r1} 0 0 1 ${p(g + 18, r1)}L${p(g + 18, r0)}A${r0} ${r0} 0 0 0 ${p(g, r0)}Z`;
}

/** Het vak van een worp, om op te lichten onder je vinger. */
export function vakVorm({ seg, mul }) {
  const M = SCHERM;
  if (!seg) return '';
  if (seg === 25 && mul === 2) return `<circle r="${M.bull}"/>`;
  if (seg === 25) return `<path fill-rule="evenodd" d="${cirkel(M.outer)}${cirkel(M.bull)}"/>`;
  if (mul === 3) return `<path d="${boog(seg, M.tIn, M.tOut)}"/>`;
  if (mul === 2) return `<path d="${boog(seg, M.dIn, M.dOut)}"/>`;
  return `<path d="${boog(seg, M.outer, M.tIn)}${boog(seg, M.tOut, M.dIn)}"/>`;
}
const cirkel = r => `M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`;

function doelVorm(n) {
  if (n === 25) return `<circle class="doel" r="${SCHERM.outer + 3}" fill="none"/>`;
  if (!ORDER.includes(n)) return '';
  return `<path class="doel vol" d="${boog(n, SCHERM.dOut + 2, SCHERM.dOut + 7)}"/>`;
}
function pijlVorm(d, gekozen) {
  const [x, y] = schermPlek(d.x, d.y);
  return `<circle class="pijl${d === gekozen ? ' gekozen' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8"/>`;
}
/** Pijlen en doelen bovenop het bord. */
export const boardLaag = (darts = [], doelen = [], gekozen) =>
  doelen.map(doelVorm).join('') +
  darts
    .filter(d => d.x != null)
    .map(d => pijlVorm(d, gekozen))
    .join('');

/** Het hele bord. Alles in #bord staat ook in het vergrootglas. */
export const boardSVG = (darts, doelen, gekozen) =>
  `<svg class="dartboard" viewBox="${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}" role="img" aria-label="Dartbord. Tik op het vak dat je raakte, of sleep om precies te kiezen.">
    <g id="bord"><image href="img/dartbord.webp" x="${-HALF}" y="${-HALF}" width="${2 * HALF}" height="${2 * HALF}"/><g class="onder"></g><g class="laag">${boardLaag(darts, doelen, gekozen)}</g></g>
  </svg>`;
