// Een vriend uitdagen voor een potje online, en zelf uitgedaagd worden.
import { db, save } from '../opslag.js';
import { isIk, toonNaam } from '../account/account.js';
import { daagUit, geefAntwoord, meldNu, stopDuel, wachtOpAntwoord } from '../account/online.js';
import { $, dialog, esc, toast } from '../onderdelen/scherm.js';
import { t } from '../onderdelen/taal.js';
import { doe } from './account.js';
import { naarPotje } from './potje.js';
import { KLEURVOLGORDE } from './spelers.js';
import { spelKort } from './spelregels.js';

const spelerVan = acc => db.players.find(p => p.acc === acc);

/** Begint het potje op dit toestel. Wie uitdaagde, gooit als eerste. */
function begin({ id, van, naar, spel }) {
  const ik = db.players.find(isIk);
  const spelers = [van, naar].map(spelerVan);
  if (!ik || spelers.includes(undefined)) return toast(t`Deze vriend staat niet meer in je lijst`);
  if (db.live?.cfg.duel && db.live.cfg.duel.id !== id) stopDuel(db.live.cfg.duel.id).catch(() => {});
  const [een, twee] = spelers;
  const kleur = een.color === twee.color ? KLEURVOLGORDE.find(k => k !== een.color) : twee.color;
  const players = [een, { ...twee, color: kleur }].map((p, i) => ({
    id: p.id,
    name: toonNaam(spelers[i]),
    color: p.color,
  }));
  const cfg = { ...spel, players, duel: { id, ik: spelers.indexOf(ik) } };
  db.live = { cfg, events: [] };
  save();
  naarPotje(cfg, []);
}

/** Daagt een vriend uit en wacht op antwoord. */
export function vraagPotje(vriend, spel) {
  const naam = esc(toonNaam(vriend));
  const html = `<h2 id="sheet-title">${t`${naam} uitdagen`}</h2>
    <p role="status">${t`Wachten op antwoord…`}</p>
    <div class="stack"><button class="btn quiet" data-close>${t`Annuleer`}</button></div>`;
  dialog(html, async d => {
    const vlak = d.firstElementChild;
    const nogBezig = () => d.open && d.firstElementChild === vlak;
    let duel;
    try {
      duel = await daagUit(vriend.acc, spel);
    } catch (e) {
      if (nogBezig()) d.close();
      return toast(e.message);
    }
    // Hij daagde jou net ook uit: dan begint dat potje meteen.
    const spelen = duel.van ? { ...duel, naar: db.account.id } : { id: duel.id, van: db.account.id, naar: vriend.acc, spel };
    const stand = duel.van ? 'speelt' : await wachtOpAntwoord(duel.id, nogBezig);
    if (!nogBezig()) return stopDuel(duel.id).catch(() => {});
    d.close();
    if (stand === 'speelt') return begin(spelen);
    if (!stand) stopDuel(duel.id).catch(() => {});
    toast(stand === 'nee' ? t`${toonNaam(vriend)} kan nu niet` : t`${toonNaam(vriend)} reageert niet`);
  });
}

let gevraagd = null; // de uitdaging die nu in beeld is, of net is beantwoord
/** Laat een uitdaging zien, of haalt hem weg als hij niet meer geldt. */
export function toonUitdaging(uitdaging) {
  const open = $('#sheet[open] #uitdaging');
  if (open && uitdaging?.id !== open.dataset.id) {
    gevraagd = null;
    $('#sheet').close();
    toast(t`De uitdaging geldt niet meer`);
    return;
  }
  if (!uitdaging || uitdaging.id === gevraagd || $('#sheet').open || $('.game')) return;
  const vriend = spelerVan(uitdaging.van);
  if (!vriend) return;
  gevraagd = uitdaging.id;
  const html = `<div id="uitdaging" data-id="${uitdaging.id}">
    <h2 id="sheet-title">${t`${esc(toonNaam(vriend))} daagt je uit`}</h2>
    <p>${spelKort(uitdaging.spel)}. ${t`Jullie gooien allebei op je eigen bord.`}</p>
    <div class="stack">
      <button class="btn quiet" data-close>${t`Nu niet`}</button>
      <button class="btn" id="u-ja">${t`Speel mee`}</button>
    </div>
  </div>`;
  dialog(html, d => {
    let ja = false;
    $('#u-ja', d).onclick = e =>
      doe(e.currentTarget, async () => {
        const duel = await geefAntwoord(uitdaging.id, true);
        ja = true;
        d.close();
        begin({ ...duel, naar: db.account.id });
      });
    const dicht = () => {
      if (!ja && gevraagd === uitdaging.id) geefAntwoord(uitdaging.id, false).catch(() => {});
      meldNu();
    };
    d.addEventListener('close', dicht, { once: true });
  });
}
