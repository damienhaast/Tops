// Instellingen, reservekopie en alles wissen.
import { db, save, set, wisAlles, zetTerug } from '../opslag.js';
import { logUit } from '../account/account.js';
import { Cam } from '../herkenning/camera.js';
import { $, app, bar, bijFormaat, dialog, esc, header, onSeg, seg, theme, toast } from '../onderdelen/scherm.js';
import { kort, vloei } from '../onderdelen/beweging.js';
import { laadCaller } from '../onderdelen/caller.js';
import { GELUID, klank, stil, zeg } from '../onderdelen/geluid.js';
import { installed, wireInstall } from '../onderdelen/installeren.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { accountRegel, toonAccount } from './account.js';
import { toonCamera } from './camera-instellen.js';
import { verlaatPotje } from './potje.js';
import { toonRing } from './ring.js';
import { toonSpelers } from './spelers.js';
import { toonStart } from './start.js';

const WEERGAVEN = [
  ['auto', 'Toestel'],
  ['light', 'Licht'],
  ['dark', 'Donker'],
];

export const VERSIE = 3; // het nummer dat je onderaan ziet; dat in sw.js staat hier los van

/** Een tegel die een ander scherm of venster opent. */
const deurTegel = (kenmerk, plaatje, naam, uitleg) =>
  `<button class="tegel" ${kenmerk}>${icon(plaatje)}<span>${naam}<small>${uitleg}</small></span></button>`;
/** Een tegel die je aan of uit zet. De hele tegel is het label. */
const schakelTegel = (id, naam, uitleg) =>
  `<label class="tegel"><input type="checkbox" class="switch" role="switch" id="${id}" ${set[id] ? 'checked' : ''}>
    <span>${naam}<small>${uitleg}</small></span></label>`;
/** Een brede tegel met een keuze uit drie. */
const keuzeTegel = (id, opties, naam, onder = '') =>
  `<div class="tegel breed"><span>${naam}${onder}</span>${seg(id, opties, set[id], naam)}</div>`;
/** Tegels die bij elkaar horen, met een kopje erboven. */
const groep = (naam, ...tegels) => `<section><h2>${naam}</h2><div class="tegels">${tegels.join('')}</div></section>`;

/** Bovenaan: jouw account, met de eerste letter van je naam. */
const accountHtml = () => `<button class="blok ik" id="to-acc">
    <b class="rond">${db.account ? esc([...db.account.naam][0].toUpperCase()) : icon('spelers')}</b>
    <span>${db.account ? esc(db.account.naam) : 'Account'}<small>${accountUitleg()}</small></span>${icon('chev')}
  </button>`;
const accountUitleg = () => (db.account && !db.account.uit ? 'Je account' : accountRegel());

