// Oefenbeelden maken, trainen en meten. Nodig: Node, Chrome en `npm i puppeteer-core` (buiten deze map).
//   node training/start.cjs beelden <naam> <eerste bord> <laatste bord>
//   node training/start.cjs train zoek|pose|groot|punt <namen, met komma> <rondes> [verder vanaf] [uit]
//   node training/start.cjs gewichten
//   node training/start.cjs bord                (tekent app/img/dartbord.webp opnieuw)
//   node training/start.cjs meet <eerste bord> <laatste bord> [ring|zij]   (ring: plek van Halo, zij: telefoon opzij)
//   node training/start.cjs stand <eerste bord> <laatste bord>
//   node training/start.cjs fotos [keren met ruis]
//   node training/start.cjs bol
//   node training/start.cjs echt [aantal beurten]   (dartscribe, map TOPS_ECHT; alleen de toetssessies)
//   node training/start.cjs echtbeelden             (oefenbeelden uit de andere sessies)
// TEGELIJK=250 is het aantal oefenbestanden per ronde; elke ronde pakt andere, zodat alles in het geheugen past.
// BLADEN=6 gebruikt minder tabbladen tegelijk, handig als er meer dingen draaien.
// Oefenbeelden en tussenresultaten komen in de map TOPS_DATA (standaard: tijdelijke map).
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), pp = require('puppeteer-core');
const ROOT = path.join(__dirname, '..'), DATA = process.env.TOPS_DATA || path.join(os.tmpdir(), 'tops-data'), [, , doe, ...a] = process.argv;
fs.mkdirSync(DATA, { recursive: true });
const SOORT = { js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', jpg: 'image/jpeg', json: 'application/json' };
const server = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]), data = /^\/data\/([\w.-]+)$/.exec(u), f = data ? path.join(DATA, data[1]) : u.startsWith('/echt/') ? path.join(process.env.TOPS_ECHT || path.join(DATA, 'dartscribe'), u.slice(6)) : path.join(ROOT, u);
  if (q.method === 'POST' && data) { const w = fs.createWriteStream(f); q.pipe(w); w.on('finish', () => s.end('ok')); return; }
  fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': SOORT[f.split('.').pop()] || 'text/plain', 'cache-control': 'no-store' }); s.end(d); });
}).listen(0, '127.0.0.1', async () => {
  if (doe === 'gewichten') { fs.writeFileSync(path.join(ROOT, 'app/js/herkenning/gewichten.js'), `// Getrainde gewichten van de twee netwerken in netwerk.js (16-bits floats).\nexport const ZOEKER = '${fs.readFileSync(path.join(DATA, 'zoek'), 'utf8')}';\nexport const PUNT = '${fs.readFileSync(path.join(DATA, 'punt'), 'utf8')}';\n`); return server.close(); }
  const b = await pp.launch({ channel: 'chrome', protocolTimeout: 7200000, args: ['--enable-unsafe-webgpu', '--force_high_performance_gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const blad = async () => { const p = await (await b.createBrowserContext()).newPage(); p.on('console', m => /^(zoek|pose|groot|punt|GPU)/.test(m.text()) && console.log(m.text())); await p.goto(`http://127.0.0.1:${server.address().port}/README.md`);
    if (process.env.OPT) await p.evaluate(async o => Object.assign((await import('/app/js/herkenning/pijlen-volgen.js')).opties, JSON.parse(o)), process.env.OPT);
    if (process.env.NET) await p.evaluate(async L => { const { netten } = await import('/app/js/herkenning/pijlen-volgen.js'), N = await import('/app/js/herkenning/netwerk.js'); for (const q of L.split(',')) { const [k, n] = q.split('='), b = await (await fetch('/data/' + n)).text(), len = atob(b).length / 2, spec = [N.SPEC_ZOEK, N.SPEC_POSE, N.SPEC_GROOT, N.SPEC_PUNT].find(s => s.reduce((t, [a, b]) => t + 9 * a * b + b, 0) === len); netten[k] = k === 'punt' ? new N.Net(b, spec, N.CW, N.CH) : new N.Net(b, spec, N.ZN, N.ZN); } }, process.env.NET); // andere netwerken meten: NET=zoeker=naam,punt=naam
    return p; };
  const verdeel = async (van, tot, stap, n, fn) => { let nx = van; await Promise.all(Array.from({ length: +process.env.BLADEN || n }, async () => { const p = await blad(); while (nx < tot) { const s = nx; nx += stap; await fn(p, s, Math.min(tot, s + stap)); } })); };
  if (doe === 'bord') { await (await blad()).evaluate(async () => (await import('/training/bord-tekenen.js')).bordVoorApp()); fs.copyFileSync(path.join(DATA, 'dartbord.webp'), path.join(ROOT, 'app/img/dartbord.webp')); }
  if (doe === 'beelden') await verdeel(+a[1], +a[2], 2, 12, (p, s, e) => p.evaluate(async (n, s, e) => (await import('/training/beelden.js')).reeks(n, s, e, 10), a[0] + s, s, e));
  if (doe === 'train') { const rij = a[1].split(',').map(n => fs.readdirSync(DATA).filter(f => f.startsWith(n) && f.endsWith('.z')).map(f => f.slice(0, -2))), V = Math.round((+process.env.TOETS || 20) / rij.length), namen = [...rij.flatMap(l => l.slice(0, V)), ...rij.flatMap(l => l.slice(V))]; // van elke soort een deel apart
     await (await blad()).evaluate(async o => (await import('/training/trainen.js')).train(o), { soort: a[0], namen, val: rij.length * V, epochs: +a[2], uit: a[4] || a[0], start: a[3] === '-' ? undefined : a[3], lr: +process.env.LR || 3e-3, tegelijk: +process.env.TEGELIJK || 250 }); }
  if (doe === 'meet') { const S = {}, wacht = []; await verdeel(+a[0], +a[1], 1, 12, async (p, s) => { const r = await p.evaluate(async (s, stand) => (await import('/training/meten.js')).meet(s, 3, stand), s, a[2]); wacht.push(...r.wacht); delete r.wacht; for (const k in r) S[k] = (S[k] || 0) + r[k]; }); wacht.sort((x, y) => x - y); const pc = (x, y) => (x / y * 100).toFixed(1) + '%'; console.log(`${S.pijlen} pijlen | gemist ${pc(S.gemist, S.pijlen)} | juist vak ${pc(S.vak, S.pijlen)} | extra ${S.extra} | leeghalen gezien ${pc(S.leeg, S.beurten)} | te vroeg leeg ${S.vroeg} | gemeld na ${wacht[wacht.length >> 1]} ms, p90 ${wacht[wacht.length * .9 | 0]} ms (zonder rekentijd)`); }
  if (doe === 'stand') { const L = []; await verdeel(+a[0], +a[1], 2, 12, async (p, s, e) => { for (let i = s; i < e; i++) L.push(await p.evaluate(async i => (await import('/training/meten.js')).stand(i), i)); }); const q = (k, d) => { const v = L.map(r => r[k]).filter(v => v != null).sort((x, y) => x - y); return v[Math.min(v.length - 1, v.length * d | 0)]?.toFixed(2); }; console.log(`${L.length} borden | gevonden ${L.filter(r => r.gevonden).length} | verkeerd gevonden ${L.filter(r => r.fout).length} | fout ijkpunt ruw midden ${q('ruw', .5)} p90 ${q('ruw', .9)} mm, verfijnd midden ${q('fijn', .5)} p90 ${q('fijn', .9)} max ${q('fijn', 1)} mm | brandpunt/echt p10 ${q('f', .1)} midden ${q('f', .5)} p90 ${q('f', .9)}`); }
  if (doe === 'echt' || doe === 'echtbeelden') {
    const E = process.env.TOPS_ECHT || path.join(DATA, 'dartscribe'), ses = fs.readdirSync(path.join(E, 'throws')).sort(), toets = ses.filter((_, i) => i % 5 === 2), G = [];
    for (const q of ses) if (toets.includes(q) === (doe === 'echt')) for (const g of fs.readdirSync(path.join(E, 'throws', q))) for (const c of [0, 1, 2]) { const d = path.join(E, 'throws', q, g), n = fs.readdirSync(d).filter(x => /^throw-\d+-device-/.test(x) && x.endsWith(`-${c}.jpg`)).length; if (n > 1) G.push([q + '/' + g, c, n]); }
    G.sort((x, y) => (x[0].slice(-9) + x[1] < y[0].slice(-9) + y[1] ? -1 : 1)); // door elkaar, maar elke keer hetzelfde
    if (doe === 'echtbeelden') await verdeel(0, G.length, 12, 12, (p, s, e) => p.evaluate(async (L, n) => (await import('/training/dartscribe.js')).beelden(L, n), G.slice(s, e), 'echt' + String(s).padStart(5, '0')));
    else {
      const L = G.slice(0, +a[0] || 360), S = { pijlen: 0, goed: 0, vak: 0, gemist: 0, extra: 0 }, F = [], per = {}; await verdeel(0, L.length, 6, 12, async (p, s, e) => { for (const r of await p.evaluate(async L => (await import('/training/dartscribe.js')).meet(L), L.slice(s, e))) { const q = per[r.groep.slice(0, 8)] ??= { pijlen: 0, goed: 0 }; for (const k in S) { S[k] += r[k]; if (k in q) q[k] += r[k]; } F.push(...r.ver); } });
      F.sort((x, y) => x - y); const pc = k => (S[k] / S.pijlen * 100).toFixed(1) + '%';
      console.log(`${toets.length} sessies, ${L.length} beurten, ${S.pijlen} pijlen | juist vak ${pc('goed')} | fout vak ${pc('vak')} | gemist ${pc('gemist')} | extra ${S.extra} | afstand midden ${F[F.length >> 1]?.toFixed(1)} p90 ${F[F.length * .9 | 0]?.toFixed(1)} mm | per sessie ` + Object.entries(per).map(([k, q]) => `${k} ${q.goed}/${q.pijlen}`).join(', '));
    }
  }
  if (doe === 'bol') { // foto's van reeks 3 en 4 bol maken en weer rechttrekken
    const werk = []; for (const r of ['3-ultrawide-45-graden', '4-ultrawide-vaste-camera']) for (const i of [0, 3]) for (const L of [['bol', -.12, .01], ['visoog', .02, -.01]]) werk.push([r, i, ...L]);
    await verdeel(0, werk.length, 1, 8, async (p, s) => console.log(JSON.stringify(await p.evaluate(async a => (await import('/training/meten-fotos.js')).bol(...a), werk[s]))));
  }
  if (doe === 'fotos') { // de echte foto's: bord vinden per foto, pijlen per reeks
    const reeksen = fs.readdirSync(path.join(ROOT, 'training/fotos'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(), keren = a[0] ? +a[0] : 12, bord = [], pijl = [], werk = [];
    for (const r of reeksen) { for (let i = 0; i < 4; i++) werk.push(['bord', r, i, bord]); for (let k = 0; k <= keren; k += 3) werk.push(['pijlen', r, [0, 1, 2].map(q => k + q).filter(q => q <= keren), pijl]); }
    await verdeel(0, werk.length, 1, 12, async (p, s) => { const [fn, r, x, uit] = werk[s]; uit.push(...[await p.evaluate(async (fn, r, x) => (await import('/training/meten-fotos.js'))[fn](r, x), fn, r, x)].flat()); });
    console.log('Bord vinden (goed = elk ijkpunt binnen 1% van de beeldbreedte)');
    for (const r of reeksen) { const B = bord.filter(q => q.reeks === r).sort((p, q) => p.i - q.i); console.log(`  ${r}: ${B.filter(q => q.goed).length}/${B.length} | ` + B.map(q => `foto ${q.i} ${q.goed ? 'goed' : 'MIS'} ${q.fout.toFixed(1)}% kwaliteit ${q.kwaliteit.toFixed(2)}, vanaf de hand ${q.hand.toFixed(1)}%`).join(' | ')); }
    const tel = L => ['goed', 'gemist', 'vak', 'extra'].map(k => `${k === 'vak' ? 'fout vak' : k} ${L.reduce((s, q) => s + q[k], 0)}`).join(', ');
    console.log('Pijlen, met de goede ijkpunten');
    for (const r of reeksen) {
      const L = pijl.filter(q => q.reeks === r).sort((p, q) => p.keer - q.keer), [kaal, ...ruis] = L;
      console.log(`  ${r}: ${tel([kaal])} | ` + kaal.stap.map((q, i) => `foto ${i} (${q.wil || 'leeg'}): ${q.zag.map(d => `${d.naam}${d.twijfel ? '?' : ''} [${d.x}, ${d.y}]`).join(' ') || '-'} ${q.eind}${q.leeg ? ', leeg gemeld' : ''}`).join(' | '));
      if (ruis.length) console.log(`    ${ruis.length} keer met ruis (${ruis.length * 3} pijlen): ${tel(ruis)} | per pijl goed: ${[1, 2, 3].map(i => ruis.filter(q => q.stap[i].zag.some(d => d.naam === q.stap[i].wil)).length).join(', ')} | eindigt geblokkeerd ${ruis.filter(q => q.stap[3].eind === 'blocked').length}`);
    }
    fs.writeFileSync(path.join(DATA, 'fotos.json'), JSON.stringify({ bord, pijl }, null, 1));
  }
  await b.close(); server.close();
});
