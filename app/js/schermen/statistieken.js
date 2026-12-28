// Statistieken per speler, met de gespeelde potjes.
import { db } from '../opslag.js';
import { avg3 } from '../spel/regels.js';
import { $, $$, app, bar, bijFormaat, esc, header, komma } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { toonNaam } from '../account/account.js';
import { verlaatPotje } from './potje.js';
import { toonStart } from './start.js';
import { toonTerugkijken } from './terugkijken.js';
import { procent, scorend, spelersVan } from './cijfers.js';
import { eindstand, modeLabel } from './uitslag.js';

/** De cijfers van een speler uit al zijn potjes X01, het nieuwste potje eerst. */
const x01Cijfers = id =>
  db.games
    .filter(g => g.mode === 'x01')
    .flatMap(g => spelersVan(g).filter(p => p.id === id))
    .map(p => p.stats);
const totaal = (cijfers, naam) => cijfers.reduce((som, c) => som + (c[naam] || 0), 0);
const gemiddeldeVan = cijfers => komma(avg3({ darts: totaal(cijfers, 'darts'), points: totaal(cijfers, 'points') }));

/** Gemiddelde per beurt in X01, of null als de speler dat nog niet speelde. */
export function gemiddelde(p) {
  const cijfers = x01Cijfers(p.id);
  return totaal(cijfers, 'darts') ? gemiddeldeVan(cijfers) : null;
}

export function toonStatistieken(id) {
  verlaatPotje();
  bar('start');
  bijFormaat(null);
  const mensen = db.players.filter(p => p.bot == null);
  const speler = mensen.find(p => p.id === id) || mensen[0];
  const potjes = speler ? db.games.filter(g => g.players.some(p => p.id === speler.id)) : [];
  const cijfers = speler ? x01Cijfers(speler.id) : [];
  const keuze = p =>
    `<button class="chip" data-p="${p.id}" aria-pressed="${p === speler}">${esc(toonNaam(p))}</button>`;
  app.innerHTML = `<main class="view stats">
    <div class="field vilt kop"><div class="stralen"></div>
      ${header('Statistieken', toonStart)}
      <div class="chips" role="group" aria-label="Speler">${mensen.map(keuze).join('')}</div>
      ${cijfers.length ? kopCijfers(cijfers) : ''}
    </div>
    <div class="scroll"><div class="pad">
      ${cijfers.length ? vakjes(cijfers) : ''}
      <h2>Gespeeld${speler ? gewonnen(speler, potjes) : ''}</h2>
      ${
        potjes.length
          ? `<ul class="vlak">${potjes.slice(0, 60).map(g => potjeRij(g, speler)).join('')}</ul>`
          : '<p class="leeg">Nog geen potjes. Speel er een, dan verschijnt de uitslag hier.</p>'
      }
    </div></div>
  </main>`;
  kort($('.stats'), 'in', 1400);
  $('.stats .chip[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  for (const knop of $$('[data-p]')) knop.onclick = () => toonStatistieken(knop.dataset.p);
  for (const knop of $$('[data-g]')) {
    knop.onclick = () => {
      const potje = db.games.find(g => g.id === knop.dataset.g);
      toonTerugkijken(potje, () => toonStatistieken(speler.id));
    };
  }
}

/** In de groene kop: het grote gemiddelde en het verloop ervan. */
function kopCijfers(cijfers) {
  const verloop = cijfers.slice(0, 20).reverse().map(avg3);
  return `<div class="head">
      <b class="num">${gemiddeldeVan(cijfers)}</b>
      <p>gemiddeld per beurt in<br>${cijfers.length} ${cijfers.length === 1 ? 'potje' : 'potjes'} X01</p>
    </div>
    ${verloop.length > 1 ? grafiek(verloop) : ''}`;
}
/** De andere cijfers van X01, elk in een eigen vakje. */
function vakjes(cijfers) {
  const som = naam => totaal(cijfers, naam);
  const uitgooi = Math.max(0, ...cijfers.map(c => c.hiOut));
  const besteLeg = Math.min(...cijfers.map(c => c.best || Infinity));
  const vak = (naam, waarde) => `<div><dt>${naam}</dt><dd class="num">${waarde}</dd></div>`;
  return `<dl class="vakjes">
      ${vak('Scorend gem.', scorend({ scoorPijlen: som('scoorPijlen'), scoorPunten: som('scoorPunten') }))}
      ${vak('Eerste negen', som('f9d') ? komma((som('f9p') / som('f9d')) * 3) : '–')}
      ${vak('Dubbels', procent(som('dblHit'), som('dblAtt')))}
      ${vak('Beste uitgooi', uitgooi || '–')}
      ${vak('Beste leg', Number.isFinite(besteLeg) ? besteLeg : '–')}
      ${vak('180’s', som('c180'))}
    </dl>`;
}
/** Hoeveel potjes tegen iemand anders er zijn gewonnen. */
function gewonnen(speler, potjes) {
  const samen = potjes.filter(g => g.players.length > 1);
  if (!samen.length) return '';
  const winst = samen.filter(g => !g.tie && g.players[g.winner].id === speler.id);
  return `<small>${winst.length} van ${samen.length} gewonnen</small>`;
}

function grafiek(waarden) {
  const B = 358;
  const H = 64;
  const hoogste = Math.max(...waarden);
  const laagste = Math.min(...waarden);
  const x = i => 2 + (i * (B - 4)) / (waarden.length - 1);
  const y = v => H - 4 - ((v - laagste) / (hoogste - laagste || 1)) * (H - 8);
  const uitleg = `Gemiddelde van de laatste ${waarden.length} potjes, van ${komma(waarden[0])} naar ${komma(waarden.at(-1))}`;
  return `<svg viewBox="0 0 ${B} ${H}" class="verloop" role="img" aria-label="${uitleg}">
    <polyline class="lijn" pathLength="1" points="${waarden.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
  </svg>`;
}

function potjeRij(g, speler) {
  const winnaar = g.players[g.winner];
  const dag = new Date(g.at);
  const datum = dag.toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
  const stand = eindstand(g);
  const anderen = g.players.filter(p => p.id !== speler.id).map(p => esc(p.name));
  const tegen = anderen.length ? `, tegen ${anderen.join(' en ')}` : '';
  const uitslag = g.tie ? 'Gelijk' : g.players.length > 1 ? esc(winnaar.name) : komma(avg3(winnaar.stats));
  return `<li><button class="game-row c${winnaar.color}" data-g="${g.id}">
    <span><b>${modeLabel(g)}</b><small><time datetime="${dag.toISOString()}">${datum}</time>${tegen}</small></span>
    <span class="afloop"><b>${uitslag}</b>${stand ? `<small>${stand}</small>` : ''}</span>${icon('chev')}
  </button></li>`;
}
