// Tops Halo, de ring met camera om het bord: het icoon op Start en de pagina om hem te verbinden en te bekijken.
import { db, save, set } from '../opslag.js';
import { GEEN_ANTWOORD, RING, RingCamera, ringAdres, zoekRing } from '../herkenning/ring.js';
import { $, app, bar, bijFormaat, esc, header } from '../onderdelen/scherm.js';
import { beweeg, groeiMee, keerTerug, kort, vanaf } from '../onderdelen/beweging.js';
import { haloWeg, kanBluetooth } from '../onderdelen/halo-bluetooth.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { LAND, t } from '../onderdelen/taal.js';
import { vraag } from './account.js';
import { zetHaloOpWifi } from './halo-wifi.js';
import { verlaatPotje } from './potje.js';

export const GEEN_BEELD = t`Geen beeld van Tops Halo. Tops probeert het opnieuw.`;
/** Wat je van een beeldbron moet weten om hem te starten: het adres van de ring, of welke camera. */
export const bronVan = kind => (kind === 'ring' ? set.ring : db.calib.camera?.device);

// Stopt Halo met zoeken, dan draait het licht nog even door tot het weer bovenaan begint.
const UITDRAAIEN = 700;
const STAND = { zoekt: t`Halo zoeken`, er: t`Halo verbonden`, weg: t`Halo niet verbonden`, geen: 'Tops Halo' };
const wacht = ms => new Promise(klaar => setTimeout(klaar, ms));

/* Wat we op dit toestel van Halo onthouden: op welke wifi hij zit, of hij een camera heeft en wanneer hij er het laatst was. */
const halo = () => (db.halo ??= {});
const BEWAAR_GEZIEN = 60e3; // zo vaak bewaren we wanneer hij er was

function noteer(status) {
  const H = halo();
  const camera = status.camera !== false;
  if (camera === H.camera && Date.now() - H.gezien < BEWAAR_GEZIEN) return;
  Object.assign(H, { camera, gezien: Date.now() });
  if (!camera && set.input === 'ring') set.input = 'manual';
  save();
}
/** Zoekt de ring op zijn adres. Gaf de router hem een nieuw ip-adres, dan is hij nog te vinden op zijn naam. */
async function vindRing(geduld) {
  try {
    const status = await zoekRing(set.ring, geduld);
    noteer(status);
    return status;
  } catch (e) {
    if (set.ring === RING) throw e;
    const status = await zoekRing(RING, geduld).catch(() => null);
    if (!status) throw e;
    set.ring = RING;
    noteer(status);
    save();
    return status;
  }
}
/** Onthoudt de ring. De eerste keer telt hij meteen, als hij een camera heeft. */
function onthoud(adres, status) {
  if (!set.ringBekend && status && status.camera !== false) set.input = 'ring';
  set.ring = adres;
  set.ringBekend = true;
  if (status) noteer(status);
  save();
}

/* ---------- op Start: is de ring er? ---------- */

const KIJK = 3000; // zo vaak kijken we op Start of de ring er is
const GEDULD = 4000; // antwoordt hij dan niet, dan is hij er niet
let klok;
let ronde = 0; // telt op bij elke keer kijken, zodat een oud antwoord niet meer telt
let kijkNu = () => {};
document.addEventListener('visibilitychange', () => kijkNu());
addEventListener('online', () => kijkNu());
/** Icoon van de ring met een stipje: groen is verbonden, rood niet. Zonder stipje heb je nog geen ring gekoppeld. */
export const ringKnop = () => `<button class="icon ringknop" id="ring-stand">${icon('ring')}</button>`;
/** Houdt de stip bij zolang Start in beeld is. `terug` gaat naar Start. */
export function volgRing(terug) {
  clearTimeout(klok);
  kijkNu = () => {};
  const knop = $('#ring-stand');
  if (!knop) return;
  const toon = stand => {
    knop.dataset.stand = stand;
    knop.setAttribute('aria-label', STAND[stand]);
  };
  const kijk = async () => {
    clearTimeout(klok);
    if (document.hidden || !knop.isConnected) return; // terug in beeld kijkt hij meteen weer
    const deze = ++ronde;
    const er = await vindRing(GEDULD).then(
      () => true,
      () => false,
    );
    if (deze !== ronde || !knop.isConnected) return;
    toon(er ? 'er' : 'weg');
    klok = setTimeout(kijk, KIJK);
  };
  knop.onclick = () => toonRing(terug);
  toon(set.ringBekend ? 'zoekt' : set.input === 'ring' ? 'weg' : 'geen');
  // Nog nooit verbonden: vraag dan niet uit zichzelf om toestemming voor het netwerk.
  if (!set.ringBekend) return;
  kijkNu = kijk;
  kijk();
}

