// Wat je ziet tijdens een potje: score, pijlen, stand en toetsen als HTML, en de beweging na een worp.
import { set } from '../opslag.js';
import { label } from '../spel/bord.js';
import { CRICKET, avg3 } from '../spel/regels.js';
import { $, esc, komma, seg } from '../onderdelen/scherm.js';
import { VEER, beweeg, tel, vanaf } from '../onderdelen/beweging.js';
import { GELUID } from '../onderdelen/geluid.js';
import { icon } from '../onderdelen/logo-iconen.js';

const DOELSPELLEN = ['clock', 'shanghai', 'bobs']; // spellen met een doel per beurt of pijl
const GELUID_ICOON = { alles: 'microfoon', bel: 'sound', uit: 'mute' };

/** Het vak waar je nu op moet gooien, of null als het spel dat niet voorschrijft. */
export const doelVak = S => (S.turn.done || !DOELSPELLEN.includes(S.mode) ? null : S.aim.seg);

function grootCijfer(S, p) {
  if (S.mode !== 'clock') return p.score;
  return p.t > 20 ? 'Bull' : p.t;
}

/** De regel onder de score. `kiest`: er wordt een pijl aangepast. `pakPijlen`: de camera ziet ze nog zitten. */
function hint(S, { kiest, pakPijlen }) {
  const p = S.players[S.cur];
  const T = S.turn;
  const winnaar = S.legWon != null ? S.players[S.legWon] : null;
  if (kiest) return '<b>Kies de score</b>';
  if (S.winner != null) {
    if (S.tie) return '<b>Gelijkspel</b>';
    if (T.shanghai) return '<b>Shanghai!</b>';
    return `<b>${winnaar === p ? 'Wint!' : `${esc(winnaar.name)} wint`}</b>`;
  }
  if (winnaar) return `<b>${winnaar === p ? 'Wint de leg!' : `Leg voor ${esc(winnaar.name)}`}</b>`;
  if (T.bust) return '<b>Kapot</b>';
  if (T.done) {
    if (pakPijlen) return 'Pak je pijlen';
    return S.mode === 'bobs' && !T.points ? `Min ${S.target * 2}` : 'Beurt klaar';
  }
  switch (S.mode) {
    case 'x01':
      if (!p.isIn) return 'Begin met een dubbel';
      return S.path ? `<span class="route">${S.path.map(label).join('&ensp;')}</span>` : '';
    case 'clock':
      return p.t > 20 ? 'Gooi de bull' : `Gooi ${p.t}`;
    case 'shanghai':
      return S.target === 25 ? 'Gooi de bull' : `Gooi ${S.target}`;
    case 'bobs':
      return S.target === 25 ? 'Gooi de bull' : `Gooi dubbel ${S.target}`;
    case 'high':
      return `Beurt ${S.round} van ${S.cfg.opts.rounds}`;
    default:
      return '';
  }
}

/** Gemiddelde van een speler. Een beurt telt pas mee als hij klaar is, anders springt het bij elke pijl. */
function gemiddelde(S, p) {
  const { mode, turn: T } = S;
  const { darts, points, marks, turns, hits } = p.stats;
  const aanDeBeurt = p === S.players[S.cur] && S.legWon == null;
  const klaar = aanDeBeurt && T.done;
  const bezig = aanDeBeurt && !T.done;
  if (mode === 'x01' || mode === 'high') {
    const geteld = darts - (bezig ? T.darts.length : 0);
    return ['Gem.', geteld ? komma(avg3({ darts: geteld, points: points + (klaar ? T.points : 0) })) : '–'];
  }
  if (mode === 'cricket') {
    const beurten = turns + (klaar ? 1 : 0);
    return ['Gem.', beurten ? `${komma((marks - (bezig ? T.marks || 0 : 0)) / beurten)}×` : '–'];
  }
  return ['Raak', darts ? `${Math.round((hits / darts) * 100)}%` : '–'];
}

function vorigeBeurt(S, p) {
  const vorige = p.last;
  if (!vorige) return '–';
  if (vorige.bust) return 'Kapot';
  if (S.mode === 'cricket') return `${vorige.marks}×`;
  if (S.mode === 'clock') return `+${vorige.points}`;
  return String(vorige.points).replace('-', '−');
}

function dezeBeurt({ mode, turn: T }) {
  if (mode === 'cricket') return `${T.marks || 0}×`;
  return mode === 'clock' ? `+${T.points}` : T.points;
}

