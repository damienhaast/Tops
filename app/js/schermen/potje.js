// Het potje zelf: gooien, tellen, beurten en de stand. Wat je ervan ziet staat in potje-beeld.js.
import { db, save, set, uid, voegPotjeToe } from '../opslag.js';
import { posOf, scoreAt } from '../spel/bord.js';
import { botGemiddelde, botSpreiding, compute, gauss } from '../spel/regels.js';
import { Cam } from '../herkenning/camera.js';
import { $, $$, app, bar, bijFormaat, dialog, esc, onSeg, toast } from '../onderdelen/scherm.js';
import { VEER, kort, plek, schuif, vanaf } from '../onderdelen/beweging.js';
import { bindBoard } from '../onderdelen/bord-kiezen.js';
import { boardLaag, boardSVG } from '../onderdelen/dartbord.js';
import { naamStuk, scoreStuk } from '../onderdelen/caller.js';
import { GELUID, klank, stil, wekGeluid, wekStem, zeg } from '../onderdelen/geluid.js';
import { icon, mark } from '../onderdelen/logo-iconen.js';
import { t } from '../onderdelen/taal.js';
import { deelPotje, toonNaam } from '../account/account.js';
import { kaleWorpen } from '../account/gedeeld.js';
import { meldNu, stopDuel, volgDuel } from '../account/online.js';
import { toonCamera } from './camera-instellen.js';
import { GEEN_BEELD, bronVan } from './ring.js';
import { beurtHtml, beweegWissel, beweegWorp, doelVak, momentopname, standHtml, toetsenHtml } from './potje-beeld.js';
import { KLEURVOLGORDE } from './spelers.js';
import { toonStart } from './start.js';
import { toonUitslag } from './uitslag.js';

/* Het lopende potje, of null.
   cfg, events, S   instellingen, worpen en de stand die daaruit volgt
   tab              hoe je invoert: cam, board of keys
   cam, state       telt de camera mee, en wat ziet hij nu
   kies             de pijl die je aan het aanpassen bent
   hold             niet vanzelf doorgaan
   terug            na het aanpassen terug naar de camera
   flash            de flits wisselt zodra het bord leeg is
   ingooien         het potje staat klaar, maar pijlen tellen pas na Begin
   duel             de verbinding met de ander, bij een potje online
   lijn             hoe die verbinding is: goed, weg of los
   gezien           de vorige stand, om te weten wat er moet bewegen
   klok             wat er straks vanzelf gebeurt */
let G = null;

let lock;
/** Houdt het scherm aan tijdens een potje. */
async function schermAan(aan) {
  try {
    if (aan && set.awake) lock = await navigator.wakeLock?.request('screen');
    else {
      await lock?.release();
      lock = null;
    }
  } catch {
    /* niet ondersteund */
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && G) schermAan(true);
});

/* ---------- beginnen en stoppen ---------- */

/** Begint met de spelers en regels van Start. Twee spelers krijgen nooit dezelfde kleur. */
export function beginPotje() {
  if (db.live?.cfg.duel) stopDuel(db.live.cfg.duel.id).catch(() => {});
  const { mode, opts, ids } = db.setup;
  const bezet = [];
  const players = ids.map(id => {
    const speler = db.players.find(p => p.id === id);
    const { color, bot, gem } = speler;
    const kleur = bezet.includes(color) ? KLEURVOLGORDE.find(k => !bezet.includes(k)) : color;
    bezet.push(kleur);
    return { id, name: toonNaam(speler), color: kleur, bot, gem };
  });
  naarPotje({ mode, opts: { ...opts[mode] }, players }, []);
}

/** Zet zo nodig eerst de camera klaar en laat dan het potje zien. Bij een nieuw potje kun je eerst ingooien. */
export async function naarPotje(cfg, events, ingooien = !events.length) {
  schermAan(true);
  wekGeluid();
  wekStem();
  const kind = set.input;
  if (kind === 'manual') return speel(cfg, events, ingooien);
  app.innerHTML = `<main class="view wacht">${mark()}<h1>${t`Bord zoeken…`}</h1></main>`;
  try {
    await Cam.start(kind, bronVan(kind));
    if (await Cam.restore(db.calib[kind])) {
      db.calib[kind] = Cam.save();
      return speel(cfg, events, ingooien);
    }
  } catch {
    /* het instelscherm legt uit wat er mis is */
  }
  toonCamera(kind, toonStart, () => speel(cfg, events, ingooien));
}

