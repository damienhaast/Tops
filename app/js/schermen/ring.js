// Tops Halo, de ring met camera om het bord: het icoon op Start en de pagina om hem te verbinden en te bekijken.
import { db, save, set } from '../opslag.js';
import { RING, RingCamera, ringAdres, zoekRing } from '../herkenning/ring.js';
import { $, app, bar, bijFormaat, esc, header } from '../onderdelen/scherm.js';
import { beweeg, groeiMee, kort, rustig, vanaf } from '../onderdelen/beweging.js';
import { kanBluetooth } from '../onderdelen/halo-bluetooth.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { zetHaloOpWifi } from './halo-wifi.js';
import { verlaatPotje } from './potje.js';

export const GEEN_BEELD = 'Geen beeld van Tops Halo. Tops probeert het opnieuw.';
/** Wat je van een beeldbron moet weten om hem te starten: het adres van de ring, of welke camera. */
export const bronVan = kind => (kind === 'ring' ? set.ring : db.calib.camera?.device);

// Stopt Halo met zoeken, dan draait het licht nog even door tot het weer bovenaan begint.
const UITDRAAIEN = 700;
const STAND = { zoekt: 'Halo zoeken', er: 'Halo verbonden', weg: 'Halo niet verbonden', geen: 'Tops Halo' };
const wacht = ms => new Promise(klaar => setTimeout(klaar, ms));

/** Zoekt de ring op zijn adres. Gaf de router hem een nieuw ip-adres, dan is hij nog te vinden op zijn naam. */
async function vindRing() {
  try {
    return await zoekRing(set.ring);
  } catch (e) {
    if (set.ring === RING) throw e;
    const status = await zoekRing(RING).catch(() => null);
    if (!status) throw e;
    set.ring = RING;
    save();
    return status;
  }
}
/** Onthoudt de ring. De eerste keer telt hij meteen, als hij een camera heeft. */
function onthoud(adres, status) {
  if (!set.ringBekend && status && status.camera !== false) set.input = 'ring';
  set.ring = adres;
  set.ringBekend = true;
  save();
}

/* ---------- op Start: is de ring er? ---------- */

const KIJK = 8000; // zo vaak kijken we op Start of de ring er is
let klok;
/** Icoon van de ring met een stipje: groen is verbonden, rood niet. Zonder stipje heb je nog geen ring gekoppeld. */
export const ringKnop = () => `<button class="icon ringknop" id="ring-stand">${icon('ring')}</button>`;
/** Houdt de stip bij zolang Start in beeld is. `terug` gaat naar Start. */
export function volgRing(terug) {
  clearTimeout(klok);
  const knop = $('#ring-stand');
  if (!knop) return;
  const toon = stand => {
    knop.dataset.stand = stand;
    knop.setAttribute('aria-label', STAND[stand]);
  };
  const kijk = async () => {
    if (!document.hidden) {
      const er = await vindRing().then(
        () => true,
        () => false,
      );
      if (!knop.isConnected) return;
      toon(er ? 'er' : 'weg');
    }
    clearTimeout(klok);
    klok = setTimeout(kijk, KIJK);
  };
  knop.onclick = () => toonRing(terug);
  toon(set.ringBekend ? 'zoekt' : set.input === 'ring' ? 'weg' : 'geen');
  // Nog nooit verbonden: vraag dan niet uit zichzelf om toestemming voor het netwerk.
  if (set.ringBekend) kijk();
}

/* ---------- de pagina ---------- */

const OPNIEUW = 3000; // zo vaak kijkt de pagina of de ring er is

const formulier = (bekend, dicht = bekend) => `<form id="r-form" ${dicht ? 'hidden' : ''}>
    <label for="ring-adres">Adres van Tops Halo</label>
    <input type="text" id="ring-adres" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(set.ring)}">
    <button class="btn" id="ring-ok">Verbind</button>
    ${bekend ? '<button type="button" class="btn quiet" id="r-los">Halo loskoppelen</button>' : ''}
  </form>`;
const nieuwHtml = () =>
  kanBluetooth()
    ? `<p class="stap">Zet Halo aan en houd je telefoon erbij.</p>
  <button class="btn" id="r-zoek">Zoek Halo</button>
  <button class="row" id="r-adres" aria-expanded="false"><span>Hij zit al op wifi</span>${icon('chev')}</button>
  ${formulier(false, true)}`
    : `<p class="stap">Halo instellen kan met Chrome op Android. Zit hij al op je wifi, vul dan zijn adres in.</p>
  ${formulier(false)}`;
