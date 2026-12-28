// Spelers toevoegen, aanpassen en verwijderen. Wie er meedoet, kies je op Start.
import { db, save, uid } from '../opslag.js';
import { BOT, botGemiddelde } from '../spel/regels.js';
import { $, $$, app, bar, bijFormaat, dialog, esc, header, toast } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { hernoem, isEigen, isIk, isVriend, naamBezet, ontkoppel, toonNaam } from '../account/account.js';
import { toestand } from '../account/online.js';
import { doe, fout, toonNodigUit, vraag, vraagDezelfde, vraagOntkoppel } from './account.js';
import { gemiddelde } from './statistieken.js';

export const MAX_SPELERS = 6;
const KLEUREN = ['Rood', 'Groen', 'Bruin', 'Goud', 'Blauw', 'Oranje'];
export const KLEURVOLGORDE = [1, 3, 0, 4, 5, 2]; // eerste speler groen, tweede goud, derde rood

/** De eerste kleur die nog niemand in dit potje heeft. */
function vrijeKleur() {
  const bezet = db.setup.ids.map(id => db.players.find(p => p.id === id)?.color);
  return KLEURVOLGORDE.find(k => !bezet.includes(k)) ?? 0;
}
function uitleg(p) {
  const g = gemiddelde(p);
  const er = { online: ' · online', bezet: ' · speelt nu' }[toestand(p)] || '';
  return (g ? `Gemiddelde ${g}` : 'Nog geen gemiddelde') + er;
}
const groep = (kop, spelers) => {
  if (!spelers.length) return '';
  const rij = p => `<li class="wie c${p.color}">
    <button class="naam" data-edit="${p.id}"><span>${esc(toonNaam(p))}<small>${uitleg(p)}</small></span>${icon(p.bot != null ? 'trash' : 'chev')}</button>
  </li>`;
  return `<h2>${kop}</h2><ul>${spelers.map(rij).join('')}</ul>`;
};

let terug; // het scherm waar je vandaan kwam
/** Alle spelers op deze telefoon, om aan te passen. Meedoen kies je op Start. */
export function toonSpelers(naar = terug) {
  terug = naar;
  bar();
  bijFormaat(null);
  const mensen = db.players.filter(p => p.bot == null);
  const wasOpen = $('.spelers .scroll');
  const gescrold = wasOpen?.scrollTop || 0;
  app.innerHTML = `<main class="view spelers">${header('Spelers', terug)}
    <div class="scroll"><div class="pad">
      ${groep('Jij', mensen.filter(isEigen))}
      ${groep('Vrienden', mensen.filter(p => p.acc && !isEigen(p)))}
      ${groep('Gasten zonder account', mensen.filter(p => !p.acc))}
      ${groep('Computer', db.players.filter(p => p.bot != null))}
    </div></div>
    <footer class="go">
      <button class="btn quiet" id="new-p">Nieuwe gast</button>
      <button class="btn quiet" id="nodig">Nodig vriend uit</button>
    </footer>
  </main>`;
  $('.spelers .scroll').scrollTop = gescrold;
  if (!wasOpen) kort($('.spelers'), 'in');
  for (const naam of $$('[data-edit]')) {
    const p = db.players.find(q => q.id === naam.dataset.edit);
    // Hoe goed de computer is, kies je op Start. Hier kan hij alleen weg.
    naam.onclick = () => (p.bot != null ? vraagVerwijderen(p, ververs) : bewerkSpeler(p, ververs));
  }
  $('#new-p').onclick = () => bewerkSpeler(null, ververs);
  $('#nodig').onclick = () => toonNodigUit(null, ververs);
  vraagDezelfde(ververs);
}
const ververs = () => {
  if ($('.spelers')) toonSpelers();
};

/** Zijn er al zes spelers? Dan meldt hij dat. */
export function isVol() {
  const vol = db.setup.ids.length >= MAX_SPELERS;
  if (vol) toast('Er kunnen zes spelers meedoen');
  return vol;
}
/** Naam, kleur of niveau aanpassen. Daarna volgt `klaar`. */
export function pasSpelerAan(id, klaar) {
  const p = db.players.find(q => q.id === id);
  if (p.bot != null) kiesNiveau(p, klaar);
  else bewerkSpeler(p, klaar);
}

