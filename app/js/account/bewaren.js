// Je spelers, potjes en instellingen bewaren bij je account. Na wissen of op een nieuw toestel komen ze na inloggen terug.
// Alleen jijzelf krijgt deze gegevens. Uitslagen voor vrienden gaan apart, zie account.js.
import { db, save, set, uid, voegPotjeToe } from '../opslag.js';
import { ACCOUNT, CIJFERS, schoonEigen } from './gedeeld.js';
import { isIk, naamloos, vraag, zelfdeNaam } from './account.js';

const PER_KEER = 20; // zoveel potjes gaan er tegelijk naar de server
const MAX_TEKST = 150e3; // en hooguit zoveel tekens
const SPELER_ID = /^[\w.-]{1,40}$/;

/* db.sync.bewaard: op (welke stand van de server we kennen), na (tot welk potje we bij zijn) en
   mijn (de stand die we het laatst stuurden of overnamen; is hij nu anders, dan is hier iets veranderd). */
const boek = () => (db.sync.bewaard ??= { op: 0, na: 0, mijn: '' });

/* ---------- spelers, keuzes en instellingen ---------- */

/** Alles behalve de potjes, als tekst. */
function mijnStand() {
  const players = db.players.map(({ id, name, color, acc, bot, gem }) => ({ id, name, color, acc, bot, gem }));
  const { mode, opts, ids } = db.setup;
  return JSON.stringify({ players, setup: { mode, opts, ids }, settings: set, na: db.sync.na, uit: db.sync.uit });
}
function schoneSpelers(lijst) {
  const goed = p => SPELER_ID.test(p?.id) && typeof p.name === 'string' && p.name && p.color >= 0 && p.color <= 5;
  return lijst.filter(goed).map(({ id, name, color, acc, bot, gem }) => ({
    id,
    name: name.slice(0, 18),
    color,
    ...(ACCOUNT.test(acc) && { acc }),
    ...(Number.isFinite(bot) && { bot }),
    ...(Number.isFinite(gem) && { gem }),
  }));
}

/** Een toestel waar nog niets op staat: geen potjes, en hooguit jij en de spelers die Tops zelf verzon. */
const isVers = () => !db.games.length && !db.live && db.players.every(p => isIk(p) || naamloos(p));

/** Zet alles terug op een leeg toestel. */
function zetTerug(stand, spelers) {
  db.players = spelers;
  const { mode, opts, ids } = stand.setup;
  db.setup = { ...db.setup, mode, opts: { ...db.setup.opts, ...opts }, ids, online: null };
  Object.assign(set, stand.settings);
  if (set.input === 'camera') set.input = 'manual'; // de camera moet je op elk toestel opnieuw richten
}

const hoortBij = (p, q) => {
  if (p.acc && q.acc) return p.acc === q.acc;
  if (p.bot != null || q.bot != null) return p.bot != null && q.bot != null && p.gem === q.gem;
  return zelfdeNaam(p.name, q.name);
};
/** Voegt de spelers van hier en van de server samen. Wie op allebei staat, krijgt overal het nummer van de server. */
function voegSamen(spelers) {
  const bezet = new Set(spelers.map(q => q.id));
  const gebruikt = new Set();
  const nieuwId = new Map();
  const over = [];
  for (const p of db.players) {
    const vrij = spelers.filter(q => !gebruikt.has(q));
    const zelfde = vrij.find(q => p.acc && p.acc === q.acc) || vrij.find(q => hoortBij(p, q));
    if (zelfde) {
      gebruikt.add(zelfde);
      nieuwId.set(p.id, zelfde.id);
      if (p.acc) zelfde.acc = p.acc;
    } else {
      const id = bezet.has(p.id) ? uid() : p.id;
      nieuwId.set(p.id, id);
      const gespeeld = db.games.some(g => g.players.some(s => s.id === p.id));
      if (gespeeld || !naamloos(p)) over.push({ ...p, id });
    }
  }
  const naar = id => nieuwId.get(id) ?? id;
  const zet = p => (p.id = naar(p.id));
  db.games.forEach(g => g.players.forEach(zet));
  db.live?.cfg.players.forEach(zet);
  db.setup.ids = db.setup.ids.map(naar);
  if (db.setup.online) db.setup.online = naar(db.setup.online);
  db.players = [...spelers, ...over];
}

