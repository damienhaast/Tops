// Wat de app en de server allebei gebruiken: bytes als tekst, en de vorm van een gedeelde uitslag.

/* Bytes als tekst die in een link of JSON past (base64url). */
export const naarB64 = bytes =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export const vanB64 = tekst => Uint8Array.from(atob(tekst.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt());

/* De vorm van een gedeelde uitslag. Server en app bouwen hem hiermee opnieuw op,
   zodat er van een ander nooit iets anders binnenkomt dan bekende velden met gewone getallen en korte namen. */
const SPELLEN = ['x01', 'cricket', 'clock', 'shanghai', 'bobs', 'high'];
export const CIJFERS = [
  'darts',
  'points',
  'f9d',
  'f9p',
  'c180',
  'hiOut',
  'dblAtt',
  'dblHit',
  'best',
  'marks',
  'turns',
  'hits',
  'high',
];
const KEUZES = {
  in: ['straight', 'double', 'master'],
  out: ['straight', 'double', 'master'],
  variant: ['normal', 'cut'],
};
const getal = (v, max = 1e6) => {
  if (!Number.isFinite(v) || Math.abs(v) > max) throw Error('getal');
  return v;
};
const heel = (v, van, tot) => {
  if (!Number.isInteger(v) || v < van || v > tot) throw Error('heel');
  return v;
};

export const ACCOUNT = /^[a-f0-9]{32}$/;
export const naamVan = v => {
  const n = typeof v === 'string' ? v.replace(/\p{C}/gu, '').trim() : '';
  if (!n || n.length > 18) throw Error('naam');
  return n;
};
/** Het spel en zijn regels, zonder iets anders erbij. */
export function schoonSpel(p) {
  if (!SPELLEN.includes(p?.mode)) throw Error('spel');
  const opts = {};
  for (const k of ['start', 'legs', 'sets', 'rounds']) if (p.opts?.[k] != null) opts[k] = heel(p.opts[k], 1, 10001);
  for (const k in KEUZES) if (KEUZES[k].includes(p.opts?.[k])) opts[k] = p.opts[k];
  if (p.opts?.jump != null) opts.jump = !!p.opts.jump;
  if (p.mode === 'x01' && !opts.start) throw Error('start');
  return { mode: p.mode, opts };
}

/* Een online potje gaat als korte lijst heen en weer: een pijl is [vak, dubbel of tripel, x, y], een 0 is de volgende beurt. */
export const naarWorpen = events =>
  events.map(({ t, seg, mul, x, y }) => (t === 'n' ? 0 : x == null ? [seg, mul] : [seg, mul, +x.toFixed(1), +y.toFixed(1)]));
export const vanWorpen = worpen =>
  worpen.map(w => (w === 0 ? { t: 'n' } : { t: 'd', seg: w[0], mul: w[1], ...(w.length > 2 && { x: w[2], y: w[3] }) }));
/** De worpen om te bewaren en te delen: zonder de plek op het bord, dat scheelt veel ruimte. */
export const kaleWorpen = events => naarWorpen(events).map(w => (w === 0 ? 0 : w.slice(0, 2)));
/** Zoveel worpen en beurten gaan er mee met een gedeelde uitslag. Een langer potje gaat zonder. */
export const MAX_GEDEELD = 1500;
export function schoonWorpen(worpen, max = 400) {
  if (!Array.isArray(worpen) || worpen.length > max) throw Error('worpen');
  return worpen.map(w => {
    if (w === 0) return 0;
    if (!Array.isArray(w) || (w.length !== 2 && w.length !== 4)) throw Error('worp');
    const pijl = [heel(w[0], 0, 25), heel(w[1], 0, 3)];
    return w.length === 4 ? [...pijl, getal(w[2], 1000), getal(w[3], 1000)] : pijl;
  });
}

/** Geeft een schone kopie, of een fout als er iets niet klopt. */
export function schoonPotje(p) {
  const { mode, opts } = schoonSpel(p);
  if (!/^[a-z0-9]{1,16}$/.test(p.id) || !Array.isArray(p.players)) throw Error('potje');
  const N = heel(p.players.length, 1, 6);
  const players = p.players.map((q, i) => {
    const uit = {
      id: 's' + i,
      name: naamVan(q.name),
      color: heel(q.color, 0, 5),
      score: getal(q.score),
      legs: heel(q.legs, 0, 1000),
      sets: heel(q.sets, 0, 1000),
      stats: Object.fromEntries(CIJFERS.map(k => [k, getal(q.stats[k])])),
    };
    if (q.bot != null) uit.bot = heel(q.bot, 0, 20);
    if (q.acc != null) {
      if (!ACCOUNT.test(q.acc)) throw Error('acc');
      uit.acc = q.acc;
    }
    return uit;
  });
  const accs = players.map(q => q.acc).filter(Boolean);
  if (new Set(accs).size !== accs.length) throw Error('dubbel');
  const worpen = p.worpen && schoonWorpen(p.worpen, MAX_GEDEELD);
  return {
    id: p.id,
    at: heel(p.at, 1, 1e14),
    mode,
    opts,
    tie: !!p.tie,
    winner: heel(p.winner, 0, N - 1),
    players,
    ...(worpen && { worpen }),
  };
}

const MAX_EIGEN = 6000; // worpen en beurten in een potje dat je voor jezelf bewaart
/** Een potje dat je bij je eigen account bewaart. Daarin blijven het nummer, de spelers en alle worpen zoals ze zijn. */
export function schoonEigen(p) {
  if (typeof p.id !== 'string' || !/^[a-z0-9.]{1,64}$/.test(p.id)) throw Error('id');
  const { worpen, ...rest } = p;
  const players = rest.players.map(q => ({ ...q, acc: null }));
  const uit = schoonPotje({ ...rest, id: 'eigen', players });
  uit.id = p.id;
  uit.players.forEach((q, i) => {
    const { id } = p.players[i];
    if (typeof id !== 'string' || !id || id.length > 80 || /\p{C}/u.test(id)) throw Error('speler');
    q.id = id;
  });
  if (worpen) uit.worpen = schoonWorpen(worpen, MAX_EIGEN);
  return uit;
}
