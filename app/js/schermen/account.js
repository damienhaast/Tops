// Vensters voor je account: maken, inloggen, iemand uitnodigen en een uitnodiging aannemen.
import { db } from '../opslag.js';
import { $, $$, app, bar, bijFormaat, dialog, esc, toast } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { logo } from '../onderdelen/logo-iconen.js';
import { t } from '../onderdelen/taal.js';
import {
  antwoordDezelfde,
  isVriend,
  kanPasskey,
  logIn,
  logUit,
  maakAccount,
  misschienDezelfde,
  naamloos,
  neemAan,
  nodigUit,
  ontkoppel,
  sync,
  toonNaam,
  verwijderAccount,
  wieNodigtUit,
} from '../account/account.js';
import { qrSvg } from '../account/qr.js';
import { verlaatPotje } from './potje.js';
import { toonStart } from './start.js';

/** Een fout hoort bij het formulier zelf: onder een venster zou een melding verdwijnen. */
export function fout(tekst) {
  const plek = $('#sheet').open ? $('#sheet .in') : $('.welkom .pad');
  if (!plek) return toast(tekst);
  let p = $('.fout', plek);
  if (!p) {
    p = document.createElement('p');
    p.className = 'fout';
    p.setAttribute('role', 'alert');
    plek.append(p);
  }
  p.textContent = tekst;
  p.scrollIntoView({ block: 'nearest' });
}
/** Voert iets uit met de knop op slot. */
export async function doe(knop, fn, mis) {
  knop.disabled = true;
  $$('.fout').forEach(p => p.remove());
  try {
    await fn();
  } catch (e) {
    fout(e.message);
    mis?.(e);
  } finally {
    knop.disabled = false;
  }
}

/** Naam invullen, en kiezen wie je bent als er al spelers met een naam zijn. */
function naamVelden(spelers) {
  const knop = (id, naam) => `<button type="button" class="chip" data-w="${id}">${naam}</button>`;
  const keuze = `<p class="vraag" id="a-wie">${t`Wie ben jij?`}</p>
    <div class="chips" role="group" aria-labelledby="a-wie">
      ${spelers.map(p => knop(p.id, esc(toonNaam(p)))).join('')}${knop('', t`Iemand anders`)}
    </div>`;
  return `${spelers.some(p => !naamloos(p)) ? keuze : ''}
    <label for="a-naam">${t`Je naam`}</label>
    <input type="text" id="a-naam" maxlength="18" autocomplete="off">
    <p class="klein">${t`Je logt in met je vingerafdruk of schermvergrendeling.`}</p>`;
}
/** Maakt het formulier bedienbaar. `klaar` volgt als er een account is, `mis` als dat niet lukte. */
function bindFormulier(spelers, klaar, mis) {
  const naam = $('#a-naam');
  let wie = null;
  const kies = id => {
    wie = spelers.find(p => p.id === id) || null;
    for (const knop of $$('[data-w]')) knop.setAttribute('aria-pressed', knop.dataset.w === (wie?.id || ''));
    naam.value = wie && !naamloos(wie) ? wie.name : '';
  };
  for (const knop of $$('[data-w]')) {
    knop.onclick = () => {
      kies(knop.dataset.w);
      if (!naam.value) naam.focus();
    };
  }
  kies(spelers[0]?.id);
  $('#a-form').onsubmit = e => {
    e.preventDefault();
    if (!naam.value.trim()) {
      fout(t`Vul eerst je naam in`);
      return naam.focus();
    }
    naam.blur(); // het toetsenbord weg
    const maak = async () => {
      await maakAccount(naam.value, wie);
      klaar();
    };
    doe($('#a-ok'), maak, mis);
  };
  $('#a-in').onclick = e => {
    const login = async () => {
      await logIn();
      klaar();
    };
    doe(e.currentTarget, login, mis);
  };
}