/** Neemt de stand van de server over. Geeft terug of dit toestel leeg was. */
function verwerkStand(stand) {
  const B = boek();
  const spelers = schoneSpelers(stand.players);
  const vers = isVers();
  const zelfNiets = B.mijn && B.mijn === mijnStand();
  if (vers) zetTerug(stand, spelers);
  else if (zelfNiets) db.players = spelers;
  else voegSamen(spelers);
  db.sync.na = Math.max(db.sync.na, Number(stand.na) || 0);
  db.sync.uit = { ...stand.uit, ...db.sync.uit };
  B.mijn = vers || zelfNiets ? mijnStand() : '';
  return vers;
}

/* ---------- potjes ---------- */

/** Een potje klaar om te versturen, of null als er iets niet aan klopt. Oude potjes missen soms een cijfer. */
function klaarOmTeSturen(g) {
  const nul = Object.fromEntries(CIJFERS.map(naam => [naam, 0]));
  const players = g.players.map(p => ({ ...p, name: p.name.trim().slice(0, 18), stats: { ...nul, ...p.stats } }));
  try {
    return schoonEigen({ ...g, players });
  } catch {
    return null;
  }
}
function verwerkPotje({ id, potje }) {
  const hier = db.games.find(g => g.id === id);
  if (!potje) {
    if (hier) db.games = db.games.filter(g => g !== hier);
    return !!hier;
  }
  if (db.sync.weg?.includes(id)) return false;
  if (hier) {
    hier.bewaard = true;
    delete hier.ander;
    return false;
  }
  try {
    voegPotjeToe({ ...schoonEigen(potje), bewaard: true });
    return true;
  } catch {
    return false;
  }
}
/** Haalt een potje overal weg: hier, en bij je account. */
export function verwijderPotje(g) {
  db.games = db.games.filter(x => x !== g);
  if (g.bewaard) (db.sync.weg ??= []).push(g.id);
  save();
}

/* ---------- ophalen en versturen ---------- */

/** Haalt op wat er bij je account staat. `mag` zegt of dit nog kan: zelfde account en geen potje bezig.
    `eerder` krijgt uitslagen die je ooit deelde, als er nog niets is bewaard en dit toestel leeg is. */
export async function haalBewaard(mag, eerder) {
  const B = boek();
  const uit = { vers: false, nieuw: 0 };
  let d;
  do {
    d = await vraag(`bewaard?op=${B.op}&na=${B.na}`);
    if (!mag()) return null;
    const leeg = isVers();
    if (d.stand) uit.vers = verwerkStand(JSON.parse(d.stand));
    B.op = d.op;
    if (d.eerder && leeg) uit.nieuw += eerder(d.eerder, d.vrienden);
    for (const p of d.potjes) {
      if (verwerkPotje(p)) uit.nieuw++;
      B.na = p.nr;
    }
    save();
  } while (d.potjes.length === 50);
  return uit;
}

/** Stuurt nieuwe en verwijderde potjes. */
async function stuurPotjes(mag) {
  for (;;) {
    const weg = (db.sync.weg || []).slice(0, PER_KEER);
    const mee = [];
    let lengte = 0;
    for (const g of db.games) {
      if (g.bewaard || g.ander || mee.length + weg.length >= PER_KEER) continue;
      const potje = klaarOmTeSturen(g);
      if (!potje) continue;
      lengte += JSON.stringify(potje).length;
      if (mee.length && lengte > MAX_TEKST) break;
      mee.push({ g, potje });
    }
    if (!mee.length && !weg.length) return true;
    await vraag('bewaar', { potjes: mee.map(m => m.potje), weg });
    if (!mag()) return false;
    for (const { g } of mee) g.bewaard = true;
    if (weg.length) db.sync.weg = db.sync.weg.filter(id => !weg.includes(id));
    save();
  }
}
/** Stuurt wat hier is veranderd. Geeft false als een ander toestel net iets veranderde: dan eerst opnieuw ophalen. */
export async function stuurBewaard(mag) {
  if (!(await stuurPotjes(mag))) return true;
  const B = boek();
  const stand = mijnStand();
  if (stand === B.mijn) return true;
  const { op } = await vraag('bewaar', { stand, op: B.op });
  if (!mag()) return true;
  if (!op) return false;
  Object.assign(B, { op, mijn: stand });
  save();
  return true;
}
