// Spelregels. Een potje = instellingen + een lijst gebeurtenissen; de stand wordt er altijd opnieuw uit berekend.
// Daardoor kun je elke pijl achteraf corrigeren of ongedaan maken.
import { value } from './bord.js';

export const MODES = {
  x01: { name: '501', title: 'X01', text: 'Van je startscore exact naar nul.' },
  cricket: { name: 'Cricket', title: 'Cricket', text: 'Sluit 15 tot en met 20 en de bull, en scoor op wat open is.' },
  clock: { name: 'Klok', title: 'Rond de klok', text: 'Van 1 naar 20, en eindigen op de bull.' },
  shanghai: {
    name: 'Shanghai',
    title: 'Shanghai',
    text: 'Elke ronde een nieuw getal. Enkel, dubbel en tripel in één beurt wint direct.',
  },
  bobs: { name: 'Bob’s 27', title: 'Bob’s 27', text: 'Dubbeltraining. Raak telt op, drie keer mis gaat eraf.' },
  high: { name: 'Topscore', title: 'Topscore', text: 'Gooi zoveel mogelijk punten.' },
};
export const CRICKET = [20, 19, 18, 17, 16, 15, 25];

/* ---------- uitgooien ---------- */
const SINGLES = [...Array(20)].map((_, i) => ({ seg: i + 1, mul: 1 })).concat({ seg: 25, mul: 1 });
const DOUBLES = [...Array(20)].map((_, i) => ({ seg: i + 1, mul: 2 })).concat({ seg: 25, mul: 2 });
const TREBLES = [...Array(20)].map((_, i) => ({ seg: i + 1, mul: 3 }));
const LIKED = { 20: 0, 16: 0.3, 18: 0.8, 12: 0.9, 10: 0.9, 8: 0.6, 4: 1.2, 6: 1.4, 14: 1.5, 2: 2, 25: 3.4 };
const costOut = d => (d.mul === 2 ? (LIKED[d.seg] ?? 2.4) : d.mul === 3 ? 3 : 1);
const costSet = d =>
  d.mul === 1
    ? d.seg === 25
      ? 3
      : 1 + (20 - d.seg) * 0.02
    : d.mul === 3
      ? 2.2 + (20 - d.seg) * 0.22
      : d.seg === 25
        ? 4.2
        : 4.5;
const memo = new Map();
/** Beste route naar nul met n pijlen, of null. out: 'double' | 'straight' | 'master' */
function checkout(rest, n, out = 'double') {
  if (rest < 1 || rest > 60 * n || n < 1) return null;
  const key = [out, rest, n].join();
  if (memo.has(key)) return memo.get(key);
  const finals =
    out === 'double' ? DOUBLES : out === 'master' ? [...DOUBLES, ...TREBLES] : [...SINGLES, ...DOUBLES, ...TREBLES];
  const all = [...TREBLES, ...SINGLES, ...DOUBLES];
  let best = null;
  const go = (left, k, path, cost) => {
    if (best && cost >= best.cost) return;
    for (const f of finals)
      if (value(f) === left) {
        const c = cost + costOut(f);
        if (!best || c < best.cost) best = { cost: c, path: [...path, f] };
      }
    if (k > 1)
      for (const d of all) {
        const v = value(d);
        if (v < left && (out === 'straight' || left - v > 1))
          go(left - v, k - 1, [...path, d], cost + costSet(d) + 3.5);
      }
  };
  go(rest, n, [], 0);
  const r = best ? best.path : null;
  memo.set(key, r);
  return r;
}

/* ---------- stand berekenen ---------- */
export const defaults = {
  x01: { start: 501, in: 'straight', out: 'double', legs: 1, sets: 1 },
  cricket: { variant: 'normal', legs: 1 },
  clock: { jump: false, legs: 1 },
  shanghai: { rounds: 7 },
  bobs: {},
  high: { rounds: 10 },
};
const newStats = () => ({
  darts: 0,
  points: 0,
  f9d: 0,
  f9p: 0,
  c180: 0,
  hiOut: 0,
  dblAtt: 0,
  dblHit: 0,
  best: 0,
  marks: 0,
  turns: 0,
  hits: 0,
  high: 0,
});

