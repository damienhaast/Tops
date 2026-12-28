// Statistieken per speler, met de gespeelde potjes.
import { db } from '../opslag.js';
import { avg3 } from '../spel/regels.js';
import { $, $$, app, bar, bijFormaat, esc, header, komma } from '../onderdelen/scherm.js';
import { VEER, kort, tel, vanaf } from '../onderdelen/beweging.js';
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
const gemiddeldeGetal = cijfers => avg3({ darts: totaal(cijfers, 'darts'), points: totaal(cijfers, 'points') });
const gemiddeldeVan = cijfers => komma(gemiddeldeGetal(cijfers));

/** Gemiddelde per beurt in X01, of null als de speler dat nog niet speelde. */
export function gemiddelde(p) {
  const cijfers = x01Cijfers(p.id);
  return totaal(cijfers, 'darts') ? gemiddeldeVan(cijfers) : null;
}

export function toonStatistieken(id) {
  verlaatPotje();
  bar();
  bijFormaat(null);
  const mensen = db.players.filter(p => p.bot == null);
  const speler = mensen.find(p => p.id === id) || mensen[0];
  const cirkel = p => `<li><button class="cirkel c${p.color}" data-p="${p.id}" aria-pressed="${p === speler}">
      <span class="rond" aria-hidden="true">${esc([...p.name][0].toUpperCase())}</span><b>${esc(toonNaam(p))}</b>
    </button></li>`;
  app.innerHTML = `<main class="view overzicht">${header('Statistieken', toonStart)}
    <div class="scroll"><div class="pad">
      ${mensen.length > 1 ? `<ul class="cirkels" aria-label="Speler">${mensen.map(cirkel).join('')}</ul>` : ''}
      <div class="inhoud" id="inhoud"></div>
    </div></div>
  </main>`;
  toonSpeler(speler);
  kort($('.overzicht'), 'in', 1400);
  $('.cirkel[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  for (const knop of $$('[data-p]')) knop.onclick = () => wisselSpeler(knop, mensen);
}

/** Alleen de cijfers wisselen: ze komen van de kant waar je op tikte. */
function wisselSpeler(knop, mensen) {
  const knoppen = $$('[data-p]');
  const oud = knoppen.findIndex(k => k.getAttribute('aria-pressed') === 'true');
  const nieuw = knoppen.indexOf(knop);
  if (oud === nieuw) return;
  for (const k of knoppen) k.setAttribute('aria-pressed', k === knop);
  const speler = mensen[nieuw];
  const vorige = gemiddeldeGetal(x01Cijfers(mensen[oud].id));
  toonSpeler(speler, vorige);
  vanaf($('.rond', knop), { scale: 0.8 }, 320, { easing: VEER });
  vanaf($('#inhoud'), { opacity: 0, translate: `${nieuw > oud ? 28 : -28}px 0` }, 340);
}

/** De cijfers en potjes van een speler. Het gemiddelde telt vanaf `vorige`. */
function toonSpeler(speler, vorige = 0) {
  const potjes = speler ? db.games.filter(g => g.players.some(p => p.id === speler.id)) : [];
  const cijfers = speler ? x01Cijfers(speler.id) : [];
  $('#inhoud').innerHTML = `${
    potjes.length
      ? `<section class="kant" aria-label="Cijfers">
      ${cijfers.length ? gemiddeldeHtml(cijfers) : ''}
      ${winstHtml(speler, potjes)}
      ${cijfers.length ? getallenHtml(cijfers) : ''}
    </section>`
      : ''
  }
    <section class="kant"><h2>Gespeeld</h2>
      ${
        potjes.length
          ? `<ul>${potjes
              .slice(0, 60)
              .map(g => potjeRij(g, speler))
              .join('')}</ul>`
          : '<p class="leeg">Nog geen potjes. Speel er een, dan verschijnt de uitslag hier.</p>'
      }
    </section>`;
  if (cijfers.length) tel($('#gem'), vorige, gemiddeldeGetal(cijfers), komma, 700);
  for (const knop of $$('[data-g]')) {
    knop.onclick = () => {
      const potje = db.games.find(g => g.id === knop.dataset.g);
      toonTerugkijken(potje, () => toonStatistieken(speler.id));
    };
  }
}

/** Het grote gemiddelde met het verloop eronder. */
function gemiddeldeHtml(cijfers) {
  const verloop = cijfers.slice(0, 20).reverse().map(avg3);
  return `<div class="blok">
      <div class="head"><b class="num" id="gem">${gemiddeldeVan(cijfers)}</b>
        <p>gemiddeld per beurt in<br>${cijfers.length} ${cijfers.length === 1 ? 'potje' : 'potjes'} X01</p></div>
      ${verloop.length > 1 ? grafiek(verloop) : ''}
    </div>`;
}
/** Een balk met hoeveel potjes tegen iemand anders er zijn gewonnen. */
function winstHtml(speler, potjes) {
  const samen = potjes.filter(g => g.players.length > 1);
  if (!samen.length) return '';
  const winst = samen.filter(g => !g.tie && g.players[g.winner].id === speler.id);
  return `<p class="winst" style="--p: ${winst.length / samen.length}"><b>${winst.length} van ${samen.length}</b> potjes gewonnen</p>`;
}
/** De andere cijfers van X01, twee naast elkaar. */
function getallenHtml(cijfers) {
  const som = naam => totaal(cijfers, naam);
  const uitgooi = Math.max(0, ...cijfers.map(c => c.hiOut));
  const besteLeg = Math.min(...cijfers.map(c => c.best || Infinity));
  const getal = (naam, waarde) => `<div><dt>${naam}</dt><dd class="num">${waarde}</dd></div>`;
  return `<dl class="getallen">
      ${getal('Scorend gem.', scorend({ scoorPijlen: som('scoorPijlen'), scoorPunten: som('scoorPunten') }))}
      ${getal('Eerste negen', som('f9d') ? komma((som('f9p') / som('f9d')) * 3) : '–')}
      ${getal('Dubbels', procent(som('dblHit'), som('dblAtt')))}
      ${getal('Beste uitgooi', uitgooi || '–')}
      ${getal('Beste leg', Number.isFinite(besteLeg) ? besteLeg : '–')}
      ${getal('180’s', som('c180'))}
    </dl>`;
}

function grafiek(waarden) {
  const B = 358;
  const H = 64;
  const hoogste = Math.max(...waarden);
  const laagste = Math.min(...waarden);
  const x = i => 2 + (i * (B - 8)) / (waarden.length - 1);
  const y = v => H - 6 - ((v - laagste) / (hoogste - laagste || 1)) * (H - 12);
  const uitleg = `Gemiddelde van de laatste ${waarden.length} potjes, van ${komma(waarden[0])} naar ${komma(waarden.at(-1))}`;
  return `<svg viewBox="0 0 ${B} ${H}" class="verloop" role="img" aria-label="${uitleg}">
        <polyline class="lijn" pathLength="1" points="${waarden.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
        <circle class="nu" cx="${x(waarden.length - 1)}" cy="${y(waarden.at(-1))}" r="6"/>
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
