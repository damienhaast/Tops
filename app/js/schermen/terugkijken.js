// Een gespeeld potje terugkijken: de eindstand, de cijfers en per leg elke beurt.
import { db, save } from '../opslag.js';
import { label } from '../spel/bord.js';
import { compute } from '../spel/regels.js';
import { vanWorpen } from '../account/gedeeld.js';
import { $, app, bar, bijFormaat, dialog, esc, header } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { eindstand, modeLabel, tabel } from './uitslag.js';

/** Alle beurten van een potje, per leg. Leeg als de worpen niet bewaard zijn. */
function legsVan({ mode, opts, players, worpen }) {
  if (!worpen) return [];
  const legs = [];
  for (const beurt of compute({ mode, opts, players }, vanWorpen(worpen)).beurten) {
    legs[beurt.leg] ??= [];
    legs[beurt.leg].push(beurt);
  }
  return legs;
}

/** Zet de legs bij hun set, met wie de set won en de stand in legs. */
function setsVan(legs, { opts, players }) {
  const sets = [];
  let set = null;
  for (const beurten of legs) {
    if (!set) sets.push((set = { legs: [], stand: players.map(() => 0) }));
    const winnaar = beurten.at(-1).speler;
    set.legs.push(beurten);
    set.stand[winnaar]++;
    set.winnaar = winnaar;
    if (set.stand[winnaar] >= (opts.legs || 1)) set = null;
  }
  return sets;
}

/** Wat een beurt opleverde, in de woorden van het spel. */
function opbrengst(mode, { bust, points, marks }) {
  if (bust) return 'Kapot';
  if (mode === 'cricket') return `${marks}×`;
  if (mode === 'clock') return `+${points}`;
  return String(points).replace('-', '−');
}

/** De beurten van een leg als tabel: elke rij een ronde, elke kolom een speler. */
function legTabel(beurten, { mode, players }) {
  const perSpeler = players.map((_, i) => beurten.filter(b => b.speler === i));
  const rondes = Math.max(...perSpeler.map(lijst => lijst.length));
  const vak = b => {
    if (!b) return '<td></td>';
    const pijlen = b.darts.map(label).join(' ') || 'Mis';
    return `<td><b>${opbrengst(mode, b)}</b><span class="num">${b.score}</span><small>${pijlen}</small></td>`;
  };
  const ronde = (_, r) => `<tr><th scope="row">${r + 1}</th>${perSpeler.map(lijst => vak(lijst[r])).join('')}</tr>`;
  const kop = p => `<th scope="col" class="c${p.color}">${esc(p.name)}</th>`;
  return `<div class="tabel beurten"><table>
    <thead><tr><td><span class="sr">Beurt</span></td>${players.map(kop).join('')}</tr></thead>
    <tbody>${Array.from({ length: rondes }, ronde).join('')}</tbody>
  </table></div>`;
}

function legHtml(beurten, nummer, g, open) {
  const laatste = beurten.at(-1);
  const winnaar = g.players[laatste.speler];
  // Een beurt met minder pijlen telt voor drie, behalve kapot en de laatste.
  const telt = b => (b === laatste || b.bust ? b.darts.length : 3);
  const pijlen = beurten.filter(b => b.speler === laatste.speler).reduce((som, b) => som + telt(b), 0);
  const uit = g.mode === 'x01' ? `, ${label(laatste.darts.at(-1))} uit` : '';
  return `<details class="leg c${winnaar.color}"${open ? ' open' : ''}>
    <summary><span><b>Leg ${nummer}</b><small>${esc(winnaar.name)}, ${pijlen} pijlen${uit}</small></span>${icon('chev')}</summary>
    ${legTabel(beurten, g)}
  </details>`;
}

/** Het hele verloop, om onder de cijfers te zetten. Ook de uitslag gebruikt dit. */
export function verloopHtml(g) {
  const legs = legsVan(g);
  if (!legs.length) return '<p class="leeg">De losse worpen van dit potje zijn niet bewaard.</p>';
  const metLegs = g.opts.legs > 1 || g.opts.sets > 1;
  if (!metLegs) return `<h2 class="sec">Beurten</h2>${legTabel(legs[0], g)}`;
  const metSets = g.opts.sets > 1;
  const setHtml = ({ legs: inSet, stand, winnaar }, i) => {
    const naam = esc(g.players[winnaar].name);
    const uitslag = stand.length === 2 ? `${naam} ${stand[winnaar]}–${stand[1 - winnaar]}` : naam;
    const kop = metSets ? `Set ${i + 1}<span>${uitslag}</span>` : 'Legs';
    return `<h2 class="sec set">${kop}</h2>${inSet.map((beurten, l) => legHtml(beurten, l + 1, g)).join('')}`;
  };
  return setsVan(legs, g).map(setHtml).join('');
}

function kopHtml(g) {
  const winnaar = g.players[g.winner];
  const stand = eindstand(g);
  const alleen = g.players.length < 2;
  const wint = g.tie ? 'Gelijk' : `${esc(winnaar.name)}${alleen ? '' : ' wint'}`;
  const tijd = { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' };
  const dag = new Date(g.at);
  return `<div class="afloop c${winnaar.color}">
    <p><b>${wint}${stand ? ` met ${stand}` : ''}</b></p>
    <time datetime="${dag.toISOString()}">${dag.toLocaleString('nl-NL', tijd)}</time>
  </div>`;
}

/** Laat een potje uit Statistieken zien. `terug` gaat terug naar de lijst. */
export function toonTerugkijken(g, terug) {
  bar();
  bijFormaat(null);
  app.innerHTML = `<main class="view stats terugkijken">${header(modeLabel(g), terug)}
    <div class="scroll"><div class="pad">
      ${kopHtml(g)}
      ${tabel(g)}
      ${verloopHtml(g)}
      <button class="btn quiet" id="g-del">${icon('trash')}Verwijder potje</button>
    </div></div>
  </main>`;
  kort($('.stats'), 'in', 1400);
  $('#g-del').onclick = () => vraagVerwijderen(g, terug);
}

function vraagVerwijderen(g, terug) {
  dialog(
    `<h2 id="sheet-title">Potje verwijderen?</h2>
    <p>De uitslag en de cijfers tellen dan niet meer mee.</p>
    <div class="stack">
      <button class="btn quiet" id="g-weg">Verwijder</button>
      <button class="btn" data-close>Bewaar</button>
    </div>`,
    d => {
      $('#g-weg', d).onclick = () => {
        db.games = db.games.filter(x => x !== g);
        save();
        d.close();
        terug();
      };
    },
  );
}
