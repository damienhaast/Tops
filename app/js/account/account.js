// Account op dit toestel: inloggen met een passkey, spelers koppelen en uitslagen versturen en ophalen.
// Zonder account doet dit bestand niets en blijft alles op het toestel.
import { db, save, uid, voegPotjeToe } from '../opslag.js';
import { t } from '../onderdelen/taal.js';
import { haalBewaard, stuurBewaard } from './bewaren.js';
import { ACCOUNT, MAX_GEDEELD, naamVan, naarB64, schoonPotje, vanB64 } from './gedeeld.js';

db.account ??= null;
db.sync ??= { van: null, na: 0, wacht: [], gezien: [], uit: {} };
/** Begint opnieuw voor een ander account. Potjes van het vorige account gaan niet mee naar het nieuwe. */
const leeg = van => {
  db.games.forEach(g => {
    delete g.bewaard;
    if (db.sync.van && van) g.ander = true;
  });
  db.players.forEach(p => delete p.acc);
  db.sync = { van, na: 0, wacht: [], gezien: [], uit: {} };
};
const GEDULD = 20e3; // zo lang mag de server erover doen; anders blijft een verzoek soms voor altijd hangen
const meld = (soort, data) => document.dispatchEvent(new CustomEvent('account', { detail: { soort, ...data } }));

/** Met `blijf` gaat het verzoek ook door als de app net wordt gesloten. */
export async function vraag(pad, body, blijf = false) {
  let r;
  try {
    const soort = body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: blijf }
      : { cache: 'no-store' };
    r = await fetch('/api/' + pad, { ...soort, signal: AbortSignal.timeout(GEDULD) });
  } catch {
    throw Object.assign(Error(t`Geen internet. Probeer het straks opnieuw.`), { status: 0 });
  }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d)
    throw Object.assign(Error(t(d?.fout || 'De server is nu niet bereikbaar')), { status: d?.fout ? r.status : 503 });
  return d;
}

/* ---------- passkey ---------- */
export const kanPasskey = () =>
  !!window.PublicKeyCredential && !!AuthenticatorAttestationResponse.prototype.getPublicKey;
const afgebroken = e => {
  throw e.status != null
    ? e
    : Object.assign(
        Error(
          e.name === 'NotAllowedError'
            ? t`Niet gelukt of geannuleerd. Probeer het opnieuw.`
            : t`Dit toestel kan geen passkey maken`,
        ),
        { kanNiet: true },
      );
};

/** Maakt een account. `speler` is wie je zelf bent op dit toestel, of null voor een nieuwe speler. */
export async function maakAccount(naam, speler) {
  naam = naamVan(naam);
  const b = await vraag('begin', { soort: 'nieuw' });
  const c = await navigator.credentials
    .create({
      publicKey: {
        challenge: vanB64(b.challenge),
        rp: { id: location.hostname, name: 'Tops' },
        user: { id: new TextEncoder().encode(b.account), name: naam, displayName: naam },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
        attestation: 'none',
        timeout: 3e5,
      },
    })
    .catch(afgebroken);
  const r = c.response;
  const d = await vraag('nieuw', {
    naam,
    id: c.id,
    clientData: naarB64(r.clientDataJSON),
    authData: naarB64(r.getAuthenticatorData()),
    spki: naarB64(r.getPublicKey()),
    alg: r.getPublicKeyAlgorithm(),
  });
  binnen(d.account, speler);
}
export async function logIn() {
  const b = await vraag('begin', { soort: 'inloggen' });
  const c = await navigator.credentials
    .get({
      publicKey: {
        challenge: vanB64(b.challenge),
        rpId: location.hostname,
        userVerification: 'required',
        timeout: 3e5,
      },
    })
    .catch(afgebroken);
  const r = c.response;
  const d = await vraag('inloggen', {
    id: c.id,
    clientData: naarB64(r.clientDataJSON),
    authData: naarB64(r.authenticatorData),
    handtekening: naarB64(r.signature),
  });
  binnen(d.account, undefined);
  await sync();
}
function binnen(a, speler) {
  if (db.sync.van !== a.id) leeg(a.id);
  db.account = { id: a.id, naam: a.naam };
  if (speler) {
    speler.acc = a.id;
    speler.name = a.naam;
  } else {
    const { id } = koppel(a, speler === null);
    db.setup.ids = [...new Set([id, ...db.setup.ids])].slice(0, 6); // jij doet meteen mee
  }
  save();
}
/** Je eigen naam. Die staat op de server, zodat gekoppelde spelers hem ook krijgen. */
export async function hernoem(naam) {
  const { account } = await vraag('naam', { naam: naamVan(naam) });
  db.account.naam = account.naam;
  db.players.filter(isIk).forEach(p => (p.name = account.naam));
  save();
}
export async function logUit() {
  await vraag('uitloggen', {});
  db.account = null;
  save();
}
export async function verwijderAccount() {
  await vraag('verwijder', {});
  db.account = null;
  leeg(null);
  save();
}