export function toonInstellingen() {
  verlaatPotje();
  bar();
  bijFormaat(null);
  app.innerHTML = `<main class="view inst">${header('Instellingen', toonStart)}
    <div class="scroll"><div class="pad">
      ${accountHtml()}
      ${groep(
        'Spelen',
        deurTegel('id="to-spelers"', 'spelers', 'Spelers', 'Naam en kleur'),
        schakelTegel('auto', 'Automatisch door', 'Na drie pijlen'),
      )}
      ${groep(
        'Camera',
        deurTegel('id="c-ring"', 'ring', 'Tops Halo', set.ringBekend ? 'Beeld en verbinding' : 'Ring om je bord'),
        deurTegel('id="c-cal"', 'cam', 'Bord uitlijnen', db.calib.camera ? 'Bord is ingesteld' : 'Camera van je telefoon'),
      )}
      ${groep(
        'Geluid en scherm',
        keuzeTegel('geluid', GELUID, 'Geluid', '<small id="stem" hidden></small>'),
        keuzeTegel('theme', WEERGAVEN, 'Weergave'),
        schakelTegel('vibrate', 'Trillen', 'Als een pijl is geteld'),
        schakelTegel('awake', 'Scherm aan', 'Tijdens een potje'),
      )}
      ${groep(
        'App',
        deurTegel('id="d-open"', 'gegevens', 'Gegevens', 'Bewaren of wissen'),
        installed() ? '' : deurTegel('data-install', 'installeer', 'Installeren', 'Op je beginscherm'),
      )}
      <p class="versie">Tops versie ${VERSIE}</p>
    </div></div>
  </main>`;
  kort($('.inst'), 'in');
  $('#to-acc').onclick = () =>
    toonAccount(() => {
      if ($('.inst')) toonInstellingen();
    });
  $('#to-spelers').onclick = () => toonSpelers(toonInstellingen);
  $('#c-cal').onclick = () => {
    set.input = 'camera';
    save();
    toonCamera('camera', () => {
      Cam.stop();
      toonInstellingen();
    });
  };
  $('#c-ring').onclick = () => toonRing(toonInstellingen);
  for (const naam of ['auto', 'vibrate', 'awake']) {
    $(`#${naam}`).onchange = e => {
      set[naam] = e.target.checked;
      save();
    };
  }
  onSeg('geluid', stand => {
    set.geluid = stand;
    save();
    toonBron();
    laatHoren();
  });
  onSeg('theme', weergave => {
    set.theme = weergave;
    save();
    vloei(() => {
      theme();
      bar();
    });
  });
  $('#d-open').onclick = toonGegevens;
  wireInstall();
  toonBron();
}
/** Een voorbeeld van de gekozen stand. */
function laatHoren() {
  stil();
  klank('beurt');
  zeg('One hundred and eighty', 700, () => ['180']);
}
/** Bij gratis gemaakte fragmenten moet staan waar de stem vandaan komt. */
async function toonBron() {
  const bron = (await laadCaller())?.bron;
  const regel = $('#stem');
  if (!regel) return;
  regel.textContent = bron ? `Stem: ${bron}` : '';
  regel.hidden = !bron;
}

function toonGegevens() {
  const waar = db.account
    ? 'Spelers, potjes en instellingen staan op dit toestel. Uitslagen gaan ook naar gekoppelde spelers.'
    : 'Spelers, potjes en instellingen staan alleen op dit toestel.';
  dialog(`<h2 id="sheet-title">Gegevens</h2>
    <p>${waar} Camerabeelden worden niet bewaard of verstuurd.</p>
    <div class="lijst">
      <button class="btn quiet" id="d-out">Kopieer gegevens</button>
      <button class="btn quiet" id="d-in">Zet kopie terug</button>
      <button class="btn rood" id="d-wipe">Wis alles</button>
    </div>`);
  $('#d-out').onclick = kopieer;
  $('#d-in').onclick = vraagKopie;
  $('#d-wipe').onclick = vraagWissen;
}
async function kopieer() {
  const kopie = JSON.stringify(db);
  try {
    await navigator.clipboard.writeText(kopie);
    toast('Gekopieerd. Plak het in een notitie of mail aan jezelf.');
  } catch {
    dialog(`<h2 id="sheet-title">Reservekopie</h2>
      <textarea readonly aria-labelledby="sheet-title">${esc(kopie)}</textarea>
      <button class="btn" data-close>Sluit</button>`);
  }
}
function vraagKopie() {
  dialog(
    `<h2 id="sheet-title">Gegevens terugzetten</h2>
    <label for="d-t">Plak je reservekopie. Dit vervangt alles wat nu op dit toestel staat.</label>
    <textarea id="d-t"></textarea>
    <button class="btn" id="d-go">Zet terug</button>`,
    d => {
      $('#d-go', d).onclick = () => {
        try {
          zetTerug($('#d-t', d).value);
        } catch {
          toast('Dit is geen geldige reservekopie van Tops.');
        }
      };
    },
  );
}
function vraagWissen() {
  dialog(
    `<h2 id="sheet-title">Alles wissen?</h2>
    <p>Spelers, potjes en instellingen verdwijnen van dit toestel.${db.account ? ' Je account blijft bestaan.' : ''} Dit kun je niet terugdraaien.</p>
    <div class="stack">
      <button class="btn quiet" data-close>Behoud</button>
      <button class="btn rood" id="w-yes">Wis alles</button>
    </div>`,
    d => {
      $('#w-yes', d).onclick = async () => {
        if (db.account) await logUit().catch(() => {});
        wisAlles();
      };
    },
  );
}
