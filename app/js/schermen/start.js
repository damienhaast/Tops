// Startscherm: spel kiezen, zien wie er meedoet en beginnen.
import { db, save } from '../opslag.js';
import { MODES, botGemiddelde } from '../spel/regels.js';
import { $, $$, app, bar, bijFormaat, dialog, esc } from '../onderdelen/scherm.js';
import { VEER, kort, plek, schuif, vanaf, rustig } from '../onderdelen/beweging.js';
import { carrousel } from '../onderdelen/carrousel.js';
import { icon, logo } from '../onderdelen/logo-iconen.js';
import { t } from '../onderdelen/taal.js';
import { isEigen, isIk, isVriend, toonNaam } from '../account/account.js';
import { meldNu, toestand } from '../account/online.js';
import { toonNodigUit, vraagDezelfde } from './account.js';
import { beginPotje, naarPotje, verlaatPotje } from './potje.js';
import { toonInstellingen } from './instellingen.js';
import { MAX_SPELERS, bewerkSpeler, isVol, kiesNiveau, pasSpelerAan } from './spelers.js';
import { ringKnop, volgRing } from './ring.js';
import { toonSpelregels, samenvatting } from './spelregels.js';
import { toonStatistieken } from './statistieken.js';
import { vraagPotje } from './uitdagen.js';

const SPELLEN = Object.keys(MODES);
const spelNaam = m => (m === 'x01' ? String(db.setup.opts.x01.start) : t(MODES[m].name));
let pasTitels = () => {}; // past de titels opnieuw in het vlak

export function toonStart() {
  verlaatPotje();
  const s = db.setup;
  s.ids = s.ids.filter(id => db.players.some(p => p.id === id));
  if (!s.ids.length && db.players[0]) s.ids = [(db.players.find(isEigen) || db.players[0]).id];

  app.innerHTML = `<main class="view home">
    <section class="field vilt" aria-label="${t`Spel kiezen`}">
      <div class="stralen"></div>
      <header class="top">
        <h1 class="logo">${logo()}</h1>
        ${ringKnop()}
        <button class="icon" id="to-stats" aria-label="${t`Statistieken`}">${icon('stats')}</button>
        <button class="icon" id="to-set" aria-label="${t`Instellingen`}">${icon('gear')}</button>
      </header>
      <div class="modes" id="modes" role="group" tabindex="0" aria-label="${t`Veeg om een spel te kiezen`}">
        ${SPELLEN.map(m => `<b class="num">${spelNaam(m)}</b>`).join('')}
      </div>
      <p class="about" id="about"></p>
      <div class="stippen" id="stippen" aria-hidden="true">${'<span></span>'.repeat(SPELLEN.length)}</div>
    </section>
    <div class="spellen" id="tabs" role="group" aria-label="${t`Spel`}">
      ${SPELLEN.map(m => `<button data-m="${m}">${t(MODES[m].title)}</button>`).join('')}
    </div>
    <div class="scroll"><section class="pad" id="setup" aria-labelledby="meedoen"></section></div>
    <footer class="go">
      ${db.live ? `<button class="btn quiet" id="resume">${t`Hervat potje`}</button>` : ''}
      <button class="btn" id="start">Start</button>
    </footer>
  </main>`;
  kort($('.home'), 'in', 1100);
  $('#to-stats').onclick = () => toonStatistieken();
  $('#to-set').onclick = toonInstellingen;
  if (db.live) $('#resume').onclick = () => naarPotje(db.live.cfg, db.live.events);

  const namen = $('#tabs');
  const titels = carrousel($('#modes'), SPELLEN.indexOf(s.mode), i => {
    s.mode = SPELLEN[i];
    save();
    toonSpel();
    vanaf($('#about'), { opacity: 0, translate: '0 8px' }, 350);
    vanaf($('#regels-uit'), { opacity: 0, translate: '0 6px' }, 300);
  });
  namen.onclick = e => {
    const m = e.target.closest('button')?.dataset.m;
    if (m) titels.kies(SPELLEN.indexOf(m));
  };
  sleepbaar(namen);
  toonSpel();
  pasTitels = titels.pas;
  bijFormaat(pasTitels);
  pasTitels();
  meldNu();
  volgRing(toonStart);
  vraagDezelfde(ververStart);
}