/* ---------- spelers koppelen ---------- */
const VERZONNEN = /^(?:Speler|Player) (\d+)$/;
/** Een naam die de app zelf verzon, zoals Speler 2. */
export const naamloos = p => VERZONNEN.test(p.name);
export const isIk = p => !!db.account && p.acc === db.account.id;
export const isVriend = p => !!db.account && !!p.acc && !isIk(p);
/** Ben jij dit, ook als je nu niet bent ingelogd? */
export const isEigen = p => !!p.acc && p.acc === db.sync.van;
/** Jij als speler. Zonder account is dat de eerste speler op dit toestel. */
export const eigenSpeler = () => db.players.find(isEigen) || db.players.find(p => p.bot == null);

export const zelfdeNaam = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** De naam om te laten zien. Heten er meer spelers zo, dan krijgt de tweede een 2. Jij houdt altijd je gewone naam. */
export function toonNaam(p) {
  if (p.bot != null) return p.name;
  if (naamloos(p)) return t`Speler ${VERZONNEN.exec(p.name)[1]}`;
  const zelfde = db.players.filter(q => q.bot == null && zelfdeNaam(q.name, p.name));
  zelfde.sort((a, b) => isEigen(b) - isEigen(a));
  return metNummer(p.name, zelfde.indexOf(p) + 1);
}
const metNummer = (naam, nr) => (nr > 1 ? `${naam.slice(0, 16).trim()} ${nr}` : naam);
/** Is er al een andere speler met deze naam? */
export const naamBezet = (naam, p) => db.players.some(q => q !== p && q.bot == null && zelfdeNaam(q.name, naam));

/** Gasten met dezelfde naam als iemand die net is gekoppeld. Of het dezelfde is, weet alleen de gebruiker. */
export function misschienDezelfde() {
  const S = db.sync;
  while (S.vraag?.length) {
    const vriend = db.players.find(p => p.acc === S.vraag[0]);
    const gast = vriend && db.players.find(p => p.bot == null && !p.acc && zelfdeNaam(p.name, vriend.name));
    const samen = gast && db.games.some(g => [gast, vriend].every(p => g.players.some(s => s.id === p.id)));
    if (gast && !samen) return { gast, vriend };
    S.vraag.shift();
  }
  return null;
}
/** Het antwoord. Bij ja krijgt de gast het account, met de potjes van allebei. */
export function antwoordDezelfde({ gast, vriend }, ja) {
  db.sync.vraag.shift();
  if (ja) {
    const over = p => p.id === vriend.id && (p.id = gast.id);
    db.games.forEach(g => g.players.forEach(over));
    db.live?.cfg.players.forEach(over);
    db.setup.ids = [...new Set(db.setup.ids.map(id => (id === vriend.id ? gast.id : id)))];
    gast.acc = vriend.acc;
    gast.name = vriend.name;
    db.players = db.players.filter(p => p !== vriend);
  }
  save();
}

