// Geluiden bij het gooien en de stem van de omroeper. De klanken worden hier zelf gemaakt, dus er zijn geen geluidsbestanden.
import { set } from '../opslag.js';
import { laadCaller, roepOm, stilCaller } from './caller.js';
import { t } from './taal.js';

/** De standen van het geluid, in de volgorde van de knop in het potje. */
export const GELUID = [
  ['alles', t`Commentaar`],
  ['bel', t`Effecten`], // heet nog 'bel' omdat die waarde al bewaard is op telefoons
  ['uit', t`Uit`],
];

let ac; // de AudioContext, zodra er een keer is getikt
let uitgang; // hier gaat elke klank naartoe
let ruis; // kort stuk ruis voor alles wat ergens in of tegen slaat

/** Zet het geluid klaar. Moet bij een tik gebeuren, anders houdt de browser het tegen. */
export function wekGeluid() {
  if (set.geluid === 'uit') return false;
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      ruis = maakRuis();
      uitgang = maakUitgang();
    }
    ac.resume?.();
    return true;
  } catch {
    return false;
  }
}

/* ---------- klaarzetten ---------- */

const willekeurig = () => Math.random() * 2 - 1;
function maakRuis() {
  const buffer = ac.createBuffer(1, Math.round(ac.sampleRate * 0.3), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = willekeurig();
  return buffer;
}
/** De nagalm van een kleine, warme zaal: hij wordt steeds doffer en sterft rustig uit. */
function maakZaal() {
  const DUUR = 1.4;
  const n = ac.sampleRate;
  const buffer = ac.createBuffer(2, Math.round(n * DUUR), n);
  for (const kanaal of [0, 1]) {
    const data = buffer.getChannelData(kanaal);
    let vorige = 0;
    for (let i = 0; i < data.length; i++) {
      const plek = i / data.length;
      const helder = 0.35 * (1 - plek) ** 2 + 0.04;
      vorige += helder * (willekeurig() - vorige);
      data[i] = vorige * Math.exp(-6.5 * plek) * Math.min(1, i / (n * 0.012));
    }
  }
  return buffer;
}
function filter(type, frequency) {
  const knoop = ac.createBiquadFilter();
  knoop.type = type;
  knoop.frequency.value = frequency;
  return knoop;
}
function versterker(sterkte) {
  const knoop = ac.createGain();
  knoop.gain.value = sterkte;
  return knoop;
}
/** Droog geluid met wat zaal eronder. De lage tonen krijgen geen galm, dan blijft het helder. */
function maakUitgang() {
  const begin = versterker(1.8);
  const zaal = ac.createConvolver();
  const begrenzer = ac.createDynamicsCompressor();
  zaal.buffer = maakZaal();
  begrenzer.threshold.value = -10;
  begrenzer.ratio.value = 3;
  begin.connect(begrenzer);
  begin.connect(filter('highpass', 280)).connect(zaal).connect(versterker(0.3)).connect(begrenzer);
  begrenzer.connect(ac.destination);
  return begin;
}

/* ---------- bouwstenen ---------- */

/** Een stukje ruis door een filter dat snel uitsterft. */
function ruisje(t, soort, hoogte, duur, sterkte) {
  const bron = ac.createBufferSource();
  const volume = ac.createGain();
  bron.buffer = ruis;
  volume.gain.setValueAtTime(0, t);
  volume.gain.linearRampToValueAtTime(sterkte, t + 0.001);
  volume.gain.setTargetAtTime(0, t + 0.001, duur / 4);
  bron.connect(filter(soort, hoogte)).connect(volume).connect(uitgang);
  bron.start(t, Math.random() * 0.1);
  bron.stop(t + duur * 1.5);
}
/** Een lage klop die in toon zakt: het gewicht van een inslag. */
function klop(t, van, naar, duur, sterkte) {
  const bron = ac.createOscillator();
  const volume = ac.createGain();
  bron.frequency.setValueAtTime(van, t);
  bron.frequency.exponentialRampToValueAtTime(naar, t + duur * 0.6);
  volume.gain.setValueAtTime(0, t);
  volume.gain.linearRampToValueAtTime(sterkte, t + 0.002);
  volume.gain.setTargetAtTime(0, t + 0.002, duur / 4);
  bron.connect(volume).connect(uitgang);
  bron.start(t);
  bron.stop(t + duur * 1.5);
}
/** De punt in het bord: tik, vezels en gewicht. Elke worp klinkt net iets anders. */
function inslag(t) {
  const anders = 1 + willekeurig() * 0.06;
  ruisje(t, 'bandpass', 2600 * anders, 0.016, 0.45);
  ruisje(t, 'lowpass', 850 * anders, 0.07, 0.6);
  klop(t, 250 * anders, 120, 0.07, 0.3);
  klop(t, 130 * anders, 58, 0.13, 0.5);
}

/* Een piano met vilt tussen hamer en snaar. De boventonen zijn zuiver en sterven eerder uit, daardoor klinkt het
   warm en niet als een bel. [veelvoud, sterkte, duur] */
const BOVENTONEN = [
  [1, 1, 1],
  [2, 0.24, 0.55],
  [3, 0.09, 0.32],
  [4, 0.03, 0.2],
];
function snaar(hoogte, t, sterkte, duur, kant) {
  const volume = ac.createGain();
  const plaats = ac.createStereoPanner();
  plaats.pan.value = kant;
  volume.gain.setValueAtTime(0, t);
  volume.gain.linearRampToValueAtTime(sterkte, t + 0.009);
  volume.gain.setTargetAtTime(0, t + 0.009, duur / 4.5);
  for (const [veelvoud, aandeel, lengte] of BOVENTONEN) {
    const bron = ac.createOscillator();
    const deel = ac.createGain();
    bron.frequency.value = hoogte * veelvoud;
    deel.gain.setValueAtTime(aandeel, t);
    if (veelvoud > 1) deel.gain.setTargetAtTime(0, t, (duur * lengte) / 4.5);
    bron.connect(deel).connect(volume);
    bron.start(t);
    bron.stop(t + duur * 1.6);
  }
  volume.connect(plaats).connect(uitgang);
}
/** Eén toets: twee snaren die een haar verschillen, en de zachte hamer. */
function toets(hoogte, t, sterkte = 0.15, duur = 0.9) {
  snaar(hoogte * 0.9988, t, sterkte * 0.55, duur, -0.35);
  snaar(hoogte * 1.0012, t, sterkte * 0.55, duur, 0.35);
  ruisje(t, 'lowpass', 700, 0.03, sterkte * 0.35);
}
/** Een paar toetsen na elkaar, die in elkaar doorklinken. */
const loopje = (tonen, t, stap, sterkte, duur) =>
  tonen.forEach((hoogte, i) => toets(hoogte, t + i * stap, sterkte, duur));

/* ---------- klanken ---------- */

const [F4, G4, A4, C5, D5, E5, F5, G5, C6] = [349.23, 392, 440, 523.25, 587.33, 659.26, 698.46, 783.99, 1046.5];
const SPELER = [F4, G4, A4, C5, D5, E5]; // elke speler heeft een eigen toon
const KLANK = {
  pijl: inslag,
  /** Dubbel of tripel: de inslag met één toon erachter. */
  raak(t) {
    inslag(t);
    toets(C5, t + 0.07, 0.13, 0.7);
  },
  bull(t) {
    inslag(t);
    loopje([C5, F5], t + 0.07, 0.09, 0.14, 0.9);
  },
  /** Naast het bord: alleen een doffe klop. */
  mis(t) {
    ruisje(t, 'lowpass', 420, 0.08, 0.6);
    klop(t, 170, 85, 0.1, 0.4);
  },
  /** De volgende speler is aan de beurt. */
  beurt(t, speler = 0) {
    toets(SPELER[speler % SPELER.length], t, 0.24, 0.9);
  },
  /** Honderd of meer. */
  hoog(t) {
    loopje([F4, A4, C5], t + 0.15, 0.1, 0.14, 1.1);
  },
  /** 180. */
  top(t) {
    loopje([F4, A4, C5, E5, G5, C6], t + 0.15, 0.085, 0.13, 2);
  },
  kapot(t) {
    loopje([F4, 277.18], t + 0.12, 0.16, 0.15, 0.6);
  },
  winst(t) {
    loopje([F4, A4, C5], t + 0.15, 0.13, 0.13, 1.2);
    loopje([A4, C5, F5, G5], t + 0.6, 0.03, 0.12, 2.4);
  },
};
export function klank(soort, speler) {
  if (!wekGeluid()) return;
  try {
    KLANK[soort](ac.currentTime + 0.01, speler);
  } catch {
    /* geen geluid beschikbaar */
  }
}

/* ---------- omroeper ---------- */

let straks;
export function stil() {
  clearTimeout(straks);
  window.speechSynthesis?.cancel();
  stilCaller();
}
/** Zet de opgenomen stem klaar, zodat de eerste score er meteen mee klinkt. */
export function wekStem() {
  if (set.geluid === 'alles') laadCaller();
}
/** De Engelse voorleesstem van het toestel. */
function leesVoor(tekst) {
  const taal = 'en-GB';
  if (!window.speechSynthesis) return;
  try {
    const zin = new SpeechSynthesisUtterance(tekst);
    const stem = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-') === taal);
    zin.lang = taal;
    zin.rate = 1.02;
    if (stem) zin.voice = stem;
    speechSynthesis.speak(zin);
  } catch {
    /* geen stem beschikbaar */
  }
}
/** De omroeper. Met `wacht` (in ms) klinkt eerst het geluid en dan pas de stem.
    `stukken` geeft de fragmenten voor de caller; zijn die er niet, dan leest het toestel `tekst` voor. */
export function zeg(tekst, wacht = 0, stukken = () => []) {
  if (set.geluid !== 'alles') return;
  clearTimeout(straks);
  straks = setTimeout(async () => {
    const beurt = straks;
    wekStem();
    const gelukt = await roepOm(ac, stukken());
    if (!gelukt && beurt === straks) leesVoor(tekst);
  }, wacht);
}