/** Zet de uitleg, de stip, de naam in de rij en de spelregels van het gekozen spel klaar. */
function toonSpel() {
  const { mode } = db.setup;
  const namen = $('#tabs');
  const van = plek($('[aria-pressed=true]', namen));
  bar('start');
  $('#about').textContent = t(MODES[mode].text);
  $$('#stippen span').forEach((stip, i) => stip.classList.toggle('aan', SPELLEN[i] === mode));
  for (const knop of $$('button', namen)) knop.setAttribute('aria-pressed', knop.dataset.m === mode);
  const gekozen = $('[aria-pressed=true]', namen);
  const midden = gekozen.offsetLeft - namen.clientWidth / 2 + gekozen.offsetWidth / 2;
  namen.scrollTo({ left: midden, behavior: rustig.matches ? 'auto' : 'smooth' });
  schuif(van, gekozen);
  toonMeedoen();
}

/** Onderkant van Start: wie speelt er mee en met welke regels. */
function toonMeedoen() {
  const s = db.setup;
  const online = onlineVriend();
  const cirkel = p => {
    const naam = esc(toonNaam(p));
    const aan = s.ids.includes(p.id);
    const er = toestand(p);
    const status = er === 'bezet' ? `, ${t`speelt nu een potje`}` : er ? ', online' : '';
    return `<li><button class="cirkel c${p.color}" data-id="${p.id}" aria-pressed="${aan}" aria-label="${naam}${status}">
      <span class="rond">${p.bot != null ? icon('robot') : esc([...toonNaam(p)][0].toUpperCase())}</span>
      <b${er ? ` class="${er}"` : ''}>${p.bot != null ? `Bot ${botGemiddelde(p)}` : naam}</b>${online === p ? '<small>online</small>' : ''}
    </button></li>`;
  };
  const bot = `<li><button class="cirkel" id="bot" aria-label="${t`Dartbot erbij`}"><span class="rond">${icon('robot')}</span><b>Dartbot</b></button></li>`;
  const gescrold = $('.cirkels')?.scrollLeft || 0;
  $('#setup').innerHTML = `<div class="kop"><h2 id="meedoen">${t`Wie speelt mee?`}</h2><button id="nieuw">${icon('plus')}${t`Nieuw`}</button></div>
    <ul class="cirkels">${opVolgorde().map(cirkel).join('')}${bot}</ul>
    <button class="regelknop" id="regels">
      <span>${t`Spelregels`}<small id="regels-uit">${samenvatting()}</small></span>${icon('chev')}
    </button>`;
  $('.cirkels').scrollLeft = gescrold;
  for (const knop of $$('[data-id]')) bindCirkel(knop);
  $('#bot').onclick = () => !isVol() && kiesNiveau(null, ververStart);
  $('#nieuw').onclick = vraagNieuw;
  $('#regels').onclick = toonSpelregels;
  toonKnop(online);
}
/** Jij, dan wie online is, de andere vrienden, gasten, en de computers die meedoen. */
function opVolgorde() {
  const plaats = p => {
    if (p.bot != null) return 4;
    if (isEigen(p)) return 0;
    if (toestand(p)) return 1;
    return p.acc ? 2 : 3;
  };
  const inBeeld = db.players.filter(p => p.bot == null || db.setup.ids.includes(p.id));
  return inBeeld.sort((a, b) => plaats(a) - plaats(b));
}
/** De vriend tegen wie je online speelt. Dat is altijd met z’n tweeën. */
function onlineVriend() {
  const s = db.setup;
  const ik = db.players.find(isIk);
  const vriend = db.players.find(p => p.id === s.online && isVriend(p));
  if (ik && vriend && s.ids.length === 2 && [ik, vriend].every(p => s.ids.includes(p.id))) return vriend;
  s.online = null;
  return null;
}
function toonKnop(online) {
  const knop = $('#start');
  const { ids, mode, opts } = db.setup;
  if (!online) {
    knop.textContent = 'Start';
    knop.disabled = !ids.length;
    knop.onclick = beginPotje;
    return;
  }
  const er = toestand(online);
  const naam = toonNaam(online);
  knop.textContent = er === 'online' ? t`Daag ${naam} uit` : er ? t`${naam} speelt nu` : t`${naam} is offline`;
  knop.disabled = er !== 'online';
  knop.onclick = () => vraagPotje(online, { mode, opts: opts[mode] });
}
/** Tekent de onderkant opnieuw, als Start in beeld is. */
export function ververStart() {
  if (!$('.home #setup')) return;
  db.setup.ids = db.setup.ids.filter(id => db.players.some(p => p.id === id));
  save();
  toonMeedoen();
  pasTitels();
}