let zonder = false; // alleen voor nu, als een account maken even niet kan
let naWelkom = null; // wat er nog moet gebeuren zodra er een account is
/** Is er een account, of mag het deze keer zonder? */
export const magDoor = () => !!db.account || zonder;
/** Eerste scherm zolang er geen account is. Titel en uitleg zijn HTML. */
export function toonWelkom(
  titel = t`Welkom bij Tops`,
  uitleg = t`Maak eerst een account. Daar worden je potjes bewaard, en wie meespeelt krijgt de uitslag ook.`,
) {
  verlaatPotje();
  bar('start');
  bijFormaat(null);
  const spelers = db.players.filter(p => p.bot == null && !p.acc);
  const kan = kanPasskey();
  app.innerHTML = `<main class="view welkom">
    <section class="field vilt"><div class="stralen"></div><h1 class="logo">${logo()}</h1></section>
    <div class="scroll"><form class="pad" id="a-form">
      <h2>${titel}</h2>
      <p id="w-uitleg">${uitleg}</p>
      ${kan ? naamVelden(spelers) : ''}
    </form></div>
    <footer class="go">
      ${kan ? `<button class="btn quiet" id="a-in">${t`Ik heb al een account`}</button><button class="btn" id="a-ok" form="a-form">${t`Maak account`}</button>` : ''}
      <button class="btn quiet" id="w-zonder" hidden>${t`Speel nu zonder account`}</button>
    </footer>
  </main>`;
  kort($('.welkom'), 'in');
  const zonderKnop = $('#w-zonder');
  zonderKnop.onclick = () => {
    zonder = true;
    naWelkom = null;
    toonStart();
  };
  if (!kan) {
    fout(t`Deze browser kan geen account maken. Werk hem bij, of open Tops in Chrome of Safari.`);
    zonderKnop.hidden = false;
    return;
  }
  const klaar = () => {
    const daarna = naWelkom;
    naWelkom = null;
    toonStart();
    daarna?.();
  };
  const mis = e => {
    const nuNiet = e.status === 0 || e.status === 429 || e.status >= 500 || e.kanNiet;
    if (nuNiet) zonderKnop.hidden = false;
  };
  bindFormulier(spelers, klaar, mis);
  if (!navigator.onLine) {
    fout(t`Je hebt nu geen internet. Een account maken kan later.`);
    zonderKnop.hidden = false;
  }
}
/** Opnieuw inloggen, of alsnog een account maken. */
function vraagAccount(klaar) {
  if (!db.account) return toonWelkom();
  vraag({
    titel: t`Opnieuw inloggen`,
    uitleg: t`Log in als ${esc(db.account.naam)} om uitslagen te delen.`,
    nee: t`Later`,
    ja: t`Log in`,
    doen: logIn,
    klaar,
  });
}
/** Een venster met een vraag en twee knoppen. Lukt `doen`, dan sluit het en volgt `klaar`. */
export function vraag({ titel, uitleg, nee, ja, rood = false, doen, klaar }) {
  const html = `<h2 id="sheet-title">${titel}</h2>
    <p>${uitleg}</p>
    <div class="stack">
      <button class="btn quiet" data-close>${nee}</button>
      <button class="btn${rood ? ' rood' : ''}" id="v-ja">${ja}</button>
    </div>`;
  dialog(html, d => {
    $('#v-ja', d).onclick = e =>
      doe(e.currentTarget, async () => {
        await doen();
        d.close();
        klaar?.();
      });
  });
}

/** De regel onder Account in Instellingen. */
export function accountRegel() {
  if (!db.account) return t`Deel uitslagen met wie meespeelde`;
  return db.account.uit ? t`Log opnieuw in` : t`Ingelogd als ${esc(db.account.naam)}`;
}

export function toonAccount(klaar) {
  if (!db.account || db.account.uit) return vraagAccount(klaar);
  const vrienden = db.players.filter(isVriend).map(p => esc(toonNaam(p)));
  const uitleg = vrienden.length
    ? t`Gekoppeld met ${vrienden.join(', ')}. Wie meespeelt, krijgt de uitslag vanzelf.`
    : t`Kies op Start voor Nieuw om een vriend uit te nodigen. Daarna komt elke uitslag vanzelf op de telefoon van die speler.`;
  const html = `<h2 id="sheet-title">${esc(db.account.naam)}</h2>
    <p>${uitleg}</p>
    <div class="lijst">
      <button class="btn quiet" id="a-uit">${t`Log uit`}</button>
      <button class="btn rood" id="a-weg">${t`Verwijder account`}</button>
      <button class="btn" data-close>${t`Klaar`}</button>
    </div>`;
  dialog(html, d => {
    $('#a-uit', d).onclick = e =>
      doe(e.currentTarget, async () => {
        await logUit();
        d.close();
        toonWelkom();
        toast(t`Je bent uitgelogd`);
      });
    $('#a-weg', d).onclick = vraagVerwijderen;
  });
}
function vraagVerwijderen() {
  vraag({
    titel: t`Account verwijderen?`,
    uitleg:
      t`Je account, je koppelingen en alles wat daar is bewaard verdwijnen van de server. Potjes op dit toestel en bij anderen blijven staan. Dit kun je niet terugdraaien.`,
    nee: t`Behoud`,
    ja: t`Verwijder`,
    rood: true,
    doen: verwijderAccount,
    klaar: () => {
      toonWelkom();
      toast(t`Je account is verwijderd`);
    },
  });
}