/* ---------- de pagina ---------- */

const OPNIEUW = 3000; // zo vaak kijkt de pagina of de ring er is
const ZOEK_EVEN = 1200; // na een tik op Zoek opnieuw draait het licht minstens zo lang
const TRAAG = 1000; // antwoordt hij later dan dit, dan is de verbinding traag
// Op je eigen computer vindt Tops ook training/nep-ring.mjs.
const PROEF = location.hostname === 'localhost' ? ['http://localhost:8090'] : [];

const lijst = tips => `<ul class="tips">${tips.map(tip => `<li>${tip}</li>`).join('')}</ul>`;

/** Nog geen Halo: in drie stappen koppelen, of zoeken op de wifi als hij al is ingesteld. */
const nieuwHtml = () =>
  kanBluetooth()
    ? `<h2>${t`Koppel je Halo`}</h2>
  <ol class="tips">
    <li>${t`Zet Halo aan. Zijn lampje knippert langzaam.`}</li>
    <li>${t`Tik op Zoek Halo en kies Tops Halo.`}</li>
    <li>${t`Kies je wifi en vul het wachtwoord in.`}</li>
  </ol>
  <button class="btn" id="r-zoek">${t`Zoek Halo`}</button>
  <button class="row" id="r-wifi"><span>${t`Halo is al ingesteld`}<small>${t`Zoek hem op je wifi`}</small></span>${icon('chev')}</button>`
    : `<h2>${t`Koppel je Halo`}</h2>
  <p class="stap">${t`Halo instellen kan met Chrome op een Android-telefoon. Is dat al gedaan? Dan vindt Tops hem op je wifi.`}</p>
  <button class="btn" id="r-wifi">${t`Zoek op je wifi`}</button>`;
const bekendHtml = () => `<dl class="halostand" id="r-info"></dl>
    <div id="r-hulp" role="status"></div>
    <button class="btn" id="r-opnieuw" hidden>${t`Zoek opnieuw`}</button>
    <label class="row"><span>${t`Tellen met Halo`}<small>${t`Uit is zelf invoeren`}</small></span>
      <input type="checkbox" class="switch" role="switch" id="r-tel" ${set.input === 'ring' ? 'checked' : ''}></label>
    ${kanBluetooth() ? `<button class="row" id="r-anders"><span>${t`Andere wifi`}<small>${t`Halo opnieuw instellen`}</small></span>${icon('chev')}</button>` : ''}
    <button class="row" id="r-los"><span>${t`Halo loskoppelen`}</span>${icon('chev')}</button>`;

/** De ring met zijn licht: een boog die rondloopt bij zoeken, per stap verder vult en groen sluit als hij verbonden is. */
const haloHtml = () => `<div class="halo">
    <svg class="licht" viewBox="-500 -500 1000 1000" aria-hidden="true">
      <circle class="gloed" r="412" pathLength="100"/>
      <circle class="strip" r="394" pathLength="100"/>
    </svg>
    <img src="img/ring.webp" width="901" height="967" alt="${t`Een witte ring met camera, powerbank en poten`}">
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
      <section class="paneel" aria-label="${t`Instellingen van Tops Halo`}">
        <div id="r-inhoud">${bekend ? bekendHtml() : nieuwHtml()}</div>
      </section>
    </div>
    ${bekend && halo().camera !== false ? `<footer class="go"><button class="btn" id="r-kijk" aria-pressed="false" disabled>${t`Kijk mee`}</button></footer>` : ''}
  </main>`;
  const pagina = $('.ringpagina');
  kort(pagina, stand ? 'verder' : 'in');
  if (!bekend) {
    meld(t`Nog niet gekoppeld`, 'geen');
    if ($('#r-zoek')) $('#r-zoek').onclick = () => stelIn(pagina, terug);
    $('#r-wifi').onclick = () => zoekOpWifi(pagina, terug);
    return;
  }
  toonStand(stand || 'zoekt');
  $('#r-tel').onchange = e => {
    set.input = e.target.checked ? 'ring' : 'manual';
    save();
  };
  if ($('#r-anders')) $('#r-anders').onclick = () => legKnopUit(pagina, terug);
  $('#r-opnieuw').onclick = () => zoekOpnieuw(pagina);
  $('#r-los').onclick = () => vraagLos(terug);
  if ($('#r-kijk')) $('#r-kijk').onclick = () => zetKijken(!kijkt());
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

