// Spelregels van het gekozen spel, en wie er telt.
import { db, save, set } from '../opslag.js';
import { MODES } from '../spel/regels.js';
import { $, app, bar, bijFormaat, header, onSeg, onStep, rij, seg, stepper } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { beginPotje } from './potje.js';
import { toonStart } from './start.js';

/* Keuzes per regel: de waarde en wat er op de knop staat. */
const zelfde = waarden => waarden.map(v => [v, v]);
const KEUZES = {
  start: zelfde([101, 301, 501, 701]),
  out: [
    ['double', 'Dubbel'],
    ['master', 'Master'],
    ['straight', 'Vrij'],
  ],
  in: [
    ['straight', 'Vrij'],
    ['double', 'Dubbel'],
  ],
  variant: [
    ['normal', 'Voor jezelf'],
    ['cut', 'Voor de rest'],
  ],
  jump: [
    [false, 'Eén stap'],
    [true, 'Sprong'],
  ],
};
const RONDES = { shanghai: zelfde([7, 10, 20]), high: zelfde([5, 10, 20]) };
const TELLEN = [
  ['manual', 'Zelf'],
  ['camera', 'Camera'],
  ['ring', 'Ring'],
  ['demo', 'Demo'],
];
const TELLEN_UITLEG = {
  manual: 'Op het bord of cijfers',
  camera: 'Telt je pijlen vanzelf',
  ring: 'Met de camera om je bord',
  demo: 'Op een nagemaakt bord',
};
const TELLEN_KORT = { manual: 'zelf tellen', camera: 'camera telt', ring: 'ring telt', demo: 'demobord' };
const UITGOOIEN_KORT = { double: 'Dubbel uit', master: 'Master uit', straight: 'Vrij uit' };

/** De gekozen regels van een spel in een paar woorden. */
function regelsKort(mode, o) {
  const legs = o.legs > 1 ? `eerste tot ${o.legs} legs` : '1 leg';
  switch (mode) {
    case 'x01':
      return [UITGOOIEN_KORT[o.out], o.in === 'double' && 'dubbel in', legs, o.sets > 1 && `${o.sets} sets`];
    case 'cricket':
      return [o.variant === 'cut' ? 'Punten voor de rest' : 'Punten voor jezelf', legs];
    case 'clock':
      return [o.jump ? 'Met sprongen' : 'Eén stap per keer', legs];
    case 'shanghai':
      return [`${o.rounds} rondes`];
    case 'high':
      return [`${o.rounds} beurten`];
    default:
      return [];
  }
}
/** Het spel met zijn regels, zoals '501, dubbel uit, 1 leg'. */
export function spelKort({ mode, opts }) {
  const naam = mode === 'x01' ? String(opts.start) : MODES[mode].title;
  const regels = regelsKort(mode, opts).filter(Boolean).join(', ');
  return regels ? `${naam}, ${regels[0].toLowerCase()}${regels.slice(1)}` : naam;
}
export function samenvatting() {
  const { mode, opts } = db.setup;
  const tekst = [...regelsKort(mode, opts[mode]), TELLEN_KORT[set.input]].filter(Boolean).join(', ');
  return tekst[0].toUpperCase() + tekst.slice(1);
}

/** De rijen om de regels van een spel te kiezen. */
function regelRijen(mode, o) {
  const keuze = (regel, naam, uitleg, opties = KEUZES[regel]) =>
    rij(naam, seg(`o-${regel}`, opties, o[regel], naam), uitleg);
  const aantal = (regel, naam) => rij(naam, stepper(`o-${regel}`, o[regel], naam), 'Eerste tot dit aantal');
  switch (mode) {
    case 'x01':
      return [
        keuze('start', 'Startscore'),
        keuze('out', 'Uitgooien'),
        keuze('in', 'Ingooien'),
        aantal('legs', 'Legs per set'),
        aantal('sets', 'Sets'),
      ];
    case 'cricket':
      return [
        keuze('variant', 'Punten', o.variant === 'cut' ? 'Laagste score wint' : 'Hoogste score wint'),
        aantal('legs', 'Legs'),
      ];
    case 'clock':
      return [keuze('jump', 'Dubbel en tripel', 'Sprong: dubbel is twee stappen, tripel drie'), aantal('legs', 'Legs')];
    case 'shanghai':
      return [keuze('rounds', 'Rondes', '', RONDES.shanghai)];
    case 'high':
      return [keuze('rounds', 'Beurten', '', RONDES.high)];
    default:
      return [];
  }
}

/** Van de tekst op een knop terug naar de waarde van de regel. */
function naarWaarde(regel, tekst) {
  if (regel === 'start' || regel === 'rounds') return Number(tekst);
  return regel === 'jump' ? tekst === 'true' : tekst;
}

export function toonSpelregels() {
  const { mode, opts, ids } = db.setup;
  bar();
  bijFormaat(null);
  app.innerHTML = `<main class="view regels">${header(mode === 'x01' ? 'Spelregels' : MODES[mode].title, toonStart)}
    <div class="scroll"><div class="pad" id="rijen"></div></div>
    <footer class="go">
      <button class="btn quiet" id="r-klaar">Klaar</button>
      <button class="btn" id="start">Start</button>
    </footer>
  </main>`;
  kort($('.regels'), 'in');
  $('#r-klaar').onclick = toonStart;
  $('#start').onclick = beginPotje;
  $('#start').disabled = !ids.length;
  vulRijen(mode, opts[mode]);
}
function vulRijen(mode, o) {
  const tellen = rij('Tellen', seg('o-input', TELLEN, set.input, 'Tellen'), TELLEN_UITLEG[set.input]);
  $('#rijen').innerHTML = [...regelRijen(mode, o), tellen].join('');
  for (const regel of ['start', 'out', 'in', 'variant', 'jump', 'rounds']) {
    onSeg(`o-${regel}`, tekst => {
      o[regel] = naarWaarde(regel, tekst);
      save();
      if (regel === 'variant') vulRijen(mode, o); // de uitleg verandert mee
    });
  }
  for (const [regel, hoogste] of [
    ['legs', 9],
    ['sets', 7],
  ]) {
    const zet = v => (o[regel] = v);
    onStep(`o-${regel}`, () => o[regel], zet, 1, hoogste);
  }
  onSeg('o-input', wie => {
    set.input = wie;
    save();
    vulRijen(mode, o);
  });
}
