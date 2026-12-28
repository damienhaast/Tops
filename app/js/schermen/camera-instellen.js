// Camera op het bord richten: bord zoeken, raster bijstellen, flits en zoom.
import { db, save, set } from '../opslag.js';
import { label, polar } from '../spel/bord.js';
import { ANCHORS, apply, solveH } from '../herkenning/geometrie.js';
import { rotatePts } from '../herkenning/bord-zoeken.js';
import { Cam } from '../herkenning/camera.js';
import { $, app, bar, bijFormaat, esc, header, komma, toast } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
import { klank } from '../onderdelen/geluid.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { GEEN_BEELD, bronVan, toonRing } from './ring.js';

const TITELS = { camera: 'Camera instellen', ring: 'Tops Halo instellen', demo: 'Demo-bord' };

const vulSchuif = el => el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min || 1));

/** Alleen bij de camera van het toestel zelf. De ring hangt vast. */
const kanZoomen = kind => kind === 'camera';
const wacht = ms => new Promise(klaar => setTimeout(klaar, ms));
const afstand = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

/** Het raster over het beeld: draden, het cijfer 20, vier punten om te slepen en de laatste worp. */
function rasterSvg(worp) {
  const H = solveH(ANCHORS, Cam.pts);
  const u = Cam.vw / 100;
  const [x20, y20] = apply(H, ...polar(0, 190));
  const punt = ([x, y], i) => `<circle class="grip" data-i="${i}" cx="${x}" cy="${y}" r="${u * 1.7}"/>`;
  const stip = ([x, y]) =>
    `<circle cx="${x}" cy="${y}" r="${u * 0.9}" fill="none" stroke="#fff" stroke-width="${u * 0.35}"/>
    <circle cx="${x}" cy="${y}" r="${u * 0.25}" fill="#fff"/>`;
  return `<path class="wire" d="${Cam.wire()}"/>
    <text x="${x20}" y="${y20}" fill="#e6d3ab" font-size="${u * 2.6}" font-weight="800" text-anchor="middle" dominant-baseline="central">20</text>
    ${Cam.pts.map(punt).join('')}${worp ? stip(apply(H, worp.x, worp.y)) : ''}`;
}
/** Vergroot de plek onder je vinger, met een kruis erop. */
function tekenLoep(doek, [x, y]) {
  const g = doek.getContext('2d');
  const straal = Cam.vw * 0.035;
  g.fillRect(0, 0, 264, 264);
  Cam.draw(g, x - straal, y - straal, straal * 2, straal * 2, 0, 0, 264, 264);
  g.strokeStyle = '#e6d3ab';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(132, 92);
  g.lineTo(132, 172);
  g.moveTo(92, 132);
  g.lineTo(172, 132);
  g.stroke();
}

