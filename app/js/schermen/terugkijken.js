// Een gespeeld potje terugkijken: de afloop en de cijfers, van het hele potje of per leg.
import { verwijderPotje } from '../account/bewaren.js';
import { sync } from '../account/account.js';
import { $, app, bar, bijFormaat, dialog, esc, header } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { LAND, t } from '../onderdelen/taal.js';
import { toonCijfers } from './cijfers.js';
import { eindstand, modeLabel } from './uitslag.js';

function kopHtml(g) {
  const winnaar = g.players[g.winner];
  const stand = eindstand(g);
  const alleen = g.players.length < 2;
  const wint = g.tie ? t`Gelijk` : alleen ? esc(winnaar.name) : t`${esc(winnaar.name)} wint`;
  const tijd = { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' };
  const dag = new Date(g.at);
  return `<div class="afloop c${winnaar.color}">
    <p><b>${wint}${stand ? ` ${t`met ${stand}`}` : ''}</b></p>
    <time datetime="${dag.toISOString()}">${dag.toLocaleString(LAND, tijd)}</time>
  </div>`;
}

/** Laat een potje uit Statistieken zien. `terug` gaat terug naar de lijst. */
export function toonTerugkijken(g, terug) {
  bar();
  bijFormaat(null);
  app.innerHTML = `<main class="view terugkijken">${header(modeLabel(g), terug)}
    <div class="scroll"><div class="pad">
      ${kopHtml(g)}
      <section id="cijfers" aria-label="${t`Cijfers`}"></section>
      <button class="btn quiet" id="g-del">${icon('trash')}${t`Verwijder potje`}</button>
    </div></div>
  </main>`;
  toonCijfers($('#cijfers'), g);
  kort($('.terugkijken'), 'in', 1400);
  $('#g-del').onclick = () => vraagVerwijderen(g, terug);
}

function vraagVerwijderen(g, terug) {
  dialog(
    `<h2 id="sheet-title">${t`Potje verwijderen?`}</h2>
    <p>${t`De uitslag en de cijfers tellen dan niet meer mee.`}</p>
    <div class="stack">
      <button class="btn quiet" id="g-weg">${t`Verwijder`}</button>
      <button class="btn" data-close>${t`Behoud`}</button>
    </div>`,
    d => {
      $('#g-weg', d).onclick = () => {
        verwijderPotje(g);
        sync();
        d.close();
        terug();
      };
    },
  );
}
