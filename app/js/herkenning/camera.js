// Verbindt een beeldbron (camera van dit toestel, ring om het bord of demo-bord) met de herkenning.
import { R, polar } from '../spel/bord.js';
import { ANCHORS, solveH, apply, pose } from './geometrie.js';
import { calibrate } from './bord-zoeken.js';
import { Tracker, netten } from './pijlen-volgen.js';
import { zetOpChip } from './gpu.js';
import { SimCamera } from './demo-bord.js';
import { RingCamera } from './ring.js';
import { Rechttrekker, naarRecht } from './lens.js';

const SNEL = 40; // ms tussen twee beelden als er net iets bewoog
const RUSTIG = 75; // en als er niets gebeurt
let versneld; // de netwerken gaan een keer naar de videochip

/** Laat de videochip rekenen als het toestel dat kan. */
async function versnel() {
  await zetOpChip(netten.punt);
  await zetOpChip(netten.zoeker);
}

let worker, jobs = new Map(), jobId = 0;
/** Bord zoeken in een aparte thread, zodat het beeld blijft lopen. */
function calib(img, start, bol) {
  try {
    if (worker === undefined) {
      worker = new Worker(new URL('./bord-zoeken-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = e => { jobs.get(e.data.id)?.ok(e.data.r); jobs.delete(e.data.id); };
      worker.onerror = () => { worker = null; jobs.forEach(j => j.ok(calibrate(j.img, j.start, j.bol))); jobs.clear(); };
    }
    if (worker) return new Promise(ok => { const id = ++jobId; jobs.set(id, { ok, img, start, bol }); worker.postMessage({ id, img: { data: img.data, width: img.width, height: img.height }, start, bol }); });
  } catch { worker = null; }
  return Promise.resolve(calibrate(img, start, bol));
}

export const Cam = {
  src: null, kind: null, vw: 0, vh: 0, pts: null, tracker: null, stream: null, on: {}, zoom: 1, torch: false,

  /** kind: 'camera', 'ring' of 'demo'. deviceId is bij de ring zijn adres. Gooit een fout met een leesbare tekst als het niet lukt. */
  async start(kind, deviceId) {
    if (this.kind === kind && this.src && (kind === 'demo' || (kind === 'ring' && this.device === deviceId) || (this.stream?.active && (!deviceId || deviceId === this.device)))) return;
    this.stop(); this.zoom = this.digital = 1; this.torch = false;
    if (kind === 'demo') { this.sim ??= new SimCamera(); this.sim.clear(); this.src = this.sim.canvas; this.vw = this.sim.width; this.vh = this.sim.height; this.kind = kind; return; }
    if (kind === 'ring') return this.startRing(deviceId);
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Deze browser geeft geen toegang tot de camera. Open Tops via een https-adres in Chrome of Safari.');
    const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }) } })
        .catch(e => { if (deviceId && e.name !== 'NotAllowedError') return navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, facingMode: { ideal: 'environment' } } }); throw e; });
    } catch (e) {
      throw Error(e.name === 'NotAllowedError' ? 'Tops mag de camera niet gebruiken. Sta de camera toe in de instellingen van je browser of voer zelf in.'
        : e.name === 'NotFoundError' ? 'Er is geen camera gevonden op dit toestel.' : 'De camera start niet. Sluit andere apps die de camera gebruiken en probeer het opnieuw.');
    }
    const v = this.video ??= Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true });
    v.setAttribute('playsinline', ''); this.park(); v.srcObject = this.stream; await v.play().catch(() => {});
    if (!v.videoWidth) await new Promise(r => { v.onloadedmetadata = r; setTimeout(r, 4000); });
    this.device = this.stream.getVideoTracks()[0].getSettings().deviceId;
    this.src = v; this.vw = v.videoWidth; this.vh = v.videoHeight; this.kind = kind;
    const z = this.caps.zoom; if (z) this.zoom = this.stream.getVideoTracks()[0].getSettings().zoom || Math.max(1, z.min);
  },
  async startRing(adres) {
    const ring = this.ring = new RingCamera(adres);
    await ring.start();
    if (this.ring !== ring) return ring.sluit(); // intussen gestopt
    ring.bijLos = () => this.on.state?.(this.tracker?.state);
    this.device = adres;
    this.src = ring.canvas;
    this.vw = ring.canvas.width;
    this.vh = ring.canvas.height;
    this.kind = 'ring';
  },
  /** De ring geeft al even geen beeld meer. */
  get geenBeeld() { return !!this.ring?.los; },
  stop() {
    this.ring?.sluit(); this.ring = null;
    this.untrack(); this.stream?.getTracks().forEach(t => t.stop());
    if (this.video) this.video.srcObject = null;
    this.stream = this.src = this.kind = this.pts = null; this.zetLens(null);
  },
  /** Een lens die het beeld bol maakt (k1, k2, en brandpunten als deel van de lange zijde). Vanaf nu is alles in het rechtgetrokken beeld. */
  zetLens(L) { const M = Math.max(this.vw, this.vh); this.lens = L; this.recht = L ? new Rechttrekker({ ...L, f: L.f * M, fr: L.fr * M }, this.vw, this.vh) : null; },
  /** Alleen een vaste camera zonder eigen bewerking kan bol zijn. Een telefoon trekt het beeld zelf al recht. */
  get kanBol() { return this.kind === 'ring'; },
  /* ---------- flits en zoom ---------- */
  get caps() { try { return this.stream?.getVideoTracks()[0]?.getCapabilities?.() || {}; } catch { return {}; } },
  get canTorch() { return !!this.caps.torch; },
  /** Echte camerazoom als het toestel die aanbiedt. Zo niet, dan snijden we het beeld zelf uit. */
  get zoomRange() { const z = this.kind === 'camera' && this.caps.zoom; return z && z.max > z.min ? { min: z.min, max: Math.min(z.max, Math.max(z.min, 1) * 8), step: z.step || .1, lens: true } : { min: 1, max: 4, step: .1, lens: false }; },
  async setTorch(on) {
    const t = this.stream?.getVideoTracks()[0]; if (!t || !this.canTorch) return false;
    try { await t.applyConstraints({ advanced: [{ torch: on }] }); this.torch = on; } catch { return false; }
    return true;
  },
  async setZoom(z) {
    const g = this.zoomRange; z = Math.min(g.max, Math.max(g.min, z));
    if (g.lens) { try { await this.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: z }] }); } catch { return this.zoom; } }
    const old = this.zoom; this.zoom = z; this.digital = g.lens ? 1 : z;
    // het raster schuift mee: zoomen gebeurt rond het midden van het beeld
    if (this.pts && old) this.pts = this.pts.map(([x, y]) => [(x - this.vw / 2) * z / old + this.vw / 2, (y - this.vh / 2) * z / old + this.vh / 2]);
    return z;
  },
  /** Hoeveel je kunt inzoomen tot het bord met zijn pijlen het beeld mooi vult. */
  bestZoom() {
    const P = pose(solveH(ANCHORS, this.pts), this.vw, this.vh); let f = 9;
    for (let a = 0; a < 360; a += 15) for (const [r, h] of [[195, 0], [150, 110]]) { const [x, y] = P.project(...polar(a, r), h); f = Math.min(f, .48 * this.vw / Math.max(1, Math.abs(x - this.vw / 2)), .48 * this.vh / Math.max(1, Math.abs(y - this.vh / 2))); }
    const g = this.zoomRange; return Math.min(g.max, Math.max(g.min, this.zoom * f));
  },
  /** Tekent (een uitsnede van) het camerabeeld, met digitale zoom als het toestel geen echte zoom heeft. */
  draw(g, sx, sy, sw, sh, dx, dy, dw, dh) {
    const z = this.digital; if (z > 1) { sx = (sx - this.vw / 2) / z + this.vw / 2; sy = (sy - this.vh / 2) / z + this.vh / 2; sw /= z; sh /= z; }
    g.drawImage(this.recht ? this.recht.zet(this.src) : this.src, sx, sy, sw, sh, dx, dy, dw, dh);
  },
  /** Video buiten beeld in de pagina houden: browsers pauzeren hem zodra hij uit het document verdwijnt. */
  park() { if (this.ring) this.ring.bijBeeld = () => {}; const v = this.video; if (!v) return; v.className = ''; v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1'; document.body.append(v); v.play?.().catch(() => {}); },
  show(stage) {
    if (this.kind === 'ring') return this.toonRing(stage);
    const v = this.src; v.style.cssText = ''; v.className = 'src'; stage.prepend(v); v.play?.().catch(() => {});
  },
  /** De ring kan bol beeld geven. Laat daarom het rechtgetrokken beeld zien, want daar hoort het raster op. */
  toonRing(stage) {
    const doek = document.createElement('canvas'), k = Math.min(1, 1280 / this.vw);
    doek.width = this.vw * k; doek.height = this.vh * k; doek.className = 'src'; stage.prepend(doek);
    const teken = () => this.src && doek.isConnected && this.draw(doek.getContext('2d'), 0, 0, this.vw, this.vh, 0, 0, doek.width, doek.height);
    this.ring.bijBeeld = teken; teken();
  },
  async devices() { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId); } catch { return []; } },

  grab(sx, sy, sw, sh, w, h) {
    const pool = this.pool ??= {}, key = w > 200 ? 'big' : 'small';
    let c = pool[key];
    if (!c) { c = pool[key] = document.createElement('canvas'); c.g = c.getContext('2d', { willReadFrequently: true }); }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    c.g.imageSmoothingQuality = 'medium'; this.draw(c.g, sx, sy, sw, sh, 0, 0, w, h);
    return c.g.getImageData(0, 0, w, h);
  },
  frame(max) { const k = Math.min(1, max / Math.max(this.vw, this.vh)); return { k, img: this.grab(0, 0, this.vw, this.vh, Math.round(this.vw * k), Math.round(this.vh * k)) }; },

  /** Bord zoeken; met start alleen verfijnen vanaf een bekende stand. Geeft { pts, quality } of null. */
  async find(start) {
    let q; const bol = this.kanBol && !this.recht, M = Math.max(this.vw, this.vh);
    if (!start) { const { k, img } = this.frame(640), r = await calib(img); if (!r || r.quality < .62) return null; q = r.pts.map(p => p.map(v => v / k)); }
    if (!this.src) return null;
    const { k, img } = this.frame(1280), r = await calib(img, (start || q).map(p => p.map(v => v * k)), bol);
    if (r.lens && r.quality > .7) this.ringen = r.lens.ringen; // hoort bij het bord, niet bij de stand
    let pts = r.pts.map(p => p.map(v => v / k));
    if (bol && r.quality > .7 && r.lens && r.lens.soort !== 'recht') { const { soort, k1, k2, f } = r.lens; this.zetLens({ soort, k1, k2, f, fr: f }); pts = pts.map(p => naarRecht({ ...this.lens, f: f * M, fr: f * M }, this.vw, this.vh, ...p)); }
    return { pts, quality: r.quality };
  },
  /** Vorige stand opslaan en terughalen, los van de resolutie. */
  save() { return { kind: this.kind, device: this.device, pts: this.pts.map(([x, y]) => [x / this.vw, y / this.vh]), ringen: this.ringen, lens: this.lens, ar: this.vw / this.vh, zoom: this.zoom, torch: this.torch }; },
  async restore(c) {
    this.ringen = c?.ringen; if (c?.lens && c.kind === this.kind && this.kanBol) this.zetLens(c.lens);
    if (c && this.kind === 'camera') { this.pts = null; if (c.zoom) await this.setZoom(c.zoom); if (c.torch) await this.setTorch(true); if (c.zoom || c.torch) await new Promise(r => setTimeout(r, 500)); }
    if (c && c.kind === this.kind && Math.abs(c.ar - this.vw / this.vh) < .02) {
      const r = await this.find(c.pts.map(([x, y]) => [x * this.vw, y * this.vh]));
      if (r && r.quality > .7) { this.pts = r.pts; return true; }
    }
    const r = await this.find();
    if (r && r.quality > .8) { this.pts = r.pts; return true; }
    return false;
  },

  track(on) {
    this.untrack(); this.on = on;
    const t = this.tracker = new Tracker({
      grab: (...a) => this.grab(...a), pts: this.pts, vw: this.vw, vh: this.vh, ringen: this.ringen,
      onDart: d => this.on.dart?.(d), onState: s => this.on.state?.(s),
      onCleared: () => { this.on.cleared?.(); this.realign(); },
    });
    versneld ??= versnel().catch(() => {});
    let gezien = 0; // het laatste beeld van de ring dat is bekeken
    t.rustig = true; // rekenen in stukjes, zodat animaties doorlopen
    const loop = () => {
      if (this.tracker !== t) return;
      if (this.kind === 'camera' && this.src?.paused) this.src.play().catch(() => {});
      // De ring geeft maar een paar beelden per seconde. Twee keer hetzelfde beeld lijkt stilstand, dus wacht op een nieuw.
      const oud = this.ring && !t.werk && this.ring.beeld === gezien; if (this.ring && !t.werk) gezien = this.ring.beeld;
      if (this.src && !oud && !document.hidden && (this.kind !== 'camera' || this.src.readyState >= 2)) { const bezig = !!t.werk; try { t.tick(performance.now()); if (!bezig) this.on.frame?.(); } catch (e) { console.error(e); } }
      this.timer = setTimeout(loop, t.werk ? 0 : t.still < 1000 ? SNEL : RUSTIG);
    };
    loop();
  },
  untrack() { clearTimeout(this.timer); this.tracker = null; },
  /** Bij een leeg bord ongemerkt bijstellen als het toestel een beetje is verschoven. */
  async realign() {
    const t = this.tracker; if (!t || this.kind === 'demo') return;
    if (this.kanBol) { const nu = Date.now(); if (nu - (this.gekeken || 0) < 600000) return; this.gekeken = nu; } // vaste camera: af en toe is genoeg
    const r = await this.find(this.pts); if (!r || r.quality < .7 || this.tracker !== t || t.count) return;
    const move = Math.max(...r.pts.map((p, i) => Math.hypot(p[0] - this.pts[i][0], p[1] - this.pts[i][1])));
    if (move > 1.2 && move < this.vw * .06) { this.pts = r.pts; t.ringen = this.ringen; t.setPoints(r.pts); this.on.moved?.(); }
  },

  /** Beoordeelt de opstelling en geeft het belangrijkste advies als tekst. */
  advice() {
    const P = pose(solveH(ANCHORS, this.pts), this.vw, this.vh), a = P.project(-170, 0, 0), b = P.project(170, 0, 0), c = P.project(0, -170, 0), d = P.project(0, 170, 0);
    const mm = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - d[0], c[1] - d[1])) / 340;
    const { img } = this.frame(160); let l = 0; for (let i = 0; i < img.data.length; i += 4) l += img.data[i + 1]; l /= img.data.length / 4;
    const out = [0, 45, 90, 135, 180, 225, 270, 315].some(g => { const [x, y] = P.project(...polar(g, 172), 0); return x < 0 || y < 0 || x > this.vw || y > this.vh; });
    if (out) return 'Het bord valt deels buiten beeld. Zoom uit of zet het toestel iets verder weg.';
    if (P.angle < 20) return `De camera staat te recht voor het bord (${Math.round(P.angle)} graden). Zet hem meer opzij, dan ziet hij de punten van je pijlen.`;
    if (P.angle > 68) return `De camera kijkt te vlak langs het bord (${Math.round(P.angle)} graden). Zet hem iets meer ervoor.`;
    if (mm < 1.05) return 'Het bord is klein in beeld. Zoom in of zet het toestel dichterbij.';
    if (l < 42) return 'Het is donker. Zet de flits aan of zorg voor meer licht op het bord.';
    return `Goede stand, ${Math.round(P.angle)} graden schuin. Gooi een testpijl of ga verder.`;
  },
  /** Lijnen van het bord als SVG-pad in camerapixels. */
  wire(to) {
    const H = solveH(ANCHORS, this.pts), p = to || ((x, y) => apply(H, x, y)), f = ([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1);
    let s = ''; for (const r of [R.bull, R.outer, R.tIn, R.tOut, R.dIn, R.dOut]) { for (let a = 0; a < 360; a += 6) s += (a ? 'L' : 'M') + f(p(...polar(a, r))); s += 'Z'; }
    for (let i = 0; i < 20; i++) s += 'M' + f(p(...polar(i * 18 + 9, R.outer))) + 'L' + f(p(...polar(i * 18 + 9, R.dOut)));
    return s;
  },
};