/** Laat het camerabeeld zien en zoekt het bord. `back` gaat terug, `ready` begint het potje. */
export async function toonCamera(kind, back, ready) {
  bar();
  bijFormaat(null);
  const terug = () => {
    stop();
    back();
  };
  app.innerHTML = `<main class="view cam">${header(TITELS[kind], terug)}
    <section class="stage" id="stage" aria-label="Camerabeeld">
      <canvas class="loupe" width="264" height="264" aria-hidden="true"></canvas>
    </section>
    <footer class="foot">
      <p id="msg" role="status">${kind === 'ring' ? 'Halo zoeken…' : 'Camera start…'}</p>
      <div class="lens" id="lens" hidden></div>
      <div class="knoppen" id="tools"></div>
    </footer>
  </main>`;
  kort($('.cam'), 'in');
  const stage = $('#stage');
  const msg = $('#msg');
  const tools = $('#tools');
  let live = true;
  let manual = false;
  let svg;
  const stop = () => {
    live = false;
    Cam.untrack();
    Cam.park();
  };
  const leave = () => {
    if (Cam.pts) {
      db.calib[kind] = Cam.save();
      save();
    }
    stop();
    (ready || back)();
  };
  try {
    await Cam.start(kind, bronVan(kind));
  } catch (e) {
    if (!live) return;
    msg.textContent = e.message;
    const anders = kind === 'ring' ? 'Verbind' : 'Demo-bord';
    tools.innerHTML = `<button class="btn quiet" id="t-hand">Zelf invoeren</button><button class="btn" id="t-anders">${anders}</button>`;
    $('#t-anders').onclick = () => {
      if (kind === 'ring') {
        stop();
        return toonRing(() => toonCamera('ring', back, ready));
      }
      set.input = 'demo';
      save();
      toonCamera('demo', back, ready);
    };
    $('#t-hand').onclick = () => {
      set.input = 'manual';
      save();
      stop();
      (ready || back)();
    };
    return;
  }
  if (!live) return Cam.stop();
  Cam.pts = null;
  Cam.show(stage);
  const view = () => {
    const v = $('.src', stage);
    if (v) v.style.transform = Cam.digital > 1 ? `scale(${Cam.digital})` : '';
  };
  stage.insertAdjacentHTML(
    'beforeend',
    `<svg id="ov" viewBox="0 0 ${Cam.vw} ${Cam.vh}" aria-label="Sleep de vier punten naar de hoeken van de vakken als het raster niet klopt"></svg>`,
  );
  svg = $('#ov');
  const devs = kind === 'camera' ? await Cam.devices() : [];
  const cameraKeuze = (d, i) =>
    `<option value="${esc(d.deviceId)}" ${d.deviceId === Cam.device ? 'selected' : ''}>${esc(d.label || `Camera ${i + 1}`)}</option>`;
  tools.innerHTML = `${devs.length > 1 ? `<select id="t-dev" aria-label="Camera">${devs.map(cameraKeuze).join('')}</select>` : ''}
    <button class="btn quiet" id="t-auto">Zoek opnieuw</button>
    <button class="btn quiet" id="t-rot">20 klopt niet</button>
    <button class="btn" id="t-ok" disabled>${ready ? 'Start' : 'Klaar'}</button>`;
  if ($('#t-dev'))
    $('#t-dev').onchange = async e => {
      db.calib.camera = { ...(db.calib.camera || { pts: ANCHORS, ar: 0, kind }), device: e.target.value };
      stop();
      Cam.stop();
      toonCamera(kind, back, ready);
    };

  const draw = worp => {
    svg.innerHTML = Cam.pts ? rasterSvg(worp) : '';
  };
  const test = () => {
    svg.classList.add('found');
    $('#t-ok').disabled = false;
    msg.textContent =
      kind === 'demo'
        ? 'Tik op het bord om een pijl te gooien. De herkenning werkt hier precies zoals met een echte camera.'
        : Cam.advice();
    const advies = msg.textContent;
    Cam.track({
      state: () => {
        if (Cam.geenBeeld) msg.textContent = GEEN_BEELD;
        else if (msg.textContent === GEEN_BEELD) msg.textContent = advies;
      },
      dart: d => {
        draw(d);
        klank('pijl');
        msg.textContent = `Gezien: ${label(d)}${d.doubt ? ' (twijfelgeval, dicht op de draad of deels verborgen)' : ''}. Klopt dit niet, sleep dan de punten op hun plek.`;
      },
      cleared: () => draw(),
    });
  };
  const accept = pts => {
    Cam.pts = pts;
    draw();
    test();
  };
  const search = async () => {
    manual = false;
    Cam.untrack();
    svg.classList.remove('found');
    Cam.pts = null;
    draw();
    $('#t-ok').disabled = true;
    let n = 0;
    while (live && !manual) {
      msg.textContent =
        n < 5
          ? 'Bord zoeken… Zorg dat het hele bord in beeld is, schuin van opzij.'
          : 'Nog geen bord gevonden. Beweeg iets, zorg voor licht op het bord, of sleep de punten zelf.';
      const r = await Cam.find().catch(() => null);
      if (!live || manual) return;
      if (r && r.quality > 0.8) return accept(r.pts);
      if (++n === 5) {
        const { vw, vh } = Cam;
        const q = Math.min(vw, vh) * 0.38;
        Cam.pts = [-9, 81, 171, 261].map(g => {
          const [x, y] = polar(g, q);
          return [vw / 2 + x, vh / 2 + y];
        });
        draw();
      }
      await wacht(450);
    }
  };
  $('#t-auto').onclick = search;
  $('#t-rot').onclick = () => {
    if (Cam.pts) accept(rotatePts(Cam.pts, 1));
  };
  $('#t-ok').onclick = leave;
  const lp = $('.loupe', stage);
  let drag = null;
  let moved = false;
  const point = e => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return [p.x, p.y];
  };
  svg.onpointerdown = e => {
    const p = point(e);
    moved = false;
    if (Cam.pts) {
      const near = Cam.pts.map((q, i) => [Math.hypot(q[0] - p[0], q[1] - p[1]), i]).sort((a, b) => a[0] - b[0])[0];
      if (near[0] < Cam.vw * 0.045) {
        drag = { i: near[1], dx: Cam.pts[near[1]][0] - p[0], dy: Cam.pts[near[1]][1] - p[1] };
        svg.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (kind === 'demo') Cam.sim.throw(...Cam.sim.ray(...p));
  };
  svg.onpointermove = e => {
    if (!drag) return;
    const p = point(e);
    if (!moved) {
      moved = manual = true;
      Cam.untrack();
    }
    Cam.pts[drag.i] = [p[0] + drag.dx, p[1] + drag.dy];
    draw();
    const vingerRechts = e.offsetX > stage.clientWidth / 2; // het glas staat aan de andere kant
    lp.style.display = 'block';
    lp.style.left = vingerRechts ? '12px' : 'auto';
    lp.style.right = vingerRechts ? 'auto' : '12px';
    tekenLoep(lp, Cam.pts[drag.i]);
  };
  svg.onpointerup = svg.onpointercancel = () => {
    if (!drag) return;
    drag = null;
    lp.style.display = 'none';
    if (moved) test();
  };
  // flits en zoom
  const settle = async ms => {
    Cam.untrack();
    await wacht(ms);
    if (!live) return;
    if (Cam.pts) {
      const r = await Cam.find(Cam.pts).catch(() => null);
      if (!live) return;
      if (r && r.quality > 0.7) accept(r.pts);
      else search();
    } else search();
  };
  let zt;
  let zoomT = 0;
  const zoomTo = async z => {
    // tijdens slepen alleen het beeld, daarna opnieuw uitlijnen
    const now = performance.now();
    if (now - zoomT < 60) {
      clearTimeout(zt);
      zt = setTimeout(() => zoomTo(z), 70);
      return;
    }
    zoomT = now;
    manual = true;
    Cam.untrack();
    await Cam.setZoom(z);
    view();
    draw();
    lensUI();
    clearTimeout(zt);
    zt = setTimeout(() => settle(250), 450);
  };
  const lensUI = () => {
    const g = Cam.zoomRange;
    const el = $('#lens');
    if (!kanZoomen(kind) || !el) return;
    el.hidden = false;
    if (!$('#l-zoom')) {
      el.innerHTML = `${Cam.canTorch ? `<button class="flits" id="l-torch" aria-label="Flits">${icon('flash')}</button>` : ''}<input type="range" id="l-zoom" min="${g.min}" max="${g.max}" step="${g.step}" aria-label="Zoom"><b id="l-val"></b><button class="btn quiet small" id="l-fit">${icon('fit')}Passend</button>`;
      $('#l-zoom').oninput = e => zoomTo(+e.target.value);
      $('#l-fit').onclick = () => {
        if (Cam.pts) zoomTo(Cam.bestZoom());
        else toast('Zoek eerst het bord, dan past de zoom zich aan');
      };
      if ($('#l-torch'))
        $('#l-torch').onclick = async () => {
          const ok = await Cam.setTorch(!Cam.torch);
          if (!ok) toast('De flits reageert niet op dit toestel');
          lensUI();
          settle(600);
        };
    }
    $('#l-zoom').value = Cam.zoom;
    vulSchuif($('#l-zoom'));
    $('#l-val').textContent = komma(Cam.zoom) + '×';
    $('#l-torch')?.setAttribute('aria-pressed', Cam.torch);
  };
  // knijpen om te zoomen
  const touch = new Map();
  let pinch = null;
  stage.addEventListener(
    'pointerdown',
    e => {
      touch.set(e.pointerId, e);
      if (touch.size === 2 && kanZoomen(kind)) {
        pinch = { d: afstand([...touch.values()]), z: Cam.zoom };
        drag = null;
        lp.style.display = 'none';
      }
    },
    true,
  );
  stage.addEventListener(
    'pointermove',
    e => {
      if (!touch.has(e.pointerId)) return;
      touch.set(e.pointerId, e);
      if (pinch) {
        e.stopPropagation();
        zoomTo((pinch.z * afstand([...touch.values()])) / pinch.d);
      }
    },
    true,
  );
  for (const t of ['pointerup', 'pointercancel'])
    stage.addEventListener(
      t,
      e => {
        touch.delete(e.pointerId);
        if (touch.size < 2) pinch = null;
      },
      true,
    );
  lensUI();
  const old = db.calib[kind];
  msg.textContent = 'Bord zoeken…';
  const hersteld = old && kind !== 'demo' && (await Cam.restore(old).catch(() => false));
  if (!live) return;
  view();
  lensUI();
  if (hersteld) accept(Cam.pts);
  else search();
}
