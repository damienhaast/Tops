// Alles wat bewaard blijft: spelers, potjes en instellingen, in de browser van dit toestel.
import { defaults } from './spel/regels.js';
import { RING } from './herkenning/ring.js';

const KEY = 'tops.v1';
const MAX_POTJES = 400;
const leeg = () => ({
  look: 1,
  settings: {
    theme: 'dark',
    geluid: 'alles',
    vibrate: true,
    auto: true,
    awake: true,
    input: 'manual',
    ring: RING,
    tab: 'board',
  },
  players: [
    { id: 'p1', name: 'Speler 1', color: 1 },
    { id: 'p2', name: 'Speler 2', color: 3 },
  ],
  setup: { mode: 'x01', opts: structuredClone(defaults), ids: ['p1', 'p2'] },
  calib: {},
  games: [],
  live: null,
});
/** Eenmalig bij de eerste start na de nieuwe stijl: donker en zelf invoeren worden de standaard. Spelers en potjes blijven zoals ze zijn. */
function overstap(db) {
  const t = db.settings;
  if (t.theme === 'auto') t.theme = 'dark';
  if (t.input === 'camera' && !db.calib.camera) t.input = 'manual';
}
/** Omroeper en Geluiden waren twee instellingen en zijn nu samen Geluid. De stem is altijd Engels. */
function geluidOver(uit, oud = {}) {
  if (!oud.geluid && oud.caller) uit.geluid = oud.caller !== 'off' ? 'alles' : oud.sounds === false ? 'uit' : 'bel';
  delete uit.caller;
  delete uit.sounds;
}
function laad() {
  const db = leeg();
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (!s?.players) return db;
    const uit = {
      ...db,
      ...s,
      settings: { ...db.settings, ...s.settings },
      setup: { ...db.setup, ...s.setup, opts: { ...db.setup.opts, ...s.setup?.opts } },
    };
    if (!s.look) overstap(uit);
    geluidOver(uit.settings, s.settings);
    if (uit.settings.input === 'demo') uit.settings.input = 'manual'; // het demo-bord is geen keuze meer
    return uit;
  } catch {
    return db;
  }
}

export const db = laad();
export const set = db.settings;
export const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* prive-modus */
  }
};
/** Zet een uitslag bij de gespeelde potjes, de nieuwste vooraan. De oudste vallen er op den duur af. */
export function voegPotjeToe(uitslag) {
  db.games = [uitslag, ...db.games].sort((a, b) => b.at - a.at).slice(0, MAX_POTJES);
}
export const uid = () => Math.random().toString(36).slice(2, 9);
/** Zet een reservekopie terug. Geeft een fout als de tekst geen kopie van Tops is. */
export function zetTerug(tekst) {
  const s = JSON.parse(tekst);
  if (!Array.isArray(s.players) || !Array.isArray(s.games)) throw Error('geen kopie');
  localStorage.setItem(KEY, JSON.stringify(s));
  location.reload();
}
export function wisAlles() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* prive-modus */
  }
  location.reload();
}