/** Hulp als er iets niet lukt: een kop, wat je kunt doen en een knop om het nog eens te proberen. */
function toonHulp(terug, { message, tips }, tekst, doe) {
  toonStap(
    `<h2>${message}</h2>
    ${lijst(tips)}
    <button class="btn" id="r-nog">${tekst}</button>
    <button class="btn quiet" id="r-stop">${t`Annuleer`}</button>`,
    t`Geen Halo gevonden`,
    'fout',
  );
  $('#r-nog').onclick = doe;
  $('#r-stop').onclick = () => keerTerug(() => toonRing(terug));
}
/** Waarom Halo op je wifi niet antwoordt, en wat je dan kunt doen. */
function geenContact(fout) {
  const message = t`Geen contact met Halo`;
  if (!navigator.onLine) return { message, tips: [t`Je telefoon heeft geen wifi. Zet die eerst aan.`] };
  if (fout.message !== GEEN_ANTWOORD) return { message, tips: [t(fout.message)] };
  const { wifi } = halo();
  return {
    message,
    tips: [
      t`Staat Halo aan?`,
      wifi ? t`Zit je telefoon op de wifi ${esc(wifi)}?` : t`Zit je telefoon op dezelfde wifi als Halo?`,
      t`Net aangezet? Wacht een halve minuut.`,
    ],
  };
}

/** Wanneer Halo er het laatst was: een tijd, of een datum als dat niet vandaag was. */
function laatstGezien() {
  const { gezien } = halo();
  if (!gezien) return '–';
  const dag = new Date(gezien);
  const vandaag = dag.toDateString() === new Date().toDateString();
  return vandaag
    ? dag.toLocaleTimeString(LAND, { hour: '2-digit', minute: '2-digit' })
    : dag.toLocaleDateString(LAND, { day: 'numeric', month: 'short' });
}
/** De stand van Halo in een paar woorden: de verbinding, zijn wifi, en de camera of wanneer hij er het laatst was. */
function infoHtml(stand, traag) {
  const { wifi, camera } = halo();
  const verbinding = { er: traag ? t`Traag` : t`Goed`, weg: t`Geen` }[stand] || t`Zoeken…`;
  const vakken = [[t`Verbinding`, verbinding, stand]];
  if (wifi) vakken.push([t`Wifi`, esc(wifi)]);
  if (stand === 'weg') vakken.push([t`Laatst gezien`, laatstGezien()]);
  else vakken.push([t`Camera`, camera == null ? '–' : camera ? t`Gereed` : t`Nog niet`]);
  return vakken.map(([naam, waarde, kleur = '']) => `<div><dt>${naam}</dt><dd data-stand="${kleur}">${waarde}</dd></div>`).join('');
}
/** Laat zien hoe het met Halo gaat. `fout` is waarom hij niet antwoordt, `traag` of hij daar lang over deed. */
function toonStand(stand, { fout, traag = false } = {}) {
  const vak = $('#r-info');
  if (!vak) return; // er staat nu een stap van het koppelen
  meld(STAND[stand], stand);
  const info = infoHtml(stand, traag);
  const hulp = fout ? lijst([...geenContact(fout).tips, t`Tops blijft zoeken.`]) : '';
  if (vak.laatst !== info + hulp) {
    vak.laatst = info + hulp;
    groeiMee($('.paneel'), () => {
      vak.innerHTML = info;
      $('#r-hulp').innerHTML = hulp;
      $('#r-opnieuw').hidden = stand !== 'weg';
    });
  }
  $('#r-opnieuw').disabled = false;
  const { camera } = halo();
  if ($('#r-kijk')) {
    $('#r-kijk').disabled = stand !== 'er';
    $('#r-kijk').parentElement.hidden = camera === false;
  }
  if (camera === false) {
    $('#r-tel').disabled = true;
    $('#r-tel').checked = false;
    $('small', $('#r-tel').parentElement).textContent = t`Deze Halo heeft nog geen camera`;
  }
}
const kijkt = () => $('#r-kijk')?.getAttribute('aria-pressed') === 'true';
function zetKijken(aan) {
  if (!$('#r-kijk')) return;
  $('#r-kijk').setAttribute('aria-pressed', aan);
  $('#r-kijk').textContent = aan ? t`Stop met kijken` : t`Kijk mee`;
}

const KIES_TOESTAAN = () => t`Vraagt je telefoon of Tops op je netwerk mag kijken? Kies dan Toestaan.`;

/** Zoekt een Halo die al op de wifi zit. */
async function zoekOpWifi(pagina, terug) {
  pagina.classList.add('instellen');
  toonStap(`<p class="stap">${KIES_TOESTAAN()}</p>`, STAND.zoekt, 'zoekt');
  let fout;
  for (const adres of new Set([set.ring, RING, ...PROEF])) {
    const status = await zoekRing(adres).catch(e => {
      fout ??= e;
    });
    if (!pagina.isConnected) return;
    if (!status) continue;
    onthoud(adres, status);
    return toonRing(terug, 'er');
  }
  toonHulp(terug, geenContact(fout), t`Zoek opnieuw`, () => zoekOpWifi(pagina, terug));
}

