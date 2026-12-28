// Tekent het eigen dartbord van Tops: vezels, stalen draden, schaduw en een cijferring. Geen foto en geen merk.
// `node training/start.cjs bord` maakt hiermee app/img/dartbord.webp; wereld.js gebruikt het met de echte maten.
import { ORDER, R, polar } from '../app/js/spel/bord.js';

const KLEUR = {
  licht: [226, 211, 176],
  donker: [31, 29, 28],
  rood: [184, 34, 38],
  groen: [14, 116, 68],
  rand: [23, 22, 22],
  staal: [172, 175, 178],
};
const GRAAD = 180 / Math.PI;
const DRAAD = 0.75; // halve dikte in mm
const LICHT = [-0.55, -0.835]; // het licht komt van linksboven
const SCHADUW = 2; // mm

/** Vast toeval per roosterpunt, zodat het bord elke keer hetzelfde wordt. */
function toeval(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Vloeiende ruis tussen -1 en 1. */
function ruis(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  const boven = toeval(i, j) * (1 - a) + toeval(i + 1, j) * a;
  const onder = toeval(i, j + 1) * (1 - a) + toeval(i + 1, j + 1) * a;
  return (boven * (1 - b) + onder * b) * 2 - 1;
}
const graad = (x, y) => (Math.atan2(x, -y) * GRAAD + 369) % 360;

/** Afstand tot het midden van de dichtstbijzijnde draad, en of die draad rond loopt. */
function draadBij(x, y, M) {
  const r = Math.hypot(x, y);
  let afstand = Infinity;
  let rond = true;
  for (const ring of ['bull', 'outer', 'tIn', 'tOut', 'dIn', 'dOut']) {
    const d = r - M[ring];
    if (Math.abs(d) < Math.abs(afstand)) afstand = d;
  }
  if (r > M.outer && r < M.dOut + 6) {
    const h = graad(x, y) % 18;
    const d = ((h > 9 ? h - 18 : h) / GRAAD) * r;
    if (Math.abs(d) < Math.abs(afstand)) {
      afstand = d;
      rond = false;
    }
  }
  return { afstand, rond };
}

function vakKleur(x, y, M) {
  const r = Math.hypot(x, y);
  if (r > M.dOut) return KLEUR.rand;
  if (r < M.bull) return KLEUR.rood;
  if (r < M.outer) return KLEUR.groen;
  const licht = Math.floor(graad(x, y) / 18) % 2;
  const inRing = (r > M.tIn && r < M.tOut) || r > M.dIn;
  if (inRing) return licht ? KLEUR.groen : KLEUR.rood;
  return licht ? KLEUR.licht : KLEUR.donker;
}

/** Vezels van opzij afgesneden: fijne korrels, wat grovere bundels en vage vlekken. */
function vezel(x, y) {
  return ruis(x * 2.6, y * 2.6) * 0.09 + ruis(x * 1.1 + 40, y * 1.1) * 0.06 + ruis(x * 0.09, y * 0.09 + 9) * 0.05;
}

function staal(x, y, afstand, rond) {
  const r = Math.hypot(x, y) || 1;
  const hoek = (graad(x, y) - 9) / GRAAD;
  const midden = Math.round((hoek * GRAAD + 9) / 18) * 18 - 9;
  const [dwarsX, dwarsY] = rond ? [x / r, y / r] : [Math.cos(midden / GRAAD), Math.sin(midden / GRAAD)];
  const helling = (dwarsX * LICHT[0] + dwarsY * LICHT[1]) * (afstand / DRAAD);
  const glans = 0.85 + 0.45 * helling + 0.06 * ruis(x * 0.3, y * 0.3);
  return KLEUR.staal.map(v => v * glans);
}

/** De rand: mat zwart, met een opstaande ronde lip die het licht vangt. */
function randLicht(x, y, M) {
  const r = Math.hypot(x, y);
  const lip = (r - (M.board - 5)) / 5;
  if (lip < 0) return 1;
  const naarLicht = (x * LICHT[0] + y * LICHT[1]) / r;
  return 1.35 + naarLicht * Math.sin((lip - 0.5) * Math.PI) * 1.5;
}

function kleurVan(x, y, M) {
  const { afstand, rond } = draadBij(x, y, M);
  if (Math.abs(afstand) < DRAAD) return staal(x, y, afstand, rond);
  const r = Math.hypot(x, y);
  const basis = vakKleur(x, y, M);
  if (r > M.dOut) {
    const l = randLicht(x, y, M) * (1 + ruis(x * 2, y * 2) * 0.1);
    return basis.map(v => v * l);
  }
  // schaduw van de draad die tussen dit punt en het licht ligt
  const bron = draadBij(x + LICHT[0] * SCHADUW * 0.6, y + LICHT[1] * SCHADUW * 0.6, M);
  const schaduw = 0.38 * Math.max(0, 1 - Math.abs(bron.afstand) / SCHADUW);
  const l = (1 + vezel(x, y)) * (1 - schaduw);
  const korrel = ruis(x * 3.3, y * 3.3 + 70) * 5;
  return basis.map(v => v * l + korrel);
}

/** Het licht valt van linksboven en neemt naar de overkant af. */
const lichtOp = (x, y, M) => 1.03 + ((x * LICHT[0] + y * LICHT[1]) / M.board) * 0.1;

function tekenVlak(g, maat, half, M) {
  const beeld = g.createImageData(maat, maat);
  const FIJN = 3;
  const mm = (2 * half) / maat;
  for (let j = 0; j < maat; j++) {
    for (let i = 0; i < maat; i++) {
      const som = [0, 0, 0];
      let raak = 0;
      for (let k = 0; k < FIJN * FIJN; k++) {
        const x = (i + ((k % FIJN) + 0.5) / FIJN) * mm - half;
        const y = (j + (Math.floor(k / FIJN) + 0.5) / FIJN) * mm - half;
        if (Math.hypot(x, y) > M.board) continue;
        const kleur = kleurVan(x, y, M);
        const l = lichtOp(x, y, M);
        for (let c = 0; c < 3; c++) som[c] += kleur[c] * l;
        raak++;
      }
      if (!raak) continue;
      const p = (j * maat + i) * 4;
      for (let c = 0; c < 3; c++) beeld.data[p + c] = som[c] / raak;
      beeld.data[p + 3] = (raak / (FIJN * FIJN)) * 255;
    }
  }
  g.putImageData(beeld, 0, 0);
}

/** Cijfers van staal aan een ring van draad, met hun schaduw op de rand. Ze draaien mee met de ronding; onderaan staan ze rechtop. */
function tekenCijfers(g, maat, half, M) {
  const px = maat / (2 * half);
  const straal = (M.dOut + M.board - 5) / 2 + 1;
  const verloop = g.createLinearGradient(0, -half, 0, half);
  verloop.addColorStop(0, '#f4f4f2');
  verloop.addColorStop(1, '#c9cbcc');
  g.setTransform(px, 0, 0, px, maat / 2, maat / 2);
  g.shadowColor = 'rgb(0 0 0 / 0.85)';
  g.shadowBlur = 1.6 * px;
  g.shadowOffsetX = 1 * px;
  g.shadowOffsetY = 1.5 * px;
  g.strokeStyle = '#8d9194';
  g.lineWidth = 1.1;
  g.beginPath();
  g.arc(0, 0, M.board - 6, 0, 7);
  g.stroke();
  g.fillStyle = verloop;
  g.font = '700 19px Archivo, Arial';
  g.fontStretch = 'condensed';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  ORDER.forEach((n, i) => {
    const [x, y] = polar(i * 18, straal);
    const hoek = i * 18;
    const onderaan = hoek > 90 && hoek < 270;
    g.save();
    g.translate(x, y);
    g.rotate((hoek + (onderaan ? 180 : 0)) / GRAAD);
    g.fillText(n, 0, 6.5);
    g.restore();
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
}

/** Geeft een canvas van maat × maat px; half is de halve breedte in mm. */
export function tekenBord({ M = R, maat = 832, half = 226.67 } = {}) {
  const doek = new OffscreenCanvas(maat, maat);
  const g = doek.getContext('2d', { willReadFrequently: true });
  tekenVlak(g, maat, half, M);
  tekenCijfers(g, maat, half, M);
  return doek;
}

/** Het bord voor de app, met de bredere ringen van dartbord.js. */
export async function bordVoorApp() {
  const { HALF, SCHERM } = await import('../app/js/onderdelen/dartbord.js');
  const letter = new FontFace('Archivo', 'url(/app/fonts/archivo.woff2)', { weight: '100 900', stretch: '62% 125%' });
  document.fonts.add(await letter.load());
  const blob = await tekenBord({ M: SCHERM, maat: 1440, half: HALF }).convertToBlob({ type: 'image/webp', quality: 0.82 });
  await fetch('/data/dartbord.webp', { method: 'POST', body: blob });
}