/** QR-code en link om iemand uit te nodigen. Het venster sluit vanzelf als diegene meedoet. */
export function toonNodigUit(speler, klaar) {
  if (!db.account || db.account.uit) return vraagAccount(() => toonNodigUit(speler, klaar));
  const titel = `<h2 id="sheet-title">${speler ? t`${esc(toonNaam(speler))} uitnodigen` : t`Nodig iemand uit`}</h2>`;
  dialog(`${titel}<p role="status">${t`Even wachten…`}</p>`, async d => {
    let link;
    try {
      link = await nodigUit(speler);
    } catch (e) {
      d.close();
      if (e.status !== 401 || db.account.uit) return toast(e.message);
      db.account.uit = true;
      return toonNodigUit(speler, klaar);
    }
    if (!d.open) return;
    dialog(`${titel}${qrSvg(link)}
      <p>${t`Laat deze code scannen of stuur de link. Hij werkt één keer, zeven dagen lang.`}</p>
      <div class="stack">
        <button class="btn quiet" data-close>${t`Klaar`}</button>
        <button class="btn" id="u-deel">${t`Deel link`}</button>
      </div>`);
    $('#u-deel', d).onclick = e => deelLink(link, e.currentTarget);
    await wachtOpVriend(d);
    klaar?.();
  });
}
async function deelLink(url, knop) {
  if (navigator.share) {
    const text = t`Doe mee in Tops, dan krijg je onze uitslagen op je telefoon.`;
    return navigator.share({ title: 'Tops', text, url }).catch(() => {}); // geannuleerd
  }
  try {
    await navigator.clipboard.writeText(url);
    knop.textContent = t`Link gekopieerd`;
  } catch {
    fout(t`Kopiëren lukt niet. Laat de code scannen.`);
  }
}
/** Kijkt elke drie seconden of de ander al meedoet, zolang de code in beeld is. */
async function wachtOpVriend(d) {
  const code = $('.qr', d);
  const inBeeld = () => d.open && $('.qr', d) === code;
  const aantal = () => db.players.filter(isVriend).length;
  const eerst = aantal();
  for (let i = 0; i < 100 && inBeeld(); i++) {
    await new Promise(r => setTimeout(r, 3000));
    if (!inBeeld()) return;
    if (!document.hidden) await sync();
    if (inBeeld() && aantal() > eerst) d.close();
  }
}

/** Vraagt of een gast en een net gekoppelde speler met dezelfde naam één persoon zijn. */
export function vraagDezelfde(klaar) {
  const paar = misschienDezelfde();
  if (!paar || $('#sheet').open) return;
  const naam = esc(paar.vriend.name);
  const html = `<h2 id="sheet-title">${t`Is dit dezelfde ${naam}?`}</h2>
    <p>${t`Je had al een speler ${naam}, zonder account. Is dat dezelfde persoon, dan komen de potjes bij elkaar.`}</p>
    <div class="stack">
      <button class="btn quiet" id="z-nee">${t`Iemand anders`}</button>
      <button class="btn" id="z-ja">${t`Dezelfde`}</button>
    </div>`;
  dialog(html, d => {
    const kies = ja => () => {
      antwoordDezelfde(paar, ja);
      d.close();
      klaar();
    };
    $('#z-nee', d).onclick = kies(false);
    $('#z-ja', d).onclick = kies(true);
  });
}

export function vraagOntkoppel(p, klaar) {
  vraag({
    titel: t`Niet meer delen met ${esc(toonNaam(p))}?`,
    uitleg: t`Nieuwe uitslagen gaan dan niet meer over en weer. Wat er al staat, blijft staan.`,
    nee: t`Blijf delen`,
    ja: t`Stop met delen`,
    doen: () => ontkoppel(p),
    klaar,
  });
}

/** Iemand opent een uitnodiging. */
export async function toonUitnodiging(code, klaar) {
  let naam;
  try {
    naam = (await wieNodigtUit(code)).naam;
  } catch (e) {
    return toast(e.message);
  }
  const titel = t`${esc(naam)} nodigt je uit`;
  const doeMee = async () => {
    await neemAan(code);
    toast(t`Je bent gekoppeld. Uitslagen met ${naam} komen vanaf nu hier.`);
    klaar();
  };
  const straks = () => doeMee().catch(e => toast(e.message));
  if (!db.account) {
    naWelkom = straks;
    const uitleg = t`Maak een account. Dan staan de uitslagen van jullie potjes voortaan ook op jouw telefoon.`;
    return toonWelkom(titel, uitleg);
  }
  if (db.account.uit) return vraagAccount(straks);
  vraag({
    titel,
    uitleg: t`Dan staan de uitslagen van jullie potjes voortaan op allebei jullie telefoons.`,
    nee: t`Nee`,
    ja: t`Doe mee`,
    doen: doeMee,
  });
}