/** Een Halo die al een wifi kent, is pas via bluetooth te vinden als hij die eerst vergeet. */
function legKnopUit(pagina, terug) {
  zetKijken(false);
  pagina.classList.add('instellen');
  toonStap(
    `<h2>${t`Maak Halo klaar`}</h2>
    <ol class="tips">
      <li>${t`Houd de knop op Halo drie seconden in.`}</li>
      <li>${t`Wacht tot zijn lampje langzaam knippert.`}</li>
    </ol>
    <button class="btn" id="r-zoek">${t`Zoek Halo`}</button>
    <button class="btn quiet" id="r-stop">${t`Annuleer`}</button>`,
    t`Andere wifi`,
    'geen',
  );
  $('#r-zoek').onclick = () => stelIn(pagina, terug);
  $('#r-stop').onclick = () => keerTerug(() => toonRing(terug));
}

/** Zet Halo met bluetooth op de wifi, en wacht tot hij daar antwoordt. */
async function stelIn(pagina, terug) {
  // Is de pagina al weg, dan hoeft er niets meer in beeld.
  const stap = (...wat) => pagina.isConnected && toonStap(...wat);
  const zeg = (...wat) => pagina.isConnected && meld(...wat);
  pagina.classList.add('instellen');
  try {
    const { ip, naam } = await zetHaloOpWifi($('#r-inhoud'), stap, zeg);
    if (!pagina.isConnected) return;
    const uitleg = t`Halo start opnieuw op en gaat naar ${esc(naam)}. Dat duurt ongeveer tien tellen.`;
    toonStap(`<p class="stap">${uitleg}</p><p class="stap">${KIES_TOESTAAN()}</p>`, t`Bijna klaar…`, 'zoekt');
    const adres = ip ? ringAdres(ip) : RING;
    const status = await wachtOpHalo(adres, pagina);
    if (!pagina.isConnected) return;
    halo().wifi = naam;
    onthoud(adres, status);
    toonRing(terug, status ? 'er' : 'zoekt');
  } catch (e) {
    if (!pagina.isConnected) return;
    const fout = e.tips ? e : haloWeg();
    toonHulp(terug, fout, t`Zoek opnieuw`, () => stelIn(pagina, terug));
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

function vraagLos(terug) {
  vraag({
    titel: t`Halo loskoppelen?`,
    uitleg: t`Je telt je pijlen dan weer zelf. Je kunt Halo later opnieuw koppelen.`,
    nee: t`Behoud`,
    ja: t`Koppel los`,
    doen: async () => {
      set.ringBekend = false;
      if (set.input === 'ring') set.input = 'manual';
      set.ring = RING;
      delete db.calib.ring;
      delete db.halo;
      save();
    },
    klaar: () => toonRing(terug),
  });
}

let volger = 0; // telt op bij elke keer opnieuw beginnen, zodat een oude zoektocht stopt

/** Begint meteen opnieuw met zoeken. De tips blijven zolang staan, zodat het vlak niet verspringt. */
async function zoekOpnieuw(pagina) {
  const deze = ++volger;
  const vak = $('#r-info');
  $('#r-opnieuw').disabled = true;
  vak.innerHTML = infoHtml('zoekt');
  vak.laatst = null;
  meld(STAND.zoekt, 'zoekt');
  await wacht(ZOEK_EVEN);
  if (deze === volger) volgPagina(pagina);
}
/** Houdt de verbinding bij zolang de pagina open is, en laat het beeld zien als je meekijkt. */
async function volgPagina(pagina) {
  const deze = ++volger;
  const actief = () => pagina.isConnected && deze === volger;
  while (actief()) {
    if (!document.hidden) {
      try {
        const begin = performance.now();
        await vindRing();
        if (!actief()) return;
        toonStand('er', { traag: performance.now() - begin > TRAAG });
        if (kijkt()) await kijkMee(pagina);
      } catch (e) {
        if (!actief()) return;
        toonStand('weg', { fout: e });
        zetKijken(false);
      }
    }
    // Wacht even, maar begin meteen als je op Kijk mee tikt.
    const tot = performance.now() + OPNIEUW;
    while (actief() && performance.now() < tot && !kijkt()) await wacht(100);
  }
}
/** Het beeld van de camera op de plek van de render. Klaar als je stopt of de pagina verlaat. */
async function kijkMee(pagina) {
  const camera = new RingCamera(set.ring);
  const { canvas } = camera;
  const plek = $('#r-beeld');
  const bezig = () => pagina.isConnected && kijkt();
  meld(t`Beeld ophalen…`, 'zoekt');
  try {
    await camera.start();
    if (!bezig()) return;
    toonStand('er');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', t`Wat de camera van Tops Halo ziet`);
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