/** Hetzelfde potje opnieuw, zonder ingooien; de volgende speler begint. */
export function nogEenPotje(cfg) {
  const [eerste, ...rest] = cfg.players;
  const nieuw = { ...cfg, players: [...rest, eerste] };
  if (Cam.src && Cam.pts) speel(nieuw, []);
  else naarPotje(nieuw, [], false);
}

export function verlaatPotje() {
  if (G) clearTimeout(G.klok);
  G?.duel?.sluit();
  G = null;
  Cam.stop();
  schermAan(false);
  stil();
}

function vraagStoppen() {
  if (G.cfg.duel && G.S.winner == null) return vraagStoppenOnline();
  const leeg = !G.events.length;
  if (leeg || G.S.winner != null) {
    if (leeg) db.live = null;
    save();
    return toonStart();
  }
  dialog(
    `<h2 id="sheet-title">${t`Potje stoppen?`}</h2>
    <p>${t`Bewaar je het potje, dan kun je het later hervatten.`}</p>
    <div class="stack">
      <button class="btn quiet" id="q-del">${t`Gooi weg`}</button>
      <button class="btn quiet" id="q-keep">${t`Bewaar`}</button>
      <button class="btn" data-close>${t`Speel door`}</button>
    </div>`,
    d => {
      $('#q-del', d).onclick = () => {
        db.live = null;
        save();
        d.close();
        toonStart();
      };
      $('#q-keep', d).onclick = () => {
        d.close();
        toonStart();
      };
    },
  );
}

function vraagStoppenOnline() {
  const { duel } = G.cfg;
  dialog(
    `<h2 id="sheet-title">${t`Potje stoppen?`}</h2>
    <p>${t`Het potje stopt dan voor jullie allebei.`}</p>
    <div class="stack">
      <button class="btn quiet" id="q-stop">${t`Stop potje`}</button>
      <button class="btn" data-close>${t`Speel door`}</button>
    </div>`,
    d => {
      $('#q-stop', d).onclick = () => {
        d.close();
        stopDuel(duel.id).catch(() => {});
        vergeetOnline();
      };
    },
  );
}
/** Een online potje dat niet meer doorgaat. */
function vergeetOnline() {
  db.live = null;
  save();
  $('#sheet').close();
  toonStart();
}

/** Bewaart de uitslag, laat hem zien en stuurt hem naar wie meespeelde. Online bewaart ieder hem zelf. */
function eindePotje() {
  if (!G) return;
  const { S, cfg, events } = G;
  const { tie, winner } = S;
  const players = S.players.map(({ id, name, color, bot, score, legs, sets, stats }) => {
    return { id, name, color, bot, score, legs, sets, stats };
  });
  const { mode, opts } = cfg;
  const worpen = kaleWorpen(events);
  const uitslag = { id: cfg.duel?.id || uid(), at: Date.now(), mode, opts, tie, winner, players, worpen };
  db.live = null;
  if (!db.games.some(g => g.id === uitslag.id)) voegPotjeToe(uitslag);
  save();
  clearTimeout(G.klok);
  G.duel?.sluit();
  G = null;
  Cam.untrack();
  toonUitslag(S, cfg, uitslag);
  deelPotje(uitslag, !!cfg.duel);
  meldNu();
}

/* ---------- verloop ---------- */

const computerGooit = () => G.S.players[G.S.cur].bot != null;
/** Bij een potje online: gooit de ander nu, op zijn eigen bord? */
const anderGooit = () => !!G.cfg.duel && G.S.cur !== G.cfg.duel.ik;
const nietIk = () => computerGooit() || anderGooit();
const pijlenInBord = () => G.cam && !!Cam.tracker?.count;

/** Rekent de stand opnieuw uit en bewaart het potje, zodat je het kunt hervatten. */
function herbereken() {
  G.S = compute(G.cfg, G.events);
  db.live = G.S.winner != null ? null : { cfg: G.cfg, events: G.events };
  save();
}
function voegToe(gebeurtenis) {
  G.events.push(gebeurtenis);
  G.hold = !!G.kies;
  herbereken();
  G.duel?.stuur();
}