/** Gemiddelde kiezen: nieuwe dartbot erbij, of `oud` op dezelfde plek vervangen. */
export function kiesNiveau(oud, klaar) {
  const s = db.setup;
  const bewaar = gem => {
    if (oud && botGemiddelde(oud) === gem) return;
    let p = db.players.find(q => q.bot != null && botGemiddelde(q) === gem && !s.ids.includes(q.id));
    if (!p) {
      p = { id: uid(), name: `Dartbot ${gem}`, bot: 0, gem, color: oud ? oud.color : vrijeKleur() };
      db.players.push(p);
    }
    if (oud) s.ids[s.ids.indexOf(oud.id)] = p.id;
    else s.ids.push(p.id);
    db.setup.online = null;
    save();
    klaar();
  };
  const begin = oud ? botGemiddelde(oud) : BOT.begin;
  const html = `<form class="niveau">
    <h2 id="sheet-title">Hoe goed is de dartbot?</h2>
    <output class="num" for="b-gem"></output>
    <label for="b-gem">Gooit gemiddeld ongeveer dit per beurt</label>
    <input type="range" id="b-gem" min="${BOT.min}" max="${BOT.max}" step="${BOT.stap}" value="${begin}">
    <div class="stack"><button class="btn">${oud ? 'Bewaar' : 'Speel mee'}</button></div>
  </form>`;
  dialog(html, d => {
    const schuif = $('#b-gem', d);
    const toon = () => {
      $('output', d).textContent = schuif.value;
      schuif.style.setProperty('--p', (schuif.value - BOT.min) / (BOT.max - BOT.min));
    };
    toon();
    schuif.oninput = toon;
    $('form', d).onsubmit = e => {
      e.preventDefault();
      d.close();
      bewaar(+schuif.value);
    };
  });
}

/** Naam en kleur aanpassen, of een nieuwe speler maken als `p` leeg is. De naam van een account past alleen de eigenaar aan. */
export function bewerkSpeler(p, klaar) {
  let kleur = p?.color ?? vrijeKleur();
  const delen = `<button type="button" class="btn quiet" id="p-deel">${p && isVriend(p) ? 'Stop met delen' : 'Nodig uit'}</button>`;
  const weg = `<button type="button" class="btn quiet" id="p-del">${icon('trash')}Verwijder</button>`;
  const vast = !!p?.acc && !isIk(p);
  const naamVeld = `<label for="p-name">Naam</label>
    <input type="text" id="p-name" maxlength="18" autocomplete="off" value="${esc(p?.name || '')}">`;
  const html = `<form>
    <h2 id="sheet-title">${vast ? esc(toonNaam(p)) : p ? 'Speler aanpassen' : 'Nieuwe speler'}</h2>
    ${vast ? '<p>Deze naam hoort bij een account. Alleen de speler zelf kan hem aanpassen.</p>' : naamVeld}
    <div class="swatches" role="group" aria-label="Kleur">
      ${KLEUREN.map((naam, i) => `<button type="button" class="c${i}" data-c="${i}" aria-label="${naam}"></button>`).join('')}
    </div>
    ${p && !isIk(p) ? delen : ''}
    <div class="stack">${p && !isEigen(p) ? weg : ''}<button class="btn" id="p-ok">Bewaar speler</button></div>
  </form>`;
  dialog(html, d => {
    const naam = $('#p-name', d);
    const toonKleur = () => {
      for (const vak of $$('[data-c]', d)) {
        const aan = +vak.dataset.c === kleur;
        vak.innerHTML = aan ? icon('check') : '';
        vak.setAttribute('aria-pressed', aan);
      }
    };
    toonKleur();
    for (const vak of $$('[data-c]', d)) {
      vak.onclick = () => {
        kleur = +vak.dataset.c;
        toonKleur();
      };
    }
    $('form', d).onsubmit = e => {
      e.preventDefault();
      const name = vast ? p.name : naam.value.trim();
      if (!name) return naam.focus();
      const nieuweNaam = name !== p?.name;
      if (nieuweNaam && !p?.acc && naamBezet(name, p)) {
        fout('Er is al een speler met deze naam');
        return naam.focus();
      }
      doe($('#p-ok', d), async () => {
        if (nieuweNaam && p && isIk(p)) await hernoem(name);
        const speler = p || { id: uid() };
        Object.assign(speler, { name, color: kleur });
        if (!p) db.players.push(speler);
        save();
        d.close();
        klaar(speler);
      });
    };
    if (p) {
      if (!isEigen(p)) $('#p-del', d).onclick = () => vraagVerwijderen(p, klaar);
      if (!isIk(p)) {
        $('#p-deel', d).onclick = () => (isVriend(p) ? vraagOntkoppel(p, () => klaar(p)) : toonNodigUit(p, () => klaar(p)));
      }
    }
    if (matchMedia('(hover:hover)').matches) naam?.focus();
  });
}
function vraagVerwijderen(p, klaar) {
  const gekoppeld = isVriend(p);
  vraag({
    titel: `${esc(toonNaam(p))} verwijderen?`,
    uitleg: `Gespeelde potjes blijven in de geschiedenis staan.${gekoppeld ? ' Nieuwe uitslagen deel je dan niet meer met elkaar.' : ''}`,
    nee: 'Behoud speler',
    ja: 'Verwijder speler',
    doen: async () => {
      if (gekoppeld) await ontkoppel(p);
      db.players = db.players.filter(q => q !== p);
      save();
    },
    klaar: () => klaar(null),
  });
}