export function compute(cfg, events) {
  const { mode, opts } = cfg;
  const N = cfg.players.length;
  const S = {
    mode,
    cfg,
    players: cfg.players.map(p => ({ ...p, legs: 0, sets: 0, stats: newStats() })),
    leg: 0,
    winner: null,
    legWon: null,
    tie: false,
    beurten: [], // alle gespeelde beurten, om later terug te kijken
  };
  const noteer = (p, T) => {
    const { darts, points, bust, marks = 0 } = T;
    S.beurten.push({ leg: S.leg, speler: S.players.indexOf(p), darts, points, bust, marks, score: p.score });
  };
  const startLeg = () => {
    S.players.forEach(p => {
      p.last = null;
      p.legDarts = 0;
      p.out = false;
      p.done = 0;
      p.score = mode === 'x01' ? opts.start : mode === 'bobs' ? 27 : 0;
      p.isIn = opts.in !== 'double';
      p.t = 1;
      p.marks = {};
      CRICKET.forEach(n => (p.marks[n] = 0));
    });
    S.cur = S.leg % N;
    S.round = 1;
    S.legWon = null;
    begin();
  };
  const begin = () => {
    S.turn = {
      darts: [],
      done: false,
      bust: false,
      points: 0,
      start: S.players[S.cur].score,
      isIn: S.players[S.cur].isIn,
      hits: [],
    };
  };
  const winLeg = i => {
    const p = S.players[i];
    p.legs++;
    S.legWon = i;
    S.turn.done = true;
    if (mode === 'x01' && (!p.stats.best || p.legDarts < p.stats.best)) p.stats.best = p.legDarts;
    if (p.legs >= (opts.legs || 1)) {
      p.sets++;
      S.setWon = i;
      if (p.sets >= (opts.sets || 1)) S.winner = i;
    }
  };
  const roundTarget = () =>
    mode === 'high' ? 0 : mode === 'bobs' ? (S.round > 20 ? 25 : S.round) : S.round > opts.rounds ? 25 : S.round;
  const finishRounds = () => {
    // spellen met een vast aantal rondes
    const top = Math.max(...S.players.map(p => p.score));
    const who = S.players.map((p, i) => i).filter(i => S.players[i].score === top);
    if (who.length > 1 && N > 1 && mode === 'shanghai' && S.round < opts.rounds + 5) return false;
    S.tie = who.length > 1;
    S.turn.done = true;
    S.legWon = S.winner = who[0];
    S.players[who[0]].legs++;
    return true;
  };

  const dart = d => {
    const T = S.turn;
    const p = S.players[S.cur];
    const st = p.stats;
    const v = value(d);
    if (T.done || S.legWon != null) return;
    T.darts.push(d);
    st.darts++;
    p.legDarts++;
    if (mode === 'x01') {
      const can = opts.out === 'double' ? (p.score <= 40 && p.score % 2 === 0) || p.score === 50 : false;
      if (can && p.isIn) st.dblAtt++;
      let pts = v;
      if (!p.isIn) {
        if (d.mul === 2) p.isIn = true;
        else pts = 0;
      }
      const rest = p.score - pts;
      const ok = opts.out === 'straight' || d.mul === 2 || (opts.out === 'master' && d.mul === 3);
      if (rest < 0 || (rest === 0 && !ok) || (rest === 1 && opts.out !== 'straight')) {
        T.bust = T.done = true;
        T.points = 0;
        p.score = T.start;
        p.isIn = T.isIn;
        return;
      }
      p.score = rest;
      T.points += pts;
      if (rest === 0) {
        if (can) st.dblHit++;
        st.hiOut = Math.max(st.hiOut, T.start);
        T.won = true;
        return winLeg(S.cur);
      }
    } else if (mode === 'cricket') {
      if (CRICKET.includes(d.seg)) {
        const open = Math.max(0, 3 - p.marks[d.seg]);
        const add = Math.min(open, d.mul);
        const extra = d.mul - add;
        p.marks[d.seg] += add;
        const others = S.players.filter((q, i) => i !== S.cur && q.marks[d.seg] < 3);
        let counted = add;
        if (extra && others.length) {
          counted += extra;
          if (opts.variant === 'cut') others.forEach(q => (q.score += extra * d.seg));
          else {
            p.score += extra * d.seg;
            T.points += extra * d.seg;
          }
        }
        st.marks += counted;
        T.marks = (T.marks || 0) + counted;
        if (counted) st.hits++;
      }
      const closed = CRICKET.every(n => p.marks[n] >= 3);
      const rest = S.players.filter((_, i) => i !== S.cur);
      if (closed && rest.every(q => (opts.variant === 'cut' ? p.score <= q.score : p.score >= q.score))) {
        T.won = true;
        return winLeg(S.cur);
      }
    } else if (mode === 'clock') {
      const goal = p.t > 20 ? 25 : p.t;
      if (d.seg === goal) {
        st.hits++;
        T.points++;
        if (goal === 25) {
          p.score = 21;
          T.won = true;
          return winLeg(S.cur);
        }
        p.t = Math.min(21, p.t + (opts.jump ? d.mul : 1));
        p.score = p.t - 1;
      }
    } else if (mode === 'shanghai') {
      const g = roundTarget();
      if (d.seg === g) {
        st.hits++;
        p.score += v;
        T.points += v;
        T.hits.push(d.mul);
        if ([1, 2, 3].every(m => T.hits.includes(m))) {
          T.won = T.shanghai = true;
          return winLeg(S.cur);
        }
      }
    } else if (mode === 'bobs') {
      const g = roundTarget();
      st.dblAtt++;
      if (d.seg === g && d.mul === 2) {
        st.hits++;
        st.dblHit++;
        p.score += g * 2;
        T.points += g * 2;
      }
    } else {
      p.score += v;
      T.points += v;
    }
    if (T.darts.length === 3) T.done = true;
  };

  const next = () => {
    if (S.winner != null) return;
    if (S.legWon != null) {
      // nieuwe leg of set
      if (S.setWon != null) {
        S.players.forEach(p => (p.legs = 0));
        S.setWon = null;
      }
      S.leg++;
      startLeg();
      return;
    }
    const T = S.turn;
    const p = S.players[S.cur];
    const st = p.stats;
    const missed = 3 - T.darts.length; // niet geteld = mis
    if (!T.bust)
      for (let i = 0; i < missed; i++) {
        st.darts++;
        p.legDarts++;
        if (mode === 'bobs') st.dblAtt++;
      }
    if (mode === 'bobs' && !T.points && !p.out) {
      p.score -= roundTarget() * 2;
      T.points = -roundTarget() * 2;
      if (p.score <= 0) p.out = true;
    }
    p.last = { darts: T.darts, points: T.points, bust: T.bust, marks: T.marks || 0 };
    commit(p, T);
    noteer(p, T);
    if (['shanghai', 'bobs', 'high'].includes(mode)) p.done = S.round;
    let i = S.cur;
    let wrap = false;
    do {
      i = (i + 1) % N;
      if (i === S.leg % N) {
        wrap = true;
        S.round++;
      }
    } while (S.players[i].out && S.players.some(q => !q.out));
    const total = mode === 'bobs' ? 21 : mode === 'high' || mode === 'shanghai' ? opts.rounds : Infinity;
    if ((wrap && S.round > total) || S.players.every(q => q.out)) {
      if (finishRounds()) return;
    }
    S.cur = i;
    begin();
  };
  const commit = (p, T) => {
    const st = p.stats;
    st.turns++;
    st.points += T.points;
    st.high = Math.max(st.high, T.points);
    if (mode === 'x01' || mode === 'high') {
      if (T.points === 180) st.c180++;
      if (p.legDarts <= 9 || p.legDarts - T.darts.length < 9) {
        st.f9p += T.points;
        st.f9d += p.legDarts <= 9 && !T.won && !T.bust ? 3 : T.darts.length;
      }
    }
  };

  startLeg();
  for (const e of events) {
    if (e.t === 'd') {
      const was = S.legWon;
      dart(e);
      if (was == null && S.legWon != null) {
        const p = S.players[S.cur];
        p.last = { darts: S.turn.darts, points: S.turn.points, marks: S.turn.marks || 0 };
        commit(p, S.turn);
        noteer(p, S.turn);
      }
    } else next();
  }
  S.target = roundTarget();
  S.aim = aim(S);
  S.path =
    S.mode === 'x01' && !S.turn.done && S.players[S.cur].isIn
      ? checkout(S.players[S.cur].score, 3 - S.turn.darts.length, opts.out)
      : null;
  return S;
}