/** Gewonnen sets en legs van een speler. Leeg als het potje maar één leg heeft. */
function gewonnen(S, p) {
  const { legs = 1, sets = 1 } = S.cfg.opts;
  const stand = [];
  if (sets > 1) stand.push(['Sets', p.sets]);
  if (legs > 1) stand.push(['Legs', p.legs]);
  return stand;
}

const klas = naam => (naam ? ` class="${naam}"` : '');
const cijferRij = ([naam, waarde], soort = '') => `<div${klas(soort)}><dt>${naam}</dt> <dd>${waarde}</dd></div>`;
const cijfer = ([naam, waarde], soort = '') => `<span${klas(soort)}>${naam} <b>${waarde}</b></span>`;

/** Links en rechts van het beurttotaal: sets en legs, en daarnaast gemiddelde en vorige beurt. */
function cijfersHtml(S, p) {
  const stand = gewonnen(S, p);
  const gem = gemiddelde(S, p);
  const vorige = ['Vorige', vorigeBeurt(S, p)];
  const links = stand.length ? stand : [gem];
  const rechts = stand.length ? [gem, vorige] : [vorige];
  const kant = cijfers => cijfers.map(c => cijferRij(c, cijfers.length > 1 ? 'half' : '')).join('');
  return `<dl class="cijfer">
      ${kant(links)}
      <div class="beurt"><dt class="sr">Deze beurt</dt><dd class="num sum">${dezeBeurt(S)}</dd></div>
      ${kant(rechts)}
    </dl>`;
}

function pijlvak(S, i, kies, nieuw) {
  const T = S.turn;
  const d = T.darts[i];
  if (!d) return `<div class="slot${i === T.darts.length && !T.done && !kies ? ' straks' : ''}"></div>`;
  return `<button class="slot${d.doubt ? ' doubt' : ''}${nieuw === d ? ' on' : ''}" data-i="${i}" aria-pressed="${d === kies}"
    aria-label="Pijl ${i + 1}: ${label(d)}${d.doubt ? ', twijfelgeval' : ''}. Aanpassen">${label(d)}</button>`;
}

/** Het gekleurde vlak bovenaan: wie er gooit, zijn score en zijn drie pijlen. */
export function beurtHtml(S, { kies, nieuw, pakPijlen }) {
  const p = S.players[S.cur];
  const naam = esc(p.name);
  const score = grootCijfer(S, p);
  return `<div class="stralen"></div>
    <header class="top">
      <button class="icon" id="quit" aria-label="Stoppen">${icon('close')}</button>
      <h1 class="who">${naam}</h1>
      <button class="icon" id="mute" aria-label="Geluid: ${GELUID.find(([stand]) => stand === set.geluid)[1]}">${icon(GELUID_ICOON[set.geluid])}</button>
    </header>
    <div class="mid" aria-live="polite"><div class="kern">
      <div class="big num"><span id="stand" aria-hidden="true">${score}</span><span class="sr">${naam}: ${score}</span></div>
      <div class="hint${DOELSPELLEN.includes(S.mode) ? ' groot' : ''}">${hint(S, { kiest: !!kies, pakPijlen })}</div>
    </div></div>
    ${cijfersHtml(S, p)}
    <ol class="slots" aria-label="Pijlen van deze beurt">${[0, 1, 2].map(i => `<li>${pijlvak(S, i, kies, nieuw)}</li>`).join('')}</ol>`;
}

/* Merken bij cricket: niets, een streep, een kruis en een kruis met een cirkel. */
const MERKEN = [
  '<span class="niets"></span>',
  '<svg viewBox="0 0 24 24"><path d="M7 17L17 7"/></svg>',
  '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M7 7l10 10"/></svg>',
  '<svg viewBox="0 0 24 24"><path d="M8.2 15.8l7.6-7.6M8.2 8.2l7.6 7.6"/><circle cx="12" cy="12" r="9.5"/></svg>',
];