/** Een tik doet mee of niet; ingedrukt houden is aanpassen. */
function bindCirkel(knop) {
  const p = db.players.find(q => q.id === knop.dataset.id);
  let klok;
  let lang = false;
  const los = () => clearTimeout(klok);
  knop.onpointerdown = () => {
    lang = false;
    klok = setTimeout(() => {
      lang = true;
      pasSpelerAan(p.id, ververStart);
    }, 500);
  };
  knop.onpointerup = knop.onpointercancel = knop.onpointerleave = los;
  knop.oncontextmenu = e => e.preventDefault();
  knop.onclick = () => {
    los();
    if (lang) lang = false;
    else kies(p);
  };
}
function kies(p) {
  const s = db.setup;
  if (s.ids.includes(p.id)) {
    s.ids = s.ids.filter(id => id !== p.id);
    if (p.bot != null) return ververStart();
  } else if (isVriend(p) && toestand(p) && db.players.some(isIk)) return vraagWaar(p);
  else if (isVol()) return;
  else s.ids.push(p.id);
  kiesHier(p);
}
function kiesHier(p) {
  db.setup.online = null;
  ververStart();
  const rond = $(`[data-id="${p.id}"] .rond`);
  vanaf(rond, { scale: 0.8 }, 320, { easing: VEER });
}
/** Een vriend die online is kan hier meedoen, of op zijn eigen bord. */
function vraagWaar(p) {
  const s = db.setup;
  const bezet = toestand(p) === 'bezet';
  const html = `<h2 id="sheet-title">${t`Waar speelt ${esc(toonNaam(p))}?`}</h2>
    <div class="keuzes">
      <button id="k-hier">${t`Hier`}<small>${t`Op hetzelfde bord`}</small></button>
      <button id="k-online" ${bezet ? 'disabled' : ''}>Online<small>${bezet ? t`Speelt nu een potje` : t`Ieder op zijn eigen bord, met z’n tweeën`}</small></button>
    </div>`;
  dialog(html, d => {
    $('#k-hier', d).onclick = () => {
      d.close();
      if (isVol()) return;
      s.ids.push(p.id);
      kiesHier(p);
    };
    $('#k-online', d).onclick = () => {
      d.close();
      s.ids = [db.players.find(isIk).id, p.id];
      s.online = p.id;
      ververStart();
    };
  });
}
function vraagNieuw() {
  const html = `<h2 id="sheet-title">${t`Wie wil je toevoegen?`}</h2>
    <div class="keuzes">
      <button id="k-vriend">${t`Vriend met account`}<small>${t`Laat een code scannen of stuur een link`}</small></button>
      <button id="k-gast">${t`Gast`}<small>${t`Zonder account, alleen op deze telefoon`}</small></button>
    </div>`;
  dialog(html, d => {
    $('#k-vriend', d).onclick = () => toonNodigUit(null, ververStart);
    $('#k-gast', d).onclick = () =>
      bewerkSpeler(null, p => {
        if (db.setup.ids.length < MAX_SPELERS) db.setup.ids.push(p.id);
        kiesHier(p);
      });
  });
}

/** Slepen met de muis in een strook die op een telefoon vanzelf veegt. */
function sleepbaar(strook) {
  let greep = null;
  let gesleept = false;
  strook.addEventListener('pointerdown', e => {
    gesleept = false;
    if (e.pointerType === 'mouse' && e.button === 0) greep = { x: e.clientX, links: strook.scrollLeft };
  });
  strook.addEventListener('pointermove', e => {
    if (!greep) return;
    const d = e.clientX - greep.x;
    if (!gesleept && Math.abs(d) > 5) {
      gesleept = true;
      strook.setPointerCapture(e.pointerId);
      strook.classList.add('sleept');
    }
    if (gesleept) strook.scrollLeft = greep.links - d;
  });
  for (const soort of ['pointerup', 'pointercancel']) {
    strook.addEventListener(soort, () => {
      greep = null;
      strook.classList.remove('sleept');
    });
  }
  const houTikTegen = e => {
    if (!gesleept) return;
    e.stopPropagation();
    e.preventDefault();
    gesleept = false;
  };
  strook.addEventListener('click', houTikTegen, true);
}