/** Zoekt de speler bij een account, en maakt hem anders aan. Alleen jijzelf wordt op naam herkend. */
function koppel(a, nieuw) {
  let p = db.players.find(q => q.acc === a.id);
  if (p) return p;
  const gast = db.players.find(q => q.bot == null && !q.acc && zelfdeNaam(q.name, a.naam));
  if (!nieuw && a.id === db.account.id) p = gast;
  else if (!nieuw && gast) (db.sync.vraag ??= []).push(a.id);
  if (!p && !nieuw) {
    p = db.players.find(
      q => q.bot == null && !q.acc && naamloos(q) && !db.games.some(g => g.players.some(s => s.id === q.id)),
    );
    if (p) {
      p.name = a.naam;
      db.setup.ids = db.setup.ids.filter(id => id !== p.id);
    }
  } // Speler 1 en 2 van een lege app
  if (!p) {
    const vrij = [1, 3, 0, 4, 5, 2].find(c => !db.players.some(q => q.color === c));
    p = { id: uid(), name: a.naam, color: vrij ?? 4 };
    db.players.push(p);
  }
  p.acc = a.id;
  return p;
}
/** Maakt een link om iemand uit te nodigen; met `speler` hoort hij straks bij die speler. */
export async function nodigUit(speler) {
  const u = await vraag('uitnodiging', {});
  db.sync.uit[u.id] = speler?.id || '';
  save();
  return `${location.origin}/#samen=${u.code}`;
}
export const wieNodigtUit = code => vraag('uitnodiging/bekijk', { code });
export async function neemAan(code) {
  const { van } = await vraag('uitnodiging/aan', { code });
  db.sync.gezien = db.sync.gezien.filter(i => i !== van); // ook als je hem eerder verwijderde
  await sync();
}
export async function ontkoppel(p) {
  await vraag('vriend/weg', { id: p.acc });
  db.sync.gezien = db.sync.gezien.filter(i => i !== p.acc);
  delete p.acc;
  save();
}

function verwerkVrienden(lijst) {
  const S = db.sync;
  const nieuw = [];
  for (const v of lijst) {
    const p = db.players.find(q => q.id === S.uit[v.uit] && !q.acc);
    const bekend = db.players.find(q => q.acc === v.id);
    if (bekend) bekend.name = v.naam;
    else if (p) {
      p.acc = v.id;
      p.name = v.naam;
      nieuw.push(p.name);
    } else if (!S.gezien.includes(v.id) || v.uit in S.uit) nieuw.push(koppel(v).name);
    if (!S.gezien.includes(v.id)) S.gezien.push(v.id);
    if (v.uit) delete S.uit[v.uit];
  }
  const nog = new Set(lijst.map(v => v.id).concat(db.account.id));
  db.players.forEach(p => {
    if (p.acc && !nog.has(p.acc)) delete p.acc;
  });
  S.gezien = S.gezien.filter(i => nog.has(i));
  save();
  if (nieuw.length) meld('gekoppeld', { namen: nieuw });
}

/* ---------- uitslagen ---------- */
/** Na een potje: bewaar het bij je account, en zet de uitslag klaar voor wie meespeelde. Online doet ieder dat zelf. */
export function deelPotje(g, online) {
  if (!db.account) return;
  if (!online && g.players.filter(p => p.bot == null).length > 1) db.sync.wacht.push(g.id);
  save();
  sync();
}

