// Tops Halo op je wifi zetten: Halo kiezen via bluetooth, je wifi kiezen en het wachtwoord geven.
import { HaloBluetooth, haloWeg } from '../onderdelen/halo-bluetooth.js';
import { $, $$, esc } from '../onderdelen/scherm.js';
import { beweeg } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';
import { t } from '../onderdelen/taal.js';

const stapNr = nr => `<p class="stapnr">${t`Stap ${nr} van 3`}</p>`;

/**
 * Loopt de stappen langs. `toon(html, titel, licht, terug)` zet een stap neer, `meld(titel, licht)` verandert alleen de ring.
 * Geeft het ip-adres van Halo en de naam van de wifi. Een fout heeft een kop en tips, zie halo-bluetooth.js.
 */
export async function zetHaloOpWifi(vak, toon, meld) {
  const halo = new HaloBluetooth();
  await halo.zoek();
  // Ga je weg van de pagina, dan laat de telefoon Halo los. Anders is hij daarna niet meer te vinden.
  const waak = setInterval(() => {
    if (vak.isConnected) return;
    clearInterval(waak);
    halo.sluit();
  }, 1000);
  try {
    toon(`${stapNr(1)}<p class="stap">${t`Houd je telefoon dicht bij Halo.`}</p>`, t`Verbinden…`, 'zoekt');
    await halo.verbind();
    let netten = null;
    let terug = false;
    for (;;) {
      if (!netten) {
        const uitleg = t`Halo kijkt welke wifi er in de buurt is.`;
        toon(`${stapNr(2)}<p class="stap">${uitleg}</p>`, t`Wifi zoeken…`, 'zoekt', terug);
        netten = await halo.netten();
        terug = false;
      }
      const naam = await kiesWifi(vak, toon, netten, terug);
      terug = true;
      if (!naam) {
        netten = null;
        continue;
      }
      const ip = await vraagWachtwoord(vak, toon, meld, naam, wachtwoord => halo.zetOpWifi(naam, wachtwoord));
      if (ip != null) return { ip, naam };
    }
  } finally {
    clearInterval(waak);
    halo.sluit();
  }
}

/** Geeft de gekozen naam, of leeg om opnieuw te zoeken. */
function kiesWifi(vak, toon, netten, terug) {
  const rij = (naam, i) =>
    `<li><button class="row" data-net="${i}">${icon('wifi')}<span>${esc(naam)}</span>${icon('chev')}</button></li>`;
  const lijst = netten.length
    ? `<ul>${netten.map(rij).join('')}</ul>`
    : `<p class="stap">${t`Halo ziet geen wifi. Zet hem dichter bij je router.`}</p>`;
  toon(
    `${stapNr(2)}
    <h2>${t`Kies de wifi van je telefoon`}</h2>
    ${lijst}
    <button class="btn quiet" id="w-opnieuw">${t`Zoek opnieuw`}</button>`,
    t`Halo gevonden`,
    'stap1',
    terug,
  );
  return new Promise(kies => {
    for (const knop of $$('[data-net]', vak)) knop.onclick = () => kies(netten[knop.dataset.net]);
    $('#w-opnieuw', vak).onclick = () => kies('');
  });
}

/** Vraagt het wachtwoord tot het klopt. Geeft wat `probeer` geeft, of null voor een andere wifi. */
function vraagWachtwoord(vak, toon, meld, naam, probeer) {
  const html = `${stapNr(3)}<form id="w-form">
    <label for="w-code">${t`Wachtwoord van ${esc(naam)}`}</label>
    <input type="password" id="w-code" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="63">
    <label class="row"><span>${t`Toon wachtwoord`}</span><input type="checkbox" class="switch" role="switch" id="w-toon"></label>
    <p class="fout" id="w-fout" role="alert" hidden></p>
    <button class="btn" id="w-ok">${t`Verbind`}</button>
    <button type="button" class="btn quiet" id="w-ander">${t`Andere wifi`}</button>
  </form>`;
  toon(html, naam, 'stap2');
  const code = $('#w-code', vak);
  const fout = $('#w-fout', vak);
  const knoppen = $$('button', vak);
  code.focus();
  $('#w-toon', vak).onchange = e => (code.type = e.target.checked ? 'text' : 'password');
  return new Promise((klaar, mis) => {
    $('#w-ander', vak).onclick = () => klaar(null);
    $('#w-form', vak).onsubmit = async e => {
      e.preventDefault();
      fout.hidden = true;
      meld(t`Verbinden…`, 'zoekt');
      for (const knop of knoppen) knop.disabled = true;
      try {
        klaar(await probeer(code.value));
      } catch (er) {
        if (er.name !== 'Error') return mis(haloWeg());
        fout.textContent = er.message;
        fout.hidden = false;
        meld(naam, 'fout');
        beweeg(code, [{}, { translate: '-8px 0' }, { translate: '7px 0' }, { translate: '-4px 0' }, {}], 380);
        for (const knop of knoppen) knop.disabled = false;
      }
    };
  });
}