/** Waar je het beste op kunt mikken: hint voor de speler en doel voor de computer. */
function aim(S) {
  const p = S.players[S.cur];
  const o = S.cfg.opts;
  if (S.mode === 'x01') {
    if (!p.isIn) return { seg: 20, mul: 2 };
    const path = checkout(p.score, 3 - S.turn.darts.length || 3, o.out);
    if (path) return path[0];
    if (p.score > 62) return { seg: 20, mul: 3 };
    for (const k of [32, 40, 36, 24, 16, 8]) {
      const v = p.score - k;
      if (v > 0 && v <= 20) return { seg: v, mul: 1 };
    }
    return { seg: p.score > 21 ? 20 : 1, mul: 1 };
  }
  if (S.mode === 'cricket') {
    const n = CRICKET.find(k => p.marks[k] < 3);
    const lead = S.players.every(q => q === p || p.score >= q.score);
    const score = CRICKET.find(k => p.marks[k] >= 3 && S.players.some(q => q !== p && q.marks[k] < 3));
    const g = !lead && score ? score : (n ?? score ?? 20);
    return { seg: g, mul: g === 25 ? 2 : 3 };
  }
  if (S.mode === 'clock') return p.t > 20 ? { seg: 25, mul: 2 } : { seg: p.t, mul: 1 };
  if (S.mode === 'high') return { seg: 20, mul: 3 };
  const g = S.target;
  return { seg: g, mul: g === 25 || S.mode === 'bobs' ? 2 : 3 };
}