async function verstuur() {
  const S = db.sync;
  while (S.wacht.length) {
    const g = db.games.find(x => x.id === S.wacht[0]);
    const klaar = () => {
      S.wacht.shift();
      save();
    };
    if (!g) {
      klaar();
      continue;
    }
    const players = g.players.map(p => {
      const speler = p.bot == null && db.players.find(q => q.id === p.id);
      if (speler?.acc) return { ...p, name: speler.name, acc: speler.acc };
      return { ...p, name: p.name.trim().slice(0, 18) };
    });
    if (!players.some(p => p.acc && p.acc !== db.account.id)) {
      klaar();
      continue;
    }
    try {
      const worpen = g.worpen?.length <= MAX_GEDEELD ? g.worpen : undefined;
      const r = await vraag('potje', { ...g, players, worpen });
      klaar();
      if (r.naar) meld('verstuurd', { id: g.id, naar: r.naar });
    } catch (e) {
      if ([400, 403, 404, 413].includes(e.status)) klaar();
      else throw e;
    } // geen internet of te druk: later nog eens
  }
}
function verwerkPotje(van, potje, zelf = false) {
  if (!ACCOUNT.test(van)) return null;
  let g;
  try {
    g = schoonPotje(potje);
  } catch {
    return null;
  }
  const id = zelf ? g.id : `${van}.${g.id}`;
  if (db.games.some(x => x.id === id)) return null;
  g.players = g.players.map(({ acc, ...p }) => {
    const hier = acc && db.players.find(q => q.acc === acc);
    return { ...p, id: hier ? hier.id : `${van}.${acc || p.name.toLowerCase()}`, name: hier ? toonNaam(hier) : p.name };
  });
  g.players.forEach((p, i) => {
    const eerder = g.players.slice(0, i).filter(q => zelfdeNaam(q.name, p.name)).length;
    p.name = metNummer(p.name, eerder + 1);
  });
  if (!g.players.some(p => p.id === db.players.find(isIk)?.id)) return null;
  g = { ...g, id, ...(!zelf && { van }), at: Math.min(g.at, Date.now()) };
  voegPotjeToe(g);
  return g;
}

/** Uitslagen die je zelf ooit deelde, uit de tijd dat potjes nog niet bij je account werden bewaard. */
function verwerkEerder(potjes, vrienden) {
  verwerkVrienden(vrienden);
  return potjes.filter(p => verwerkPotje(db.account.id, p, true)).length;
}
/** Bewaren mag de rest niet tegenhouden: lukt het niet, dan proberen we het de volgende keer weer. */
async function probeer(doen) {
  try {
    return await doen();
  } catch (e) {
    if (e.status === 401 || e.status === 0) throw e;
    console.warn('Bewaren lukt nu niet', e);
    return null;
  }
}

let bezig = null;
let nogEens = false;
/** Haalt nieuwe uitslagen op en verstuurt wat klaarstaat. Mag altijd: zonder account of internet gebeurt er niets. */
export function sync() {
  if (!db.account) return Promise.resolve(false);
  if (bezig) {
    nogEens = true;
    return bezig;
  }
  return (bezig = (async () => {
    const wie = db.account.id;
    const zelfde = () => db.account?.id === wie;
    try {
      do {
        nogEens = false;
        const mag = () => zelfde() && !document.querySelector('.game'); // tijdens een potje veranderen we niets aan de spelers
        const bewaard = mag() && (await probeer(() => haalBewaard(mag, verwerkEerder)));
        if (!zelfde()) return false;
        if (bewaard && (bewaard.vers || bewaard.nieuw)) meld('bewaard', bewaard);
        const nieuw = [];
        let d;
        do {
          d = await vraag('nieuws?na=' + db.sync.na);
          if (!zelfde()) return false;
          delete db.account.uit;
          db.account.naam = naamVan(d.ik.naam);
          verwerkVrienden(d.vrienden);
          (db.players.find(isIk) || koppel(d.ik)).name = db.account.naam;
          for (const p of d.potjes) {
            const g = verwerkPotje(p.van, p.potje);
            if (g) nieuw.push(g);
            db.sync.na = p.nr;
          }
          save();
        } while (d.potjes.length === 50);
        if (nieuw.length) meld('uitslagen', { potjes: nieuw });
        await verstuur();
        if (bewaard && mag() && (await probeer(() => stuurBewaard(mag))) === false) nogEens = true;
      } while (nogEens);
      return true;
    } catch (e) {
      if (e.status === 401 && zelfde()) {
        db.account.uit = true;
        save();
      }
      return false;
    } finally {
      bezig = null;
    }
  })());
}
export function volgAccount() {
  navigator.storage?.persist?.().catch(() => {}); // dan ruimt de browser het niet zelf op bij weinig ruimte
  sync();
  addEventListener('online', sync);
  let laatst = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - laatst > 15000) {
      laatst = Date.now();
      sync();
    }
  });
}
