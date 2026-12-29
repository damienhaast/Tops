// Online: laten weten dat je er bent, vrienden uitdagen en tijdens een potje op afstand de worpen gelijk houden.
import { db } from '../opslag.js';
import { vraag } from './account.js';
import { naarWorpen, vanWorpen } from './gedeeld.js';

const TEKEN = 10e3; // zo vaak laten we weten dat we er zijn, en kijken we wie er is
const TEKEN_STIP = 5e3; // als de stippen van je vrienden in beeld zijn
const TEKEN_POTJE = 30e3;
const KIJK = 1300; // zo vaak kijken we naar de worpen van de ander
const KIJK_ZELF = 2500; // en als we zelf aan de beurt zijn
const OPNIEUW = 2500; // na een fout

const wacht = ms => new Promise(r => setTimeout(r, ms));

/* ---------- wie is er ---------- */

let aanwezig = new Map(); // account -> speelt hij nu een potje?
let klok;
/** 'online', 'bezet' of leeg. */
export function toestand(p) {
  if (!db.account || !p?.acc || !aanwezig.has(p.acc)) return '';
  return aanwezig.get(p.acc) ? 'bezet' : 'online';
}
const inPotje = () => !!document.querySelector('.game');
function pauze() {
  if (inPotje()) return TEKEN_POTJE;
  return document.querySelector('.home, .spelers') ? TEKEN_STIP : TEKEN;
}

async function geefTeken() {
  clearTimeout(klok);
  if (document.hidden) return;
  const oud = JSON.stringify([...aanwezig]);
  let uitdaging = null;
  if (db.account && !db.account.uit) {
    try {
      const d = await vraag('online', { bezet: inPotje() });
      aanwezig = new Map(d.online.map(v => [v.id, v.bezet]).sort());
      uitdaging = d.vraag;
    } catch {
      aanwezig = new Map();
    }
  } else aanwezig = new Map();
  const veranderd = JSON.stringify([...aanwezig]) !== oud;
  document.dispatchEvent(new CustomEvent('online', { detail: { veranderd, uitdaging } }));
  clearTimeout(klok);
  klok = setTimeout(geefTeken, pauze());
}
/** Meteen een teken geven, bijvoorbeeld als er een potje begint of net iemand is gekoppeld. */
export const meldNu = () => void geefTeken();
export function volgOnline() {
  geefTeken();
  addEventListener('online', geefTeken);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return geefTeken();
    clearTimeout(klok);
    if (db.account && !inPotje()) vraag('online', { weg: true }, true).catch(() => {});
  });
}

/* ---------- uitdagen ---------- */

export const daagUit = (acc, spel) => vraag('duel/nieuw', { naar: acc, spel });
export const geefAntwoord = (id, ja) => vraag('duel/antwoord', { id, ja });
export const stopDuel = id => vraag('duel/stop', { id });
/** Wacht tot de ander antwoordt. Geeft 'speelt', 'nee', 'gestopt' of leeg als het te lang duurt. */
export async function wachtOpAntwoord(id, nogBezig) {
  const tot = Date.now() + 60e3;
  while (Date.now() < tot && nogBezig()) {
    await wacht(1500);
    const d = await vraag('duel/stand', { id, nr: 0 }).catch(() => null);
    if (d && d.stand !== 'vraag') return d.stand;
  }
  return '';
}

/* ---------- worpen gelijk houden ---------- */

const zelfdeWorp = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Hoeveel worpen vooraan in twee lijsten gelijk zijn. */
function gelijkTot(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && zelfdeWorp(a[i], b[i])) i++;
  return i;
}

/** Houdt de worpen van een online potje gelijk met de server.
    `lees` geeft de worpen hier, `ontvang` krijgt die van de ander, `aanMij` zegt of ik gooi,
    `meld` krijgt 'goed', 'weg' (de ander is er even niet) of 'los' (geen verbinding), en `klaar` volgt als het potje is gestopt. */
export function volgDuel({ id, lees, ontvang, aanMij, meld, klaar }) {
  let nr = -1; // de laatste stand die we van de server kennen; -1 is nog niets, -2 is verouderd
  let daar = []; // de worpen die daar staan
  let loopt = true;
  let porren = () => {};
  const rust = ms =>
    new Promise(r => {
      const t = setTimeout(r, ms);
      porren = () => {
        clearTimeout(t);
        r();
      };
    });

  async function verstuur() {
    const hier = naarWorpen(lees());
    const vanaf = gelijkTot(hier, daar);
    if (vanaf === hier.length && vanaf === daar.length) return;
    const d = await vraag('duel/zet', { id, nr, vanaf, bij: hier.slice(vanaf, vanaf + 400) });
    nr = d.nr;
    daar = hier.slice(0, vanaf + 400);
  }
  async function haalOp() {
    const d = await vraag('duel/stand', { id, nr });
    if (!loopt) return;
    if (d.stand === 'gestopt') return stop(d.door !== db.account?.id);
    meld(d.weg ? 'weg' : 'goed');
    if (!d.worpen || d.nr === nr) return;
    // Schreven we zelf als laatste, of staat er nog hetzelfde, dan klopt de lijst hier. Wat er nog niet staat, gaat straks mee.
    const vanMij = !d.door || d.door === db.account?.id;
    const zelfde = nr !== -1 && zelfdeWorp(d.worpen, daar);
    nr = d.nr;
    daar = d.worpen;
    if (!vanMij && !zelfde && !isGelijk()) ontvang(vanWorpen(daar));
  }
  const isGelijk = () => {
    const hier = naarWorpen(lees());
    return hier.length === daar.length && gelijkTot(hier, daar) === daar.length;
  };
  function stop(doorAnder) {
    loopt = false;
    porren();
    klaar(doorAnder);
  }
  const lus = (async () => {
    while (loopt) {
      try {
        if (nr >= 0) await verstuur();
        await haalOp();
        // Gooide er iemand tijdens het verzoek, dan gaat dat meteen mee.
        if (loopt && isGelijk()) await rust(aanMij() ? KIJK_ZELF : KIJK);
      } catch (e) {
        if (!loopt) return;
        if (e.status === 404) return stop(true);
        if (e.status === 409 || e.status === 410) nr = -2; // de ander was net eerder, of het potje is gestopt
        else {
          meld('los');
          await rust(OPNIEUW);
        }
      }
      while (loopt && document.hidden) await wacht(1000);
    }
  })();
  return {
    stuur: () => porren(),
    /** Stuurt nog wat er klaarstaat en houdt dan op. */
    async sluit() {
      loopt = false;
      porren();
      await lus;
      for (let i = 0; i < 20 && nr >= 0; i++) {
        try {
          return await verstuur();
        } catch (e) {
          if (e.status >= 400 && e.status < 500 && e.status !== 429) return;
          await wacht(OPNIEUW);
        }
      }
    },
  };
}