function cricketStand(S) {
  const metLegs = S.cfg.opts.legs > 1;
  const dicht = k => S.players.every(p => p.marks[k] > 2);
  const rij = (p, i) => {
    const nu = i === S.cur ? ' nu' : '';
    return `<tr>
      <th scope="row" class="n${nu} c${p.color}"><span>${esc(p.name)}</span>${metLegs ? `<b class="legs">${p.legs}<span class="sr"> legs</span></b>` : ''}</th>
      ${CRICKET.map(k => `<td class="${dicht(k) ? 'shut' : ''}${nu}" aria-label="${k}: ${p.marks[k]}">${MERKEN[p.marks[k]]}</td>`).join('')}
      <td class="sc num${nu}">${p.score}</td>
    </tr>`;
  };
  return `<table class="crick${S.players.length > 3 ? ' vol' : ''}">
    <thead><tr><td class="kop" aria-hidden="true">${metLegs ? 'Legs' : ''}</td>${CRICKET.map(k => `<th scope="col">${k === 25 ? 'B' : k}</th>`).join('')}<th scope="col"><span class="sr">Punten</span></th></tr></thead>
    <tbody>${S.players.map(rij).join('')}</tbody>
  </table>`;
}

/** De stand: bij cricket een tabel met iedereen, anders een lijst met wie er wacht. */
export function standHtml(S) {
  if (S.mode === 'cricket') return cricketStand(S);
  if (S.players.length < 2) return '';
  const wachten = [...S.players.slice(S.cur + 1), ...S.players.slice(0, S.cur)];
  const speler = p => `<li class="other c${p.color}">
    <span>${esc(p.name)}</span>
    <small class="cijfer">${gewonnen(S, p).map(c => cijfer(c)).join('')}${cijfer(gemiddelde(S, p), 'gem')}</small><b class="num">${grootCijfer(S, p)}</b>
  </li>`;
  return `<ul class="rest${S.players.length > 3 ? ' many' : ''}">${wachten.map(speler).join('')}</ul>`;
}

const SOORTEN = [
  [1, 'Enkel'],
  [2, 'Dubbel'],
  [3, 'Tripel'],
];
/** De cijfers om zelf in te voeren. Bij cricket alleen wat meetelt. */
export function toetsenHtml(mode, soort) {
  const cricket = mode === 'cricket';
  const nummers = cricket ? [20, 19, 18, 17, 16, 15] : Array.from({ length: 20 }, (_, i) => i + 1);
  return `<div class="keys${cricket ? ' acht' : ''}">
    ${seg('mul', SOORTEN, soort, 'Soort')}
    ${nummers.map(n => `<button class="key" data-n="${n}">${n}</button>`).join('')}
    <button class="key" data-n="25">25</button>
    <button class="key" data-n="50">Bull</button>
    <button class="key mis" id="miss">Mis</button>
  </div>`;
}

/** Wat er van de stand nodig is om de volgende keer te zien wat er veranderde. */
export const momentopname = S => ({
  cur: S.cur,
  color: S.players[S.cur].color,
  score: grootCijfer(S, S.players[S.cur]),
  punten: S.turn.points,
  bust: S.turn.bust,
  win: S.legWon != null,
});

/** Een nieuwe speler schuift in beeld; de kleur van de vorige schuift weg. */
export function beweegWissel(vlak, oud) {
  const kleur = document.createElement('div');
  kleur.className = `wissel c${oud.color}`;
  vlak.prepend(kleur);
  const weg = beweeg(kleur, [{ translate: '0 0' }, { translate: '-100% 0' }], 420, { fill: 'forwards' });
  if (weg) weg.onfinish = () => kleur.remove();
  else kleur.remove();
  vanaf($('.mid', vlak), { opacity: 0, translate: '60px 0' }, 460);
}

/** Na een worp: de score loopt mee, kapot schudt, winst en 180 lichten op. */
export function beweegWorp(vlak, oud, nu) {
  const score = $('.big', vlak);
  if (Number.isFinite(oud.score) && Number.isFinite(nu.score) && oud.score !== nu.score) {
    tel($('#stand'), oud.score, nu.score);
  }
  if (oud.punten !== nu.punten) vanaf($('.sum', vlak), { scale: 1.3 }, 350, { easing: VEER });
  if (nu.bust && !oud.bust) {
    const schud = [0, -14, 12, -9, 6, 0].map(x => ({ translate: `${x}px 0` }));
    beweeg(score, schud, 450, { easing: 'ease-out' });
  } else if ((nu.win && !oud.win) || (nu.punten === 180 && oud.punten !== 180)) {
    const licht = [1, 1.14, 1, 1.08, 1].map((scale, i) => ({ scale, color: i % 4 ? 'var(--gloed)' : 'inherit' }));
    beweeg(score, licht, 1300, { easing: 'ease-in-out' });
  }
}