function gooi(d) {
  if (!G || G.S.turn.done || G.S.legWon != null) return;
  stil();
  voegToe({ t: 'd', ...d });
  if (set.vibrate) navigator.vibrate?.(25);
  laatPijlHoren(d);
  render(G.events.at(-1));
  if (!G.kies) plan();
}

function laatPijlHoren(d) {
  klank(pijlKlank(d));
  if (G.S.turn.done) roepBeurtOm(G.S);
}

/** De computer mikt op het beste vak en wijkt daar een beetje van af. */
function gooiComputer() {
  const { S } = G;
  if (S.turn.done) return volgende();
  const spreiding = botSpreiding(botGemiddelde(S.players[S.cur]));
  const [x, y] = posOf(S.aim.seg, S.aim.mul).map(v => v + gauss() * spreiding);
  gooi({ ...scoreAt(x, y), x: +x.toFixed(1), y: +y.toFixed(1) });
}

function volgende() {
  if (!G) return;
  clearTimeout(G.klok);
  if (G.S.winner != null) return eindePotje();
  voegToe({ t: 'n' });
  laatBeurtHoren();
  render();
  plan();
}
/** Klaar met ingooien: vanaf nu tellen de pijlen. */
function beginTellen() {
  G.ingooien = false;
  klank('beurt', G.S.cur);
  render();
  vanaf($('#panel').firstElementChild, { opacity: 0, scale: 0.96 }, 260);
  plan();
}
/** De toon en de omroeper bij een nieuwe beurt. */
function laatBeurtHoren() {
  const { S } = G;
  const p = S.players[S.cur];
  if (S.winner != null) {
    const { name } = S.players[S.winner];
    klank('winst');
    zeg(`${name} wins`, 900, () => {
      const naam = naamStuk(name, 'hard');
      return naam.length ? ['winner', ...naam] : ['match'];
    });
  } else {
    klank('beurt', S.cur); // ook als je alleen speelt
    if (S.path && p.score <= 170 && p.bot == null) {
      zeg(`${p.name}, you require ${p.score}`, 700, () => [
        ...naamStuk(p.name, 'rustig'),
        'require',
        `r${p.score}`,
      ]);
    }
  }
}

/** Online haal je alleen je eigen laatste pijl of beurt terug. */
function magOngedaan() {
  if (!G.events.length) return false;
  return !G.cfg.duel || compute(G.cfg, G.events.slice(0, -1)).cur === G.cfg.duel.ik;
}
/** Haalt de laatste pijl of beurt weg, en slaat daarbij de computer over. */
function maakOngedaan() {
  if (!G?.events.length || !magOngedaan()) return;
  clearTimeout(G.klok);
  stil();
  do {
    G.events.pop();
    G.S = compute(G.cfg, G.events);
  } while (G.events.length && computerGooit());
  G.hold = !nietIk();
  db.live = { cfg: G.cfg, events: G.events };
  save();
  G.duel?.stuur();
  render();
  if (!G.hold) plan();
}

/** Wat er vanzelf moet gebeuren: computer gooit, of door naar de volgende beurt. */
function plan() {
  clearTimeout(G.klok);
  if (G.ingooien) return;
  const { S } = G;
  const T = S.turn;
  if (S.winner != null) {
    G.klok = setTimeout(eindePotje, 2600);
    return;
  }
  if (G.hold || S.legWon != null || anderGooit()) return;
  if (computerGooit()) G.klok = setTimeout(gooiComputer, T.done ? 1700 : T.darts.length ? 850 : 1300);
  else if (T.done && set.auto && !pijlenInBord()) G.klok = setTimeout(volgende, 1900);
}

/* ---------- een pijl aanpassen ---------- */

