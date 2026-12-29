// Tops Halo, de ring met camera om het bord: het icoon op Start en de pagina om hem te verbinden en te bekijken.
import { db, save, set } from '../opslag.js';
import { RingCamera, ringAdres, zoekRing } from '../herkenning/ring.js';
import { $, app, bar, bijFormaat, esc, header } from '../onderdelen/scherm.js';
import { kort, vanaf } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { verlaatPotje } from './potje.js';

export const GEEN_BEELD = 'Geen beeld van Tops Halo. Tops probeert het opnieuw.';
/** Wat je van een beeldbron moet weten om hem te starten: het adres van de ring, of welke camera. */
export const bronVan = kind => (kind === 'ring' ? set.ring : db.calib.camera?.device);

const STAND = { zoekt: 'Halo zoeken', er: 'Halo verbonden', weg: 'Halo niet verbonden', geen: 'Tops Halo' };
const wacht = ms => new Promise(klaar => setTimeout(klaar, ms));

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
      const er = await zoekRing(set.ring).then(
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

const formulier = dicht => `<form id="r-form" ${dicht ? 'hidden' : ''}>
    <label for="ring-adres">Adres van Tops Halo</label>
    <input type="text" id="ring-adres" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(set.ring)}">
    <button class="btn" id="ring-ok">Verbind</button>
    ${dicht ? '<button type="button" class="btn quiet" id="r-los">Halo loskoppelen</button>' : ''}
  </form>`;
const nieuwHtml = () => `<p>Zet Tops Halo aan en zorg dat dit toestel op hetzelfde wifi zit. Vraagt je browser of Tops op je netwerk mag kijken, sta dat dan toe.</p>
  ${formulier(false)}`;
const bekendHtml = () => `<label class="row"><span>Tellen met Halo<small>Uit is zelf invoeren</small></span>
      <input type="checkbox" class="switch" role="switch" id="r-tel" ${set.input === 'ring' ? 'checked' : ''}></label>
    <button class="row" id="r-adres" aria-expanded="false"><span>Adres<small>${esc(set.ring)}</small></span>${icon('chev')}</button>
    ${formulier(true)}`;

/** De pagina van de ring. `terug` gaat naar het scherm waar je vandaan kwam. */
export function toonRing(terug) {
  verlaatPotje();
  bar();
  bijFormaat(null);
  const bekend = set.ringBekend;
  app.innerHTML = `<main class="view ringpagina">${header('Tops Halo', terug)}
    <div class="scroll">
      <div class="beeld" id="r-beeld">
        <img src="img/ring.webp" width="901" height="967" alt="Een witte ring met camera, powerbank en poten">
      </div>
      <section class="paneel" aria-label="Instellingen van Tops Halo">
        <p class="ringstand" id="r-stand" role="status"></p>
        <p class="fout" id="r-fout" hidden></p>
        ${bekend ? bekendHtml() : nieuwHtml()}
      </section>
    </div>
    ${bekend ? '<footer class="go"><button class="btn" id="r-kijk" aria-pressed="false" disabled>Kijk mee</button></footer>' : ''}
  </main>`;
  const pagina = $('.ringpagina');
  kort(pagina, 'in');
  $('#r-form').onsubmit = e => {
    e.preventDefault();
    verbind(pagina, terug);
  };
  toonStand(bekend ? 'zoekt' : 'weg');
  if (!bekend) return;
  $('#r-tel').onchange = e => {
    set.input = e.target.checked ? 'ring' : 'manual';
    save();
  };
  $('#r-adres').onclick = () => {
    const open = $('#r-form').hidden;
    $('#r-form').hidden = !open;
    $('#r-adres').setAttribute('aria-expanded', open);
    if (!open) return;
    vanaf($('#r-form'), { opacity: 0, translate: '0 -10px' }, 240);
    $('#r-form').scrollIntoView({ block: 'nearest' });
  };
  $('#r-los').onclick = () => koppelLos(terug);
  $('#r-kijk').onclick = () => zetKijken(!kijkt());
  volgPagina(pagina);
}

function toonStand(stand, fout = '') {
  const regel = $('#r-stand');
  regel.dataset.stand = stand;
  if (regel.textContent !== STAND[stand]) regel.textContent = STAND[stand];
  $('#r-fout').textContent = fout;
  $('#r-fout').hidden = !fout;
  if ($('#r-kijk')) $('#r-kijk').disabled = stand !== 'er';
}
const kijkt = () => $('#r-kijk')?.getAttribute('aria-pressed') === 'true';
function zetKijken(aan) {
  $('#r-kijk').setAttribute('aria-pressed', aan);
  $('#r-kijk').textContent = aan ? 'Stop met kijken' : 'Kijk mee';
}

/** Kijkt of er op het ingevulde adres een ring is, en onthoudt hem dan. */
async function verbind(pagina, terug) {
  const knop = $('#ring-ok');
  knop.disabled = true;
  try {
    const adres = ringAdres($('#ring-adres').value);
    await zoekRing(adres);
    if (!pagina.isConnected) return;
    if (!set.ringBekend) set.input = 'ring';
    set.ring = adres;
    set.ringBekend = true;
    save();
    toonRing(terug);
  } catch (e) {
    if (!pagina.isConnected) return;
    toonStand($('#r-stand').dataset.stand, e.message);
    $('#r-fout').scrollIntoView({ block: 'nearest' });
    knop.disabled = false;
  }
}

function koppelLos(terug) {
  set.ringBekend = false;
  if (set.input === 'ring') set.input = 'manual';
  delete db.calib.ring;
  save();
  toonRing(terug);
}

/** Houdt de verbinding bij zolang de pagina open is, en laat het beeld zien als je meekijkt. */
async function volgPagina(pagina) {
  while (pagina.isConnected) {
    if (!document.hidden) {
      try {
        await zoekRing(set.ring);
        if (!pagina.isConnected) return;
        toonStand('er');
        if (kijkt()) await kijkMee(pagina);
      } catch (e) {
        if (!pagina.isConnected) return;
        toonStand('weg', e.message);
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
  try {
    await camera.start();
    if (!bezig()) return;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Wat de camera van Tops Halo ziet');
    plek.classList.add('kijkt');
    plek.append(canvas);
    vanaf(canvas, { opacity: 0, scale: 0.94 }, 320);
    while (bezig() && !camera.los) await wacht(100);
    if (bezig()) throw Error(GEEN_BEELD);
  } finally {
    camera.sluit();
    canvas.remove();
    plek.classList.remove('kijkt');
    vanaf($('img', plek), { opacity: 0, scale: 0.94 }, 320);
  }
}
