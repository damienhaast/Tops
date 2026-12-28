// De ring met camera om het bord: adres invullen en verbinden.
import { db, save, set } from '../opslag.js';
import { ringAdres, zoekRing } from '../herkenning/ring.js';
import { $, dialog, esc } from '../onderdelen/scherm.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { doe } from './account.js';
import { toonCamera } from './camera-instellen.js';

export const GEEN_BEELD = 'Geen beeld van de ring. Tops probeert het opnieuw.';
/** Wat je van een beeldbron moet weten om hem te starten: het adres van de ring, of welke camera. */
export const bronVan = kind => (kind === 'ring' ? set.ring : db.calib.camera?.device);

/** Vraagt het adres en kijkt of er een ring is. Daarna volgt `klaar`. */
export function verbindRing(klaar) {
  const html = `<form>
    <h2 id="sheet-title">Ring verbinden</h2>
    <p>De ring en dit toestel moeten op hetzelfde wifi zitten. Vraagt je browser of Tops op je netwerk mag kijken, sta dat dan toe.</p>
    <label for="ring-adres">Adres van de ring</label>
    <input type="text" id="ring-adres" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(set.ring)}">
    <div class="stack"><button class="btn" id="ring-ok">Verbind</button></div>
  </form>`;
  dialog(html, d => {
    $('form', d).onsubmit = e => {
      e.preventDefault();
      doe($('#ring-ok', d), async () => {
        const adres = ringAdres($('#ring-adres', d).value);
        await zoekRing(adres);
        if (!d.open) return;
        set.ring = adres;
        set.ringBekend = true;
        save();
        d.close();
        klaar();
      });
    };
  });
}

/* ---------- op Start: is de ring er? ---------- */

const KIJK = 8000; // zo vaak kijken we op Start of de ring er is
let klok;
const STAND = { zoekt: 'Ring zoeken', er: 'Ring verbonden', weg: 'Ring niet verbonden' };
/** Icoon van een bord met een stipje: groen is verbonden, rood niet. Alleen voor wie een ring gebruikt. */
export const ringKnop = () =>
  set.ringBekend || set.input === 'ring' ? `<button class="icon ringknop" id="ring-stand">${icon('ring')}</button>` : '';
/** Houdt de stip bij zolang Start in beeld is. `terug` gaat naar Start. */
export function volgRing(terug) {
  clearTimeout(klok);
  const knop = $('#ring-stand');
  if (!knop) return;
  let er = false;
  const toon = stand => {
    knop.dataset.stand = stand;
    knop.setAttribute('aria-label', STAND[stand]);
  };
  const kijk = async () => {
    if (!document.hidden) {
      er = await zoekRing(set.ring).then(
        () => true,
        () => false,
      );
      if (!knop.isConnected) return;
      toon(er ? 'er' : 'weg');
    }
    clearTimeout(klok);
    klok = setTimeout(kijk, KIJK);
  };
  knop.onclick = () => (set.ringBekend ? toonMenu(er, terug) : verbindRing(() => volgRing(terug)));
  toon(set.ringBekend ? 'zoekt' : 'weg');
  // Nog nooit verbonden: vraag dan niet uit zichzelf om toestemming voor het netwerk.
  if (set.ringBekend) kijk();
}
function toonMenu(er, terug) {
  const html = `<h2 id="sheet-title">${er ? 'Ring verbonden' : 'Geen verbinding met de ring'}</h2>
    <div class="keuzes">
      <button id="m-bord" ${er ? '' : 'disabled'}>Bord uitlijnen<small>Bekijk het beeld en zet het raster goed</small></button>
      <button id="m-verbind">${er ? 'Adres wijzigen' : 'Opnieuw verbinden'}<small>${esc(set.ring)}</small></button>
    </div>`;
  dialog(html, d => {
    $('#m-bord', d).onclick = () => {
      d.close();
      toonCamera('ring', terug);
    };
    $('#m-verbind', d).onclick = () => verbindRing(() => volgRing(terug));
  });
}