/** Kan er nu een pijl bij, of wordt er een aangepast? */
function magInvoeren() {
  if (G.kies) return true;
  return !nietIk() && !G.S.turn.done && G.S.legWon == null;
}
/** Een score van het bord of de cijfers: een nieuwe pijl, of de nieuwe waarde van de gekozen pijl. */
function voer(d) {
  if (G.kies) pasAan(d);
  else if (!nietIk()) gooi(d);
}
/** Kiest een pijl om aan te passen. De volgende score vervangt hem; nog een tik laat hem staan. */
function kiesPijl(d) {
  if (anderGooit()) return;
  if (G.kies === d) return laatStaan();
  clearTimeout(G.klok);
  stil();
  G.hold = true;
  G.kies = d;
  if (G.tab === 'cam') {
    G.terug = true;
    G.tab = set.tab;
    toonInvoer();
  }
  render();
}
function laatStaan() {
  G.kies.doubt = false;
  save();
  klaarMetPijl();
}
/** Vervangt de gekozen pijl, of haalt hem weg als er geen nieuwe is. */
function pasAan(d) {
  const i = G.events.indexOf(G.kies);
  if (d) {
    G.events[i] = { t: 'd', ...d };
    klank(pijlKlank(d));
  } else G.events.splice(i, 1);
  herbereken();
  G.duel?.stuur();
  klaarMetPijl(d && G.events[i]);
}
function klaarMetPijl(nieuw) {
  G.kies = null;
  G.hold = false;
  if (G.terug) {
    G.terug = false;
    G.tab = 'cam';
    toonInvoer();
  }
  render(nieuw);
  plan();
}

/* ---------- online ---------- */

function volgAnder() {
  const dit = G;
  dit.lijn = 'goed';
  const nog = fn => (...a) => G === dit && fn(...a);
  dit.duel = volgDuel({
    id: dit.cfg.duel.id,
    lees: () => dit.events,
    aanMij: () => G === dit && !anderGooit(),
    ontvang: nog(ontvang),
    meld: nog(lijn => {
      if (dit.lijn === lijn) return;
      dit.lijn = lijn;
      toonWachten();
    }),
    klaar: nog(doorAnder => {
      if (dit.S.winner != null) return;
      const { name } = dit.cfg.players[1 - dit.cfg.duel.ik];
      vergeetOnline();
      if (doorAnder) toast(t`${name} is gestopt`);
    }),
  });
  meldNu();
}
/** De worpen zoals ze nu op de server staan: meestal één pijl of beurt van de ander erbij. */
function ontvang(events) {
  const oud = G.events;
  const zelfde = (a, b) => a.t === b.t && a.seg === b.seg && a.mul === b.mul;
  const erbij = events.length > oud.length && oud.every((e, i) => zelfde(e, events[i]));
  clearTimeout(G.klok);
  G.events = events;
  G.kies = null;
  G.hold = false;
  herbereken();
  const laatste = events.at(-1);
  if (erbij) {
    stil();
    if (laatste.t === 'n') laatBeurtHoren();
    else laatPijlHoren(laatste);
  }
  render(erbij && laatste.t === 'd' ? laatste : undefined);
  plan();
}
/** Zolang je ingooit of de ander gooit, staat dat op de plek van het bord. */
const moetWachten = () => G.ingooien || anderGooit();
function wachtHtml() {
  const { S } = G;
  const vak = (kop, tekst) => `<div class="wachten" role="status"><b>${kop}</b><span>${tekst}</span></div>`;
  if (G.ingooien) {
    const uitleg = G.cam ? t`Haal daarna je pijlen uit het bord en tik op Begin.` : t`Tik op Begin als je klaar bent.`;
    return vak(t`Gooi eerst in`, `${t`Deze pijlen tellen nog niet.`} ${uitleg}`);
  }
  if (S.winner != null) return vak(t`${esc(S.players[S.winner].name)} wint`, t`Zo zie je de uitslag`);
  if (S.legWon != null) return vak(t`${esc(S.players[S.legWon].name)} wint de leg`, t`Zo begint de volgende`);
  const naam = esc(S.players[S.cur].name);
  const uitleg = {
    goed: t`Je ziet elke pijl meteen`,
    weg: t`${naam} is er even niet. Je kunt wachten of stoppen.`,
    los: t`Geen verbinding. Tops probeert het opnieuw.`,
  };
  return vak(t`${naam} gooit`, uitleg[G.lijn]);
}
function toonWachten() {
  if (moetWachten()) $('#panel').innerHTML = wachtHtml();
  else if (G.lijn === 'los') toast(t`Geen verbinding. Je worpen gaan straks mee.`);
}

/* ---------- geluid ---------- */

