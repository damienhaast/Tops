// De cijfers van een gespeeld potje als tabel: het hele potje of één leg, met bij jou eronder hoe je het anders doet.
import { db } from '../opslag.js';
import { label } from '../spel/bord.js';
import { avg3, compute } from '../spel/regels.js';
import { eigenSpeler } from '../account/account.js';
import { vanWorpen } from '../account/gedeeld.js';
import { $, $$, esc, komma } from '../onderdelen/scherm.js';
import { vanaf } from '../onderdelen/beweging.js';
import { t } from '../onderdelen/taal.js';

const UITGOOIBAAR = 170; // vanaf hier kun je uitgooien; daarboven gooi je alleen punten

export const procent = (raak, totaal) => (totaal ? `${Math.round((raak / totaal) * 100)}%` : '–');
export const scorend = s => (s.scoorPijlen ? komma((s.scoorPunten / s.scoorPijlen) * 3) : '–');

/* Per spel de rijen: de naam, hoe je de waarde uit een speler haalt, en het woord bij je algemene cijfer.
   'alg.' is het gemiddelde van al je potjes, 'record' het beste. Zonder woord komt er niets onder te staan. */
const GEMIDDELDE = [t`Gemiddelde`, p => (p.stats.darts ? komma(avg3(p.stats)) : '–'), t`alg.`];
const PIJLEN = [t`Pijlen`, p => p.stats.darts];
const RAAK = [t`Raak`, p => procent(p.stats.hits, p.stats.darts), t`alg.`];
const SCORE = ['Score', p => p.score, 'record'];
const BESTE_BEURT = [t`Beste beurt`, p => p.stats.high, 'record'];
const BESTE_LEG = [t`Pijlen beste leg`, p => p.stats.best || '–', 'record'];
const RIJEN = {
  x01: [
    GEMIDDELDE,
    [t`Scorend gemiddelde`, p => scorend(p.stats), t`alg.`],
    [t`Eerste negen`, ({ stats: s }) => (s.f9d ? komma((s.f9p / s.f9d) * 3) : '–'), t`alg.`],
    [t`Hoogste beurt`, p => p.stats.high, 'record'],
    [t`Hoogste uitgooi`, p => p.stats.hiOut || '–', 'record'],
    [t`Dubbels`, p => procent(p.stats.dblHit, p.stats.dblAtt), t`alg.`],
    BESTE_LEG,
    [t`Beurten van 100+`, p => p.stats.c100 ?? '–'],
    ['180’s', p => p.stats.c180],
    PIJLEN,
  ],
  cricket: [
    [t`Punten`, p => p.score],
    [t`Merken per beurt`, ({ stats: s }) => (s.turns ? komma(s.marks / s.turns) : '–'), t`alg.`],
    PIJLEN,
  ],
  clock: [RAAK, PIJLEN],
  shanghai: [SCORE, RAAK, BESTE_BEURT],
  bobs: [SCORE, [t`Dubbels geraakt`, p => p.stats.dblHit], [t`Raak`, p => procent(p.stats.dblHit, p.stats.dblAtt), t`alg.`]],
  high: [SCORE, GEMIDDELDE, BESTE_BEURT],
};

/* ---------- cijfers uit de worpen ---------- */

/** Wat niet in de bewaarde cijfers zit: scorend gemiddelde en beurten van 100 of meer. */
function extra(beurten) {
  const uit = { scoorPijlen: 0, scoorPunten: 0, c100: 0 };
  for (const { score, points, darts, bust } of beurten) {
    if (points >= 100) uit.c100++;
    if (score + points <= UITGOOIBAAR) continue;
    uit.scoorPijlen += bust ? darts.length : 3;
    uit.scoorPunten += points;
  }
  return uit;
}
const metExtra = (speler, i, beurten) => {
  const eigen = beurten.filter(b => b.speler === i);
  return { ...speler, stats: { ...speler.stats, ...extra(eigen) } };
};

const alleBeurten = ({ mode, opts, players, worpen }) => compute({ mode, opts, players }, vanWorpen(worpen)).beurten;

const bekend = new WeakMap(); // een potje verandert niet meer, dus één keer rekenen is genoeg
/** De spelers van een potje met al hun cijfers. Oude potjes hebben geen worpen en missen de extra cijfers. */
export function spelersVan(g) {
  if (!g.worpen) return g.players;
  if (!bekend.has(g)) {
    const beurten = alleBeurten(g);
    bekend.set(
      g,
      g.players.map((p, i) => metExtra(p, i, beurten)),
    );
  }
  return bekend.get(g);
}

/** De beurten per leg, elk met de naam van die leg. Leeg bij één leg of zonder worpen. */
function legsVan(g) {
  const { legs: perSet = 1, sets = 1 } = g.opts;
  if (!g.worpen || (perSet < 2 && sets < 2)) return [];
  const legs = [];
  for (const beurt of alleBeurten(g)) (legs[beurt.leg] ??= []).push(beurt);
  let set = 1;
  let nummer = 0;
  let stand = {};
  return legs.map(beurten => {
    const winnaar = beurten.at(-1).speler;
    nummer++;
    const naam = sets > 1 ? `Set ${set}, leg ${nummer}` : `Leg ${nummer}`;
    stand[winnaar] = (stand[winnaar] || 0) + 1;
    if (stand[winnaar] >= perSet) {
      set++;
      nummer = 0;
      stand = {};
    }
    return { naam, winnaar, beurten };
  });
}

