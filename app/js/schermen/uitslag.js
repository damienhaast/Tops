// Uitslag van een potje, en de tabel met cijfers die Statistieken ook gebruikt.
import { MODES, avg3 } from '../spel/regels.js';
import { $, app, bar, bijFormaat, esc, komma } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { nogEenPotje } from './potje.js';
import { vraagPotje } from './uitdagen.js';
import { db } from '../opslag.js';
import { toonStart } from './start.js';
import { verloopHtml } from './terugkijken.js';

export const procent = (raak, totaal) => (totaal ? `${Math.round((raak / totaal) * 100)}%` : '–');
export const modeLabel = ({ mode, opts }) => (mode === 'x01' ? String(opts.start) : MODES[mode].title);

/* Per spel de rijen van de tabel: de naam, en hoe je de waarde uit een speler haalt. */
const GEMIDDELDE = ['Gemiddelde', p => komma(avg3(p.stats))];
const PIJLEN = ['Pijlen', p => p.stats.darts];
const RAAK = ['Raak', p => procent(p.stats.hits, p.stats.darts)];
const SCORE = ['Score', p => p.score];
const BESTE_BEURT = ['Beste beurt', p => p.stats.high];
const RIJEN = {
  x01: [
    GEMIDDELDE,
    ['Eerste negen', ({ stats: s }) => (s.f9d ? komma((s.f9p / s.f9d) * 3) : '–')],
    ['Hoogste beurt', p => p.stats.high],
    ['Hoogste uitgooi', p => p.stats.hiOut || '–'],
    ['Dubbels', p => procent(p.stats.dblHit, p.stats.dblAtt)],
    ['Beste leg', p => (p.stats.best ? `${p.stats.best} pijlen` : '–')],
    ['180’s', p => p.stats.c180],
  ],
  cricket: [
    ['Punten', p => p.score],
    ['Merken per beurt', ({ stats: s }) => (s.turns ? komma(s.marks / s.turns) : '–')],
    PIJLEN,
  ],
  clock: [RAAK, PIJLEN],
  shanghai: [SCORE, RAAK, BESTE_BEURT],
  bobs: [SCORE, ['Dubbels geraakt', p => p.stats.dblHit], ['Raak', p => procent(p.stats.dblHit, p.stats.dblAtt)]],
  high: [SCORE, GEMIDDELDE, BESTE_BEURT],
};

/** De stand in sets of legs, de winnaar eerst: 3–1 in legs. Leeg bij één leg, gelijkspel of meer dan twee spelers. */
export function eindstand({ opts, players, winner, tie }) {
  const telt = opts.sets > 1 ? 'sets' : 'legs';
  if (tie || players.length !== 2 || !(opts[telt] > 1)) return '';
  return `${players[winner][telt]}–${players[1 - winner][telt]} in ${telt}`;
}

/** De rijen voor dit spel, met bovenaan sets of legs als het daarom ging. */
function rijenVan({ mode, opts }) {
  if (opts.sets > 1) return [['Sets', p => p.sets], ...RIJEN[mode]];
  if (opts.legs > 1) return [['Legs', p => p.legs], ...RIJEN[mode]];
  return RIJEN[mode];
}

export function tabel(g) {
  const spelers = g.players;
  const kop = p => `<th scope="col" class="c${p.color}">${esc(p.name)}</th>`;
  const rij = ([naam, waarde]) =>
    `<tr><th scope="row">${naam}</th>${spelers.map(p => `<td>${waarde(p)}</td>`).join('')}</tr>`;
  return `<div class="tabel"><table>
    <thead><tr><td></td>${spelers.map(kop).join('')}</tr></thead>
    <tbody>${rijenVan(g).map(rij).join('')}</tbody>
  </table></div>`;
}

function onderschrift(S, cfg, stand) {
  if (S.players.length < 2) return `${modeLabel(cfg)} klaar`;
  if (S.tie) return 'Niemand wint';
  return S.turn.shanghai ? 'wint met een Shanghai' : `wint${stand ? ` met ${stand}` : ''}`;
}
/** `uitslag` is het potje zoals het bewaard is. */
export function toonUitslag(S, cfg, uitslag) {
  const { name, color } = S.players[S.winner];
  bar(color);
  app.innerHTML = `<main class="view result">
    <section class="field c${color}${color === 1 ? ' vilt' : ''}" aria-labelledby="winnaar">
      <div class="stralen"></div>
      <h1 class="num" id="winnaar">${S.tie ? 'Gelijk' : esc(name)}</h1>
      <p>${onderschrift(S, cfg, eindstand(uitslag))}</p>
    </section>
    <section class="cijfers" aria-label="Cijfers">
      <div class="scroll"><div class="pad">${tabel(uitslag)}${verloopHtml(uitslag)}</div></div>
      <footer class="go">
        <button class="btn quiet" id="r-home">Klaar</button>
        <button class="btn" id="r-again">Nog een potje</button>
      </footer>
    </section>
  </main>`;
  bijFormaat(pasNaam);
  pasNaam();
  kort($('.result'), 'in', 1300);
  $('#r-home').onclick = toonStart;
  $('#r-again').onclick = () => {
    const ander = cfg.duel && db.players.find(p => p.id === cfg.players[1 - cfg.duel.ik].id);
    if (ander?.acc) vraagPotje(ander, { mode: cfg.mode, opts: cfg.opts });
    else if (cfg.duel) toonStart();
    else nogEenPotje(cfg);
  };
}
/** Maakt de naam zo groot als er past. */
function pasNaam() {
  const naam = $('#winnaar');
  const vlak = naam.parentElement;
  const BASIS = 87;
  naam.style.fontSize = `${BASIS}px`;
  const hoog = (BASIS * vlak.clientHeight) / 336;
  const breed = (BASIS * (vlak.clientWidth - 40)) / naam.offsetWidth;
  naam.style.fontSize = `${Math.min(hoog, breed, 150)}px`;
}