function pijlKlank(d) {
  if (!d.mul) return 'mis';
  if (d.seg === 25) return 'bull';
  return d.mul > 1 ? 'raak' : 'pijl';
}
/** Klank en omroeper aan het eind van een beurt. */
function roepBeurtOm(S) {
  const T = S.turn;
  if (S.legWon != null) {
    const { name } = S.players[S.legWon];
    klank('winst');
    const stukken = soort => () => [soort, ...naamStuk(name, 'hard')];
    if (S.winner != null) zeg(`Game shot, and the match, ${name}`, 900, stukken('match'));
    else zeg(`Game shot, ${name}`, 900, stukken('shot'));
    return;
  }
  if (T.bust) {
    klank('kapot');
    zeg('Bust', 500, () => ['bust']);
    return;
  }
  const telt = S.mode === 'x01' || S.mode === 'high';
  const hoog = telt && T.points >= 100;
  if (hoog) klank(T.points === 180 ? 'top' : 'hoog');
  if (telt || S.mode === 'shanghai') {
    const tekst = T.points === 180 ? 'One hundred and eighty!' : String(T.points || 'No score');
    zeg(tekst, hoog ? 450 : 150, () => [scoreStuk(T.points)]);
  }
}
/** Naar de volgende stand van het geluid, met een klank om hem te horen. */
function wisselGeluid() {
  const nu = GELUID.findIndex(([stand]) => stand === set.geluid);
  const [stand, naam] = GELUID[(nu + 1) % GELUID.length];
  set.geluid = stand;
  save();
  stil();
  toast(t`Geluid: ${naam[0].toLowerCase()}${naam.slice(1)}`);
  klank('beurt', G.S.cur);
  render();
}

/* ---------- scherm ---------- */

function speel(cfg, events, ingooien = false) {
  const cam = set.input !== 'manual';
  const tab = cam ? 'cam' : set.tab;
  G = { cfg, events, S: compute(cfg, events), hold: false, cam, tab, state: 'start', ingooien };
  const invoer = (tab, naam, beeld) => `<button data-t="${tab}" aria-label="${naam}">${icon(beeld)}</button>`;
  app.innerHTML = `<main class="view game">
    <section class="field now" id="now" aria-label="${t`Aan de beurt`}"></section>
    <section class="others" id="others" aria-label="${t`Stand`}"></section>
    <section class="panel" id="panel" aria-label="${t`Pijlen invoeren`}"></section>
    <footer class="acts">
      <div class="sw" role="group" aria-label="${t`Invoer`}">
        ${cam ? invoer('cam', 'Camera', 'cam') : ''}${invoer('board', t`Bord`, 'board')}${invoer('keys', t`Cijfers`, 'keys')}
      </div>
      <button class="btn quiet undo" id="undo" aria-label="${t`Ongedaan maken`}">${icon('undo')}</button>
      <button class="btn" id="next">${t`Volgende`}</button>
    </footer>
  </main>`;
  $('.sw').onclick = e => {
    const tab = e.target.closest('button')?.dataset.t;
    if (tab) kiesInvoer(tab);
  };
  $('#undo').onclick = () => (G.kies ? pasAan(null) : maakOngedaan());
  $('#next').onclick = () => {
    if (G.ingooien) beginTellen();
    else if (magStoppen()) vraagStoppen();
    else if (G.kies) laatStaan();
    else volgende();
  };
  bijFormaat(null);
  if (cam) volgCamera();
  if (cfg.duel) volgAnder();
  kort($('.game'), 'in');
  toonInvoer();
  render();
  plan();
}

