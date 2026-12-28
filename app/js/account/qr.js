// Kleine QR-code voor een link: bytes, foutcorrectie L, versie 1 tot en met 5 (tot 106 tekens).
const VORM = [
  [19, 7],
  [34, 10],
  [55, 15],
  [80, 20],
  [108, 26],
]; // [data, foutcorrectie] per versie
const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x * 2) ^ (x > 127 ? 285 : 0);
}

function woorden(tekst, [nData, nEc]) {
  const b = [...new TextEncoder().encode(tekst)];
  const bits = [];
  const zet = (v, n) => {
    while (n--) bits.push((v >> n) & 1);
  };
  zet(4, 4);
  zet(b.length, 8);
  b.forEach(v => zet(v, 8));
  zet(0, Math.min(4, nData * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const d = [];
  for (let i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; d.length < nData; i++) d.push(i % 2 ? 17 : 236);
  let g = [1];
  for (let i = 0; i < nEc; i++) {
    const h = [...g, 0];
    g.forEach((c, j) => {
      if (c) h[j + 1] ^= EXP[LOG[c] + i];
    });
    g = h;
  }
  const r = [...d, ...Array(nEc).fill(0)];
  for (let i = 0; i < nData; i++) {
    const f = r[i];
    if (f)
      g.forEach((c, j) => {
        if (c) r[i + j] ^= EXP[LOG[c] + LOG[f]];
      });
  }
  return [...d, ...r.slice(nData)];
}
const MASKERS = [
  (r, k) => (r + k) % 2,
  r => r % 2,
  (r, k) => k % 3,
  (r, k) => (r + k) % 3,
  (r, k) => ((r >> 1) + ((k / 3) | 0)) % 2,
  (r, k) => ((r * k) % 2) + ((r * k) % 3),
  (r, k) => (((r * k) % 2) + ((r * k) % 3)) % 2,
  (r, k) => (((r + k) % 2) + ((r * k) % 3)) % 2,
];

/** Rijen met 0 en 1. Zonder `masker` kiest hij het rustigste patroon. */
export function qr(tekst, masker) {
  const len = new TextEncoder().encode(tekst).length;
  const v = VORM.findIndex(([d]) => len + 2 <= d) + 1;
  if (!v) throw Error('Te lang voor een QR-code');
  if (masker == null) {
    let best;
    let min = Infinity;
    for (let m = 0; m < 8; m++) {
      const q = qr(tekst, m);
      const s = onrust(q);
      if (s < min) {
        min = s;
        best = q;
      }
    }
    return best;
  }
  const n = 17 + 4 * v;
  const M = Array.from({ length: n }, () => Array(n));
  const vak = (r, k, w) => {
    if (r >= 0 && k >= 0 && r < n && k < n) M[r][k] = +w;
  };
  for (const [r0, k0] of [
    [3, 3],
    [3, n - 4],
    [n - 4, 3],
  ])
    for (let r = -4; r <= 4; r++)
      for (let k = -4; k <= 4; k++) {
        const a = Math.max(Math.abs(r), Math.abs(k));
        vak(r0 + r, k0 + k, a !== 2 && a !== 4);
      }
  if (v > 1)
    for (let r = -2; r <= 2; r++)
      for (let k = -2; k <= 2; k++) vak(n - 7 + r, n - 7 + k, Math.max(Math.abs(r), Math.abs(k)) !== 1);
  for (let i = 8; i < n - 8; i++) M[6][i] = M[i][6] = +(i % 2 === 0);
  let f = (8 | masker) << 10;
  for (let i = 14; i > 9; i--) if ((f >> i) & 1) f ^= 0x537 << (i - 10);
  f = (((8 | masker) << 10) | f) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const w = (f >> i) & 1;
    vak(i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, 8, w);
    vak(8, i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i, w);
  }
  M[n - 8][8] = 1;
  const stroom = woorden(tekst, VORM[v - 1]).flatMap(w => [7, 6, 5, 4, 3, 2, 1, 0].map(i => (w >> i) & 1));
  let p = 0;
  for (let k = n - 1, op = true; k > 0; k -= 2, op = !op) {
    if (k === 6) k--;
    for (let i = 0; i < n; i++)
      for (const kk of [k, k - 1]) {
        const r = op ? n - 1 - i : i;
        if (M[r][kk] == null) M[r][kk] = (stroom[p++] || 0) ^ +!MASKERS[masker](r, kk);
      }
  }
  return M;
}
function onrust(M) {
  const n = M.length;
  let s = 0;
  for (const A of [M, M[0].map((_, k) => M.map(r => r[k]))])
    for (const r of A)
      for (let i = 0, l = 1; i < n; i++, l++)
        if (r[i] !== r[i + 1]) {
          if (l > 4) s += l - 2;
          l = 0;
        }
  for (let r = 1; r < n; r++)
    for (let k = 1; k < n; k++)
      if (M[r][k] === M[r - 1][k] && M[r][k] === M[r][k - 1] && M[r][k] === M[r - 1][k - 1]) s += 3;
  return s;
}
/** Als SVG, met de witte rand die scanners nodig hebben. */
export function qrSvg(tekst) {
  const M = qr(tekst);
  const n = M.length + 8;
  return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="QR-code van de uitnodiging" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${M.flatMap((r, y) => r.map((w, x) => (w ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')}"/></svg>`;
}