const bekendHtml = () => `<label class="row"><span>Tellen met Halo<small>Uit is zelf invoeren</small></span>
      <input type="checkbox" class="switch" role="switch" id="r-tel" ${set.input === 'ring' ? 'checked' : ''}></label>
    ${kanBluetooth() ? `<button class="row" id="r-zoek"><span>Andere wifi<small>Houd eerst de knop op Halo drie seconden in</small></span>${icon('chev')}</button>` : ''}
    <button class="row" id="r-adres" aria-expanded="false"><span>Adres<small>${esc(set.ring)}</small></span>${icon('chev')}</button>
    ${formulier(true)}`;

/** De ring met zijn licht: een boog die rondloopt bij zoeken, per stap verder vult en groen sluit als hij verbonden is. */
const haloHtml = () => `<div class="halo">
    <svg class="licht" viewBox="-500 -500 1000 1000" aria-hidden="true">
      <circle class="gloed" r="412" pathLength="100"/>
      <circle class="strip" r="394" pathLength="100"/>
    </svg>
    <img src="img/ring.webp" width="901" height="967" alt="Een witte ring met camera, powerbank en poten">
  </div>
  <p class="ringstand" id="r-stand" role="status"></p>`;

/**
 * De pagina van de ring. `terug` gaat naar het scherm waar je vandaan kwam.
 * Met `stand` komt hij van een andere stap op deze pagina: dan blijft de ring staan.
 */
export function toonRing(terug, stand) {
  verlaatPotje();
  bar();
  bijFormaat(null);
  const bekend = set.ringBekend;
  app.innerHTML = `<main class="view ringpagina">${header('Tops Halo', terug)}
    <div class="scroll">
      <div class="beeld" id="r-beeld">${haloHtml()}</div>
      <section class="paneel" aria-label="Instellingen van Tops Halo">
        <p class="fout" id="r-fout" hidden></p>
        <div id="r-inhoud">${bekend ? bekendHtml() : nieuwHtml()}</div>
      </section>
    </div>
    ${bekend ? '<footer class="go"><button class="btn" id="r-kijk" aria-pressed="false" disabled>Kijk mee</button></footer>' : ''}
  </main>`;
  const pagina = $('.ringpagina');
  kort(pagina, stand ? 'verder' : 'in');
  $('#r-form').onsubmit = e => {
    e.preventDefault();
    verbind(pagina, terug);
  };
  toonStand(stand || (bekend ? 'zoekt' : 'weg'));
  if ($('#r-zoek')) $('#r-zoek').onclick = () => stelIn(pagina, terug);
  if ($('#r-adres')) $('#r-adres').onclick = () => {
    const open = $('#r-form').hidden;
    const klaar = groeiMee($('.paneel'), () => ($('#r-form').hidden = !open));
    $('#r-adres').setAttribute('aria-expanded', open);
    if (!open) return;
    vanaf($('#r-form'), { opacity: 0, translate: '0 -10px' }, 240);
    klaar.then(() => $('#r-form')?.scrollIntoView({ block: 'nearest', behavior: rustig.matches ? 'auto' : 'smooth' }));
  };
  if (!bekend) return;
  $('#r-tel').onchange = e => {
    set.input = e.target.checked ? 'ring' : 'manual';
    save();
  };
  $('#r-los').onclick = () => koppelLos(terug);
  $('#r-kijk').onclick = () => zetKijken(!kijkt());
  volgPagina(pagina);
}

/** Zet de tekst in de ring en zijn licht: zoekt, stap1, stap2, fout, er of weg. */
function meld(tekst, licht) {
  const regel = $('#r-stand');
  if (regel.textContent !== tekst) {
    regel.textContent = tekst;
    vanaf(regel, { opacity: 0, scale: 0.9 }, 320);
  }
  const pagina = $('.ringpagina');
  if (pagina.dataset.licht === licht) return;
  const boog = $('.licht');
  const hoek = getComputedStyle(boog).rotate;
  pagina.dataset.licht = licht;
  if (hoek !== 'none' && licht !== 'zoekt') beweeg(boog, [{ rotate: hoek }, { rotate: '360deg' }], UITDRAAIEN);
}
/** Zet de volgende stap in het vlak. Het vlak groeit mee, en de ring schuift dus vanzelf op. */
function toonStap(html, titel, licht, terug = false) {
  const vak = $('#r-inhoud');
  groeiMee($('.paneel'), () => (vak.innerHTML = html));
  vak.toggleAttribute('data-terug', terug);
  kort(vak, 'stapin');
  meld(titel, licht);
}

function toonStand(stand, fout = '', camera = true) {
  meld(STAND[stand], stand);
  if ($('#r-fout').textContent !== fout)
    groeiMee($('.paneel'), () => {
      $('#r-fout').textContent = fout;
      $('#r-fout').hidden = !fout;
    });
  if ($('#r-kijk')) $('#r-kijk').disabled = stand !== 'er' || !camera;
  if ($('#r-tel') && !camera) {
    $('#r-tel').disabled = true;
    $('small', $('#r-tel').parentElement).textContent = 'Deze Halo heeft nog geen camera';
  }
}
const kijkt = () => $('#r-kijk')?.getAttribute('aria-pressed') === 'true';
function zetKijken(aan) {
  $('#r-kijk').setAttribute('aria-pressed', aan);
  $('#r-kijk').textContent = aan ? 'Stop met kijken' : 'Kijk mee';
}