/** Tekent alles wat met de stand meeverandert. `nieuw` is de pijl die net is geteld. */
function render(nieuw) {
  const { S, kies } = G;
  const { color } = S.players[S.cur];
  const vlak = $('#now');
  const stand = $('#others');
  bar(color);
  vlak.className = `field now c${color}${color === 1 ? ' vilt' : ''}`;
  vlak.innerHTML = beurtHtml(S, { kies, nieuw, pakPijlen: pijlenInBord() });
  stand.innerHTML = standHtml(S);
  $('#quit').onclick = vraagStoppen;
  $('#mute').onclick = wisselGeluid;
  for (const vak of $$('[data-i]', vlak)) vak.onclick = () => kiesPijl(S.turn.darts[+vak.dataset.i]);

  const oud = G.gezien;
  G.gezien = momentopname(S);
  if (oud && oud.cur !== S.cur) {
    beweegWissel(vlak, oud);
    vanaf(stand, { opacity: 0, translate: '0 14px' }, 380);
  } else if (oud) beweegWorp(vlak, oud, G.gezien);

  $('#next').textContent = volgendeTekst();
  const terug = $('#undo');
  terug.disabled = !magOngedaan();
  // Gooit de ander, dan staat hier alleen Stop potje, en terug zolang dat nog kan.
  $('.acts').classList.toggle('ander', !G.ingooien && magStoppen());
  $('.acts').classList.toggle('ingooien', G.ingooien);
  terug.innerHTML = icon(kies ? 'trash' : 'undo');
  terug.setAttribute('aria-label', kies ? t`Pijl verwijderen` : t`Ongedaan maken`);

  if (moetWachten()) return toonWachten();
  if ($('.wachten')) toonInvoer();
  if (G.tab === 'keys') toonDoel();
  if (G.tab === 'board') tekenBord(nieuw);
  if (G.tab === 'cam') {
    tekenPijlen();
    toonStatus();
  }
}
const magStoppen = () => anderGooit() && G.S.winner == null;
function volgendeTekst() {
  if (G.ingooien) return t`Begin`;
  if (magStoppen()) return t`Stop potje`;
  if (G.kies) return t`Laat staan`;
  if (G.S.winner != null) return t`Uitslag`;
  return G.S.legWon != null ? t`Volgende leg` : t`Volgende`;
}

/* ---------- invoer: bord en cijfers ---------- */

function kiesInvoer(tab) {
  if (G.kies && tab === 'cam') laatStaan();
  const van = plek($('.sw [aria-pressed=true]'));
  G.tab = tab;
  if (tab !== 'cam') {
    set.tab = tab;
    save();
  }
  toonInvoer();
  schuif(van, $('.sw [aria-pressed=true]'));
  vanaf($('#panel').firstElementChild, { opacity: 0, scale: 0.96 }, 260);
}
function toonInvoer() {
  for (const knop of $$('.sw button')) knop.setAttribute('aria-pressed', knop.dataset.t === G.tab);
  if (moetWachten()) toonWachten();
  else if (G.tab === 'board') tekenBord();
  else if (G.tab === 'keys') toonToetsen();
  else toonCamerabeeld();
}

/** Het bord blijft staan; alleen de pijlen en het doel worden opnieuw getekend. */
function tekenBord(nieuw) {
  const paneel = $('#panel');
  const { darts } = G.S.turn;
  const doel = doelVak(G.S);
  const doelen = doel ? [doel] : [];
  const laag = $('.laag', paneel);
  if (laag) laag.innerHTML = boardLaag(darts, doelen, G.kies);
  else {
    paneel.innerHTML = boardSVG(darts, doelen, G.kies);
    bindBoard(paneel, voer, magInvoeren);
    if (!db.tipLoep) {
      db.tipLoep = true;
      save();
      toast(t`Sleep over het bord om precies te kiezen`);
    }
  }
  if (nieuw) {
    const stip = $$('.pijl', paneel)[darts.filter(d => d.x != null).indexOf(nieuw)];
    vanaf(stip, { scale: 3, opacity: 0 }, 320, { easing: VEER });
  }
}

/** Wat een toets betekent: 50 is de bull, en 25 kent geen tripel. */
function toetsScore(n, mul) {
  if (n === 50) return { seg: 25, mul: 2 };
  return { seg: n, mul: n === 25 && mul === 3 ? 1 : mul };
}
function toonToetsen() {
  const paneel = $('#panel');
  const standaard = G.cfg.mode === 'bobs' ? 2 : 1; // bij Bob’s 27 staat dubbel klaar
  let mul = standaard;
  paneel.innerHTML = toetsenHtml(G.cfg.mode, standaard);
  const voerIn = d => {
    voer(d);
    mul = standaard;
    for (const knop of $$('#mul button')) knop.setAttribute('aria-pressed', +knop.dataset.v === standaard);
  };
  onSeg('mul', v => (mul = +v));
  $('#miss').onclick = () => voerIn({ seg: 0, mul: 0 });
  for (const toets of $$('[data-n]', paneel)) {
    toets.onclick = () => {
      const d = toetsScore(+toets.dataset.n, mul);
      const [x, y] = posOf(d.seg, d.mul);
      voerIn({ ...d, x, y });
    };
  }
  toonDoel();
}
/** Het vak waar je op gooit licht ook op bij de cijfers. */
function toonDoel() {
  const doel = doelVak(G.S);
  const toets = doel === 25 && G.S.mode === 'bobs' ? 50 : doel;
  for (const knop of $$('.key')) knop.classList.toggle('mik', !!toets && +knop.dataset.n === toets);
}

