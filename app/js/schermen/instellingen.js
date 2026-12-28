// Instellingen, reservekopie en alles wissen.
import { db, save, set, wisAlles, zetTerug } from '../opslag.js';
import { logUit } from '../account/account.js';
import { Cam } from '../herkenning/camera.js';
import { $, app, bar, bijFormaat, dialog, esc, header, onSeg, rij, seg, theme, toast } from '../onderdelen/scherm.js';
import { kort } from '../onderdelen/beweging.js';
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

/** Een rij die een ander scherm of venster opent. */
const doorRij = (kenmerk, naam, uitleg) =>
  `<button class="row" ${kenmerk}><span>${naam}<small>${uitleg}</small></span>${icon('chev')}</button>`;
/** Een rij die je aan of uit zet. De hele rij is het label. */
const schakelRij = (id, naam, uitleg) =>
  `<label class="row"><span>${naam}<small>${uitleg}</small></span>
    <input type="checkbox" class="switch" role="switch" id="${id}" ${set[id] ? 'checked' : ''}></label>`;

/** Rijen die bij elkaar horen, met een kopje erboven. */
const groep = (naam, ...rijen) =>
  `<section><h2>${naam}</h2><div class="vlak">${rijen.join('')}</div></section>`;

export function toonInstellingen() {
  verlaatPotje();
  bar('start');
  bijFormaat(null);
  app.innerHTML = `<main class="view inst">
    <div class="field vilt kop"><div class="stralen"></div>${header('Instellingen', toonStart)}</div>
    <div class="scroll"><div class="pad">
      ${groep(
        'Jij',
        doorRij('id="to-acc"', 'Account', accountRegel()),
        doorRij('id="to-spelers"', 'Spelers', 'Aanpassen of verwijderen'),
      )}
      ${groep(
        'Tellen',
        doorRij('id="c-ring"', 'Tops Halo', set.ringBekend ? 'Beeld en verbinding' : 'Ring met camera om je bord'),
        doorRij('id="c-cal"', 'Bord uitlijnen', db.calib.camera ? 'Bord is ingesteld' : 'Voor tellen met de camera'),
        schakelRij('auto', 'Automatisch door', 'Na drie pijlen naar de volgende'),
      )}
      ${groep(
        'Geluid en scherm',
        `<div class="row onder-elkaar"><span>Geluid<small id="stem" hidden></small></span>${seg('geluid', GELUID, set.geluid, 'Geluid')}</div>`,
        schakelRij('vibrate', 'Trillen', 'Als een pijl is geteld'),
        rij('Weergave', seg('theme', WEERGAVEN, set.theme, 'Weergave')),
        schakelRij('awake', 'Scherm aan houden', 'Tijdens een potje'),
      )}
      ${groep(
        'App',
        doorRij('id="d-open"', 'Gegevens', 'Kopie bewaren of alles wissen'),
        installed() ? '' : doorRij('data-install', 'Installeren', 'Zet Tops op je beginscherm'),
      )}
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
    theme();
    bar('start');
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