/** Kijkt of er op het ingevulde adres een ring is, en onthoudt hem dan. */
async function verbind(pagina, terug) {
  const knop = $('#ring-ok');
  const { licht } = pagina.dataset;
  knop.disabled = true;
  toonStand('zoekt');
  try {
    const adres = ringAdres($('#ring-adres').value);
    const status = await zoekRing(adres);
    if (!pagina.isConnected) return;
    onthoud(adres, status);
    toonRing(terug, 'er');
  } catch (e) {
    if (!pagina.isConnected) return;
    toonStand(licht, e.message);
    $('#r-fout').scrollIntoView({ block: 'nearest' });
    knop.disabled = false;
  }
}

/** Zet Halo met bluetooth op de wifi, en wacht tot hij daar antwoordt. */
async function stelIn(pagina, terug) {
  const vak = $('#r-inhoud');
  const oud = vak.innerHTML;
  // Is de pagina al weg, dan hoeft er niets meer in beeld.
  const stap = (...wat) => pagina.isConnected && toonStap(...wat);
  const zeg = (...wat) => pagina.isConnected && meld(...wat);
  pagina.classList.add('instellen');
  try {
    const { ip, naam } = await zetHaloOpWifi(vak, stap, zeg);
    if (!pagina.isConnected) return;
    toonStap(`<p class="stap">Halo zit op ${esc(naam)} en start nu opnieuw op.</p>`, 'Bijna klaar…', 'zoekt');
    const adres = ip ? ringAdres(ip) : RING;
    const status = await wachtOpHalo(adres, pagina);
    if (!pagina.isConnected) return;
    onthoud(adres, status);
    toonRing(terug, status ? 'er' : 'zoekt');
  } catch (e) {
    if (!pagina.isConnected) return;
    if (vak.innerHTML !== oud) toonRing(terug, set.ringBekend ? 'zoekt' : 'weg');
    $('#r-fout').textContent = e.message;
    $('#r-fout').hidden = false;
    pagina.classList.remove('instellen');
  }
}
/** Opnieuw opstarten duurt een paar tellen. Leeg als hij na een tijd nog niet antwoordt. */
async function wachtOpHalo(adres, pagina) {
  const tot = Date.now() + 25e3;
  await wacht(4000);
  while (pagina.isConnected && Date.now() < tot) {
    const status = await zoekRing(adres).catch(() => null);
    if (status) return status;
    await wacht(1000);
  }
  return null;
}

function koppelLos(terug) {
  set.ringBekend = false;
  if (set.input === 'ring') set.input = 'manual';
  delete db.calib.ring;
  save();
  toonRing(terug, 'weg');
}

/** Houdt de verbinding bij zolang de pagina open is, en laat het beeld zien als je meekijkt. */
async function volgPagina(pagina) {
  while (pagina.isConnected) {
    if (!document.hidden) {
      try {
        const { camera } = await vindRing();
        if (!pagina.isConnected) return;
        if (!pagina.matches('.instellen')) toonStand('er', '', camera !== false);
        if (kijkt()) await kijkMee(pagina);
      } catch (e) {
        if (!pagina.isConnected) return;
        if (!pagina.matches('.instellen')) toonStand('weg', e.message);
        zetKijken(false);
      }
    }
    // Wacht even, maar begin meteen als je op Kijk mee tikt.
    const tot = performance.now() + OPNIEUW;
    while (pagina.isConnected && performance.now() < tot && !kijkt()) await wacht(100);
  }
}
/** Het beeld van de camera op de plek van de render. Klaar als je stopt of de pagina verlaat. */
async function kijkMee(pagina) {
  const camera = new RingCamera(set.ring);
  const { canvas } = camera;
  const plek = $('#r-beeld');
  const bezig = () => pagina.isConnected && kijkt();
  meld('Beeld ophalen…', 'zoekt');
  try {
    await camera.start();
    if (!bezig()) return;
    toonStand('er');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Wat de camera van Tops Halo ziet');
    plek.classList.add('kijkt');
    plek.append(canvas);
    // Het beeld gaat open vanuit het midden van de ring.
    beweeg(canvas, [{ opacity: 0, clipPath: 'circle(15%)' }, { opacity: 1, clipPath: 'circle(75%)' }], 520);
    while (bezig() && !camera.los) await wacht(100);
    if (bezig()) throw Error(GEEN_BEELD);
  } finally {
    camera.sluit();
    canvas.remove();
    plek.classList.remove('kijkt');
    if (pagina.isConnected) toonStand('er');
  }
}