/* ---------- invoer: camera ---------- */

function volgCamera() {
  Cam.track({
    dart: d => {
      if (G && !G.ingooien && !nietIk()) gooi(d);
    },
    cleared: () => {
      if (!G) return;
      if (G.flash) wisselFlits();
      if (!G.kies && !nietIk() && G.S.turn.darts.length) volgende();
    },
    state: s => {
      if (!G) return;
      G.state = s;
      toonStatus();
    },
    frame: tekenBeeld,
    moved: () => {
      db.calib[Cam.kind] = Cam.save();
      save();
      tekenPijlen();
    },
  });
}
function toonCamerabeeld() {
  const r = Cam.tracker.reg;
  $('#panel').innerHTML = `<div class="live">
    <canvas width="${r.w}" height="${r.h}"></canvas>
    <svg id="lo" viewBox="0 0 ${r.w} ${r.h}" preserveAspectRatio="xMidYMid slice"></svg>
    <div class="st" id="st" role="status"></div>
    ${Cam.canTorch ? `<button class="torch" id="g-torch" aria-label="${t`Flits`}" aria-pressed="${Cam.torch}">${icon('flash')}</button>` : ''}
  </div>`;
  if (Cam.canTorch) $('#g-torch').onclick = vraagFlits;
  tekenBeeld();
  tekenPijlen();
  toonStatus();
}
/** Licht wisselen kan alleen bij een leeg bord, anders ziet de herkenning de verandering als pijlen. */
function vraagFlits() {
  if (!pijlenInBord()) return wisselFlits();
  G.flash = !G.flash;
  toast(G.flash ? t`De flits wisselt zodra je je pijlen hebt gepakt` : t`De flits blijft zoals hij is`);
}
async function wisselFlits() {
  await Cam.setTorch(!Cam.torch);
  await new Promise(r => setTimeout(r, 500));
  if (!G || !Cam.tracker) return;
  G.flash = false;
  Cam.tracker.reset();
  $('#g-torch')?.setAttribute('aria-pressed', Cam.torch);
  if (Cam.pts) {
    db.calib.camera = Cam.save();
    save();
  }
}
function tekenBeeld() {
  const doek = $('.live canvas');
  if (!doek || !Cam.tracker || !Cam.src) return;
  const r = Cam.tracker.reg;
  if (doek.width !== r.w) {
    doek.width = r.w;
    doek.height = r.h;
  }
  Cam.draw(doek.getContext('2d'), r.x0, r.y0, r.sw, r.sh, 0, 0, r.w, r.h);
}
/** Het raster en de getelde pijlen over het camerabeeld. */
function tekenPijlen() {
  const laag = $('#lo');
  const tracker = Cam.tracker;
  if (!laag || !tracker) return;
  const { w, h } = tracker.reg;
  const k = Math.min(w / (laag.clientWidth || 390), h / (laag.clientHeight || 338)); // stip even groot op elk scherm
  const pijlen = computerGooit() ? [] : G.S.turn.darts.filter(d => d.x != null);
  const stip = d => {
    const [x, y] = tracker.toPix(d.x, d.y);
    return `<circle class="pijl" cx="${x}" cy="${y}" r="${6 * k}" style="stroke-width:${4.5 * k}"/>`;
  };
  laag.innerHTML = `<path class="wire" style="opacity:.2" d="${Cam.wire(tracker.toPix)}"/>${pijlen.map(stip).join('')}`;
}
function toonStatus() {
  const regel = $('#st');
  if (regel) regel.textContent = statusTekst();
}
function statusTekst() {
  if (Cam.geenBeeld) return GEEN_BEELD;
  if (computerGooit()) return t`De computer gooit`;
  if (G.state === 'blocked') return t`Wacht tot het bord vrij is`;
  if (G.S.turn.done && pijlenInBord()) return '';
  if (G.state === 'motion') return t`Beweging…`;
  if (G.state === 'start') return t`Bord inlezen…`;
  return t`Klaar voor je worp`;
}
