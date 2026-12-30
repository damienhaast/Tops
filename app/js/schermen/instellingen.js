// Instellingen, gegevens downloaden en importeren, en alles wissen.
import { db, leesKopie, save, set, wisAlles, zetTerug } from '../opslag.js';
import { logUit } from '../account/account.js';
import { Cam } from '../herkenning/camera.js';
import { $, app, bar, bijFormaat, dialog, esc, header, onSeg, seg, theme, toast } from '../onderdelen/scherm.js';
import { kort, vloei } from '../onderdelen/beweging.js';
import { laadCaller } from '../onderdelen/caller.js';
import { GELUID, klank, stil, zeg } from '../onderdelen/geluid.js';
import { installed, wireInstall } from '../onderdelen/installeren.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { t } from '../onderdelen/taal.js';
import { accountRegel, toonAccount } from './account.js';
import { toonCamera } from './camera-instellen.js';
import { verlaatPotje } from './potje.js';
import { toonRing } from './ring.js';
import { toonSpelers } from './spelers.js';
import { toonStart } from './start.js';

const WEERGAVEN = [
  ['auto', t`Toestel`],
  ['light', t`Licht`],
  ['dark', t`Donker`],
];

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
    <span>${db.account ? esc(db.account.naam) : t`Account`}<small>${accountUitleg()}</small></span>${icon('chev')}
  </button>`;
const accountUitleg = () => (db.account && !db.account.uit ? t`Je account` : accountRegel());

export function toonInstellingen() {
  verlaatPotje();
  bar();
  bijFormaat(null);
  app.innerHTML = `<main class="view inst">${header(t`Instellingen`, toonStart)}
    <div class="scroll"><div class="pad">
      ${accountHtml()}
      ${groep(
        t`Spelen`,
        deurTegel('id="to-spelers"', 'spelers', t`Spelers`, t`Naam en kleur`),
        schakelTegel('auto', t`Automatisch door`, t`Na drie pijlen`),
      )}
      ${groep(
        'Camera',
        deurTegel('id="c-ring"', 'ring', 'Tops Halo', set.ringBekend ? t`Beeld en verbinding` : t`Ring om je bord`),
        deurTegel('id="c-cal"', 'cam', t`Bord uitlijnen`, db.calib.camera ? t`Bord is ingesteld` : t`Camera van je telefoon`),
      )}
      ${groep(
        t`Geluid en scherm`,
        keuzeTegel('geluid', GELUID, t`Geluid`, '<small id="stem" hidden></small>'),
        keuzeTegel('theme', WEERGAVEN, t`Weergave`),
        schakelTegel('vibrate', t`Trillen`, t`Als een pijl is geteld`),
        schakelTegel('awake', t`Scherm aan`, t`Tijdens een potje`),
      )}
      ${groep(
        'App',
        deurTegel('id="d-open"', 'gegevens', t`Gegevens`, t`Bewaren of wissen`),
        installed() ? '' : deurTegel('data-install', 'installeer', t`Installeren`, t`Op je beginscherm`),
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
  regel.textContent = bron ? t`Stem: ${bron}` : '';
  regel.hidden = !bron;
}

function toonGegevens() {
  const waar = db.account
    ? t`Spelers, potjes en instellingen worden bij je account bewaard. Log je ergens anders in, dan komen ze terug.`
    : t`Spelers, potjes en instellingen staan alleen op dit toestel.`;
  dialog(`<h2 id="sheet-title">${t`Gegevens`}</h2>
    <p>${waar} ${t`Camerabeelden worden niet bewaard of verstuurd.`}</p>
    <div class="lijst">
      <button class="btn quiet" id="d-out">${t`Gegevens downloaden`}</button>
      <button class="btn quiet" id="d-in">${t`Gegevens importeren`}</button>
      <input type="file" id="d-bestand" accept=".json,application/json,text/plain" hidden>
      <button class="btn rood" id="d-wipe">${t`Wis alles`}</button>
    </div>`);
  $('#d-out').onclick = download;
  $('#d-in').onclick = () => $('#d-bestand').click();
  $('#d-bestand').onchange = e => {
    vraagImport(e.target.files[0]);
    e.target.value = ''; // hetzelfde bestand mag je nog eens kiezen
  };
  $('#d-wipe').onclick = vraagWissen;
}
/** Zet alles in een bestand bij je downloads. */
function download() {
  const link = document.createElement('a');
  const dag = new Date().toLocaleDateString('sv'); // jaar-maand-dag
  link.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
  link.download = `tops-${dag}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60e3);
}
/** Kijkt of het gekozen bestand van Tops is, en vraagt of het alles mag vervangen. */
async function vraagImport(bestand) {
  if (!bestand) return;
  let kopie;
  try {
    kopie = leesKopie(await bestand.text());
  } catch {
    toast(t`Dit is geen bestand met gegevens van Tops.`);
    return;
  }
  dialog(
    `<h2 id="sheet-title">${t`Gegevens importeren?`}</h2>
    <p>${t`In dit bestand: ${kopie.players.length} spelers en ${kopie.games.length} potjes.`} ${t`Dit vervangt alles wat nu op dit toestel staat.`}</p>
    <div class="stack">
      <button class="btn quiet" data-close>${t`Annuleer`}</button>
      <button class="btn" id="i-ja">${t`Importeer`}</button>
    </div>`,
    d => {
      $('#i-ja', d).onclick = () => {
        try {
          zetTerug(kopie);
        } catch {
          toast(t`Importeren is niet gelukt.`);
        }
      };
    },
  );
}
function vraagWissen() {
  dialog(
    `<h2 id="sheet-title">${t`Alles wissen?`}</h2>
    <p>${t`Spelers, potjes en instellingen verdwijnen van dit toestel.`} ${db.account ? t`Wat bij je account is bewaard, komt terug als je weer inlogt.` : t`Dit kun je niet terugdraaien.`}</p>
    <div class="stack">
      <button class="btn quiet" data-close>${t`Behoud`}</button>
      <button class="btn rood" id="w-yes">${t`Wis alles`}</button>
    </div>`,
    d => {
      $('#w-yes', d).onclick = async () => {
        if (db.account) await logUit().catch(() => {});
        wisAlles();
      };
    },
  );
}
