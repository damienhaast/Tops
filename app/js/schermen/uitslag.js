// Uitslag van een potje: wie won, en de cijfers.
import { MODES } from '../spel/regels.js';
import { $, app, bar, bijFormaat, esc } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { t } from '../onderdelen/taal.js';
import { nogEenPotje } from './potje.js';
import { vraagPotje } from './uitdagen.js';
import { db } from '../opslag.js';
import { toonStart } from './start.js';
import { toonCijfers } from './cijfers.js';

export const modeLabel = ({ mode, opts }) => (mode === 'x01' ? String(opts.start) : t(MODES[mode].title));

/** De stand in sets of legs, de winnaar eerst: 3–1 in legs. Leeg bij één leg, gelijkspel of meer dan twee spelers. */
export function eindstand({ opts, players, winner, tie }) {
  const telt = opts.sets > 1 ? 'sets' : 'legs';
  if (tie || players.length !== 2 || !(opts[telt] > 1)) return '';
  return `${players[winner][telt]}–${players[1 - winner][telt]} in ${telt}`;
}

function onderschrift(S, cfg, stand) {
  if (S.players.length < 2) return t`${modeLabel(cfg)} klaar`;
  if (S.tie) return t`Niemand wint`;
  return S.turn.shanghai ? t`wint met een Shanghai` : stand ? t`wint met ${stand}` : t`wint`;
}
/** `uitslag` is het potje zoals het bewaard is. */
export function toonUitslag(S, cfg, uitslag) {
  const { name, color } = S.players[S.winner];
  bar(color);
  app.innerHTML = `<main class="view result">
    <section class="field c${color}${color === 1 ? ' vilt' : ''}" aria-labelledby="winnaar">
      <div class="stralen"></div>
      <h1 class="num" id="winnaar">${S.tie ? t`Gelijk` : esc(name)}</h1>
      <p>${onderschrift(S, cfg, eindstand(uitslag))}</p>
    </section>
    <section class="cijfers" aria-label="${t`Cijfers`}">
      <div class="scroll"><div class="pad" id="cijfers"></div></div>
      <footer class="go">
        <button class="btn quiet" id="r-home">${t`Klaar`}</button>
        <button class="btn" id="r-again">${t`Nog een potje`}</button>
      </footer>
    </section>
  </main>`;
  toonCijfers($('#cijfers'), uitslag);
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