/* ---------- de computer ---------- */
/* Hoe ver hij naast zijn doel gooit (mm) bij welk gemiddelde. Gemeten met nagespeelde legs 501, dubbel uit. */
const SPREIDING = [
  [17.3, 52],
  [21.9, 40],
  [27.7, 31],
  [34.8, 24],
  [44.3, 18.5],
  [51.2, 16],
  [57.2, 14],
  [64, 12.5],
  [70.5, 11],
  [76.1, 10],
  [82.1, 9],
  [88.2, 8],
  [94.8, 7],
  [103.5, 6],
  [112.9, 5],
];
const OUDE_NIVEAUS = [20, 30, 40, 60, 80]; // Beginner, Kroeg, Club, Regio en Prof van vóór de schuif
export const BOT = { min: 20, max: 110, stap: 5, begin: 50 };

/** Het gemiddelde waarop een computer is ingesteld. */
export const botGemiddelde = p => p.gem ?? OUDE_NIVEAUS[p.bot] ?? BOT.begin;
/** De spreiding in mm die bij een gemiddelde hoort. */
export function botSpreiding(gem) {
  const k = Math.max(1, SPREIDING.findIndex(([g]) => g >= gem));
  const [g0, s0] = SPREIDING[k - 1];
  const [g1, s1] = SPREIDING[k];
  return s0 + ((gem - g0) / (g1 - g0)) * (s1 - s0);
}
export const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.28318 * Math.random());
export const avg3 = st => (st.darts ? (st.points / st.darts) * 3 : 0);