/** De cijfers van één leg: die leg nagespeeld als los potje, met wie toen begon vooraan. */
function legSpelers(g, { beurten }) {
  const N = g.players.length;
  const eerste = beurten[0].speler;
  const players = g.players.map((_, i) => g.players[(eerste + i) % N]);
  const events = beurten.flatMap(b => [...b.darts, { t: 'n' }]).slice(0, -1);
  const S = compute({ mode: g.mode, opts: { ...g.opts, legs: 1, sets: 1 }, players }, events);
  return g.players.map((_, i) => metExtra(S.players[(i - eerste + N) % N], i, beurten));
}

/* ---------- algemeen ---------- */

const HOOGSTE = ['high', 'hiOut'];
/** Alle potjes van dit spel van een speler bij elkaar, als één speler. Null als dit zijn enige is. */
function algemeen(id, mode) {
  const potjes = db.games
    .filter(g => g.mode === mode)
    .flatMap(g => spelersVan(g).filter(p => p.id === id && p.bot == null));
  if (potjes.length < 2) return null;
  const stats = {};
  for (const { stats: s } of potjes) {
    for (const naam in s) {
      if (naam === 'best') continue;
      const oud = stats[naam] || 0;
      stats[naam] = HOOGSTE.includes(naam) ? Math.max(oud, s[naam]) : oud + s[naam];
    }
  }
  const legs = potjes.map(p => p.stats.best).filter(Boolean);
  stats.best = legs.length ? Math.min(...legs) : 0;
  return { score: Math.max(...potjes.map(p => p.score)), stats };
}

/* ---------- beeld ---------- */

/** Bovenaan sets of legs als het daarom ging. Een losse leg heeft geen beste leg: dat is hij zelf. */
function rijenVan({ mode, opts }, leg) {
  if (leg) return RIJEN[mode].filter(rij => rij !== BESTE_LEG);
  if (opts.sets > 1) return [['Sets', p => p.sets], ...RIJEN[mode]];
  if (opts.legs > 1) return [['Legs', p => p.legs], ...RIJEN[mode]];
  return RIJEN[mode];
}

function tabel(g, leg) {
  const spelers = leg ? legSpelers(g, leg) : spelersVan(g);
  const ik = eigenSpeler()?.id;
  const altijd = g.players.map(p => (p.id === ik ? algemeen(p.id, g.mode) : null)); // van een ander alleen dit potje
  const kop = p => `<th scope="col" class="c${p.color}">${esc(p.name)}</th>`;
  const rij = ([naam, waarde, woord]) => {
    const vak = (p, i) => {
      const onder = woord && altijd[i] ? `<small>${woord} ${waarde(altijd[i])}</small>` : '';
      return `<td>${waarde(p)}${onder}</td>`;
    };
    return `<tr><th scope="row">${naam}</th>${spelers.map(vak).join('')}</tr>`;
  };
  return `<div class="tabel"><table>
    <thead><tr><td></td>${spelers.map(kop).join('')}</tr></thead>
    <tbody>${rijenVan(g, leg).map(rij).join('')}</tbody>
  </table></div>`;
}

/** Wie de leg won, in hoeveel pijlen, en bij X01 waarmee hij uitging. */
function legRegel(g, { winnaar, beurten }) {
  const { name } = g.players[winnaar];
  const pijlen = legSpelers(g, { beurten })[winnaar].stats.darts;
  const uit = g.mode === 'x01' ? t`, ${label(beurten.at(-1).darts.at(-1))} uit` : '';
  return `<p class="legregel">${t`${esc(name)} wint in ${pijlen} pijlen${uit}`}</p>`;
}

/** Zet de cijfers in `vak`, met een knop per leg erboven als er meer legs zijn. */
export function toonCijfers(vak, g) {
  const legs = legsVan(g);
  const knop = (naam, i) => `<button class="chip" data-leg="${i}">${naam}</button>`;
  const keuze = legs.length
    ? `<div class="chips legkeuze" role="group" aria-label="${t`Cijfers van`}">${knop(t`Hele potje`, -1)}${legs.map((l, i) => knop(l.naam, i)).join('')}</div>`
    : '';
  vak.innerHTML = `${keuze}<div class="legcijfers"></div>`;
  const kies = i => {
    const leg = legs[i];
    $('.legcijfers', vak).innerHTML = (leg ? legRegel(g, leg) : '') + tabel(g, leg);
    for (const k of $$('.legkeuze button', vak)) k.setAttribute('aria-pressed', +k.dataset.leg === i);
  };
  let nu = -1;
  for (const k of $$('.legkeuze button', vak)) {
    k.onclick = () => {
      const i = +k.dataset.leg;
      if (i === nu) return;
      kies(i);
      vanaf($('.legcijfers', vak), { opacity: 0, translate: `${i > nu ? 24 : -24}px 0` }, 300);
      nu = i;
    };
  }
  kies(-1);
}
