// Tops Halo op je wifi zetten: Halo zoeken via bluetooth, je wifi kiezen en het wachtwoord geven.
import { HaloBluetooth } from '../onderdelen/halo-bluetooth.js';
import { $, $$, esc } from '../onderdelen/scherm.js';
import { beweeg } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';

/**
 * Loopt de stappen langs. `toon(html, titel, licht, terug)` zet een stap neer, `meld(titel, licht)` verandert alleen de ring.
 * Geeft het ip-adres van Halo en de naam van de wifi, of een fout met uitleg.
 */
export async function zetHaloOpWifi(vak, toon, meld) {
  const halo = new HaloBluetooth();
  await halo.zoek();
  try {
    toon('<p class="stap">Houd je telefoon dicht bij Halo.</p>', 'Verbinden…', 'zoekt');
    await halo.verbind();
    let netten = null;
    let terug = false;
    for (;;) {
      if (!netten) {
        toon('<p class="stap">Halo kijkt welke wifi er in de buurt is.</p>', 'Wifi zoeken…', 'zoekt', terug);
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
    halo.sluit();
  }
}

/** Geeft de gekozen naam, of leeg om opnieuw te zoeken. */
function kiesWifi(vak, toon, netten, terug) {
  const rij = (naam, i) =>
    `<li><button class="row" data-net="${i}">${icon('wifi')}<span>${esc(naam)}</span>${icon('chev')}</button></li>`;
  const lijst = netten.length
    ? `<ul>${netten.map(rij).join('')}</ul>`
    : '<p class="stap">Halo ziet geen wifi. Zet hem dichter bij je router.</p>';
  toon(
    `<h2>Kies je wifi</h2>
    ${lijst}
    <button class="btn quiet" id="w-opnieuw">Zoek opnieuw</button>`,
    'Halo gevonden',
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
  const html = `<form id="w-form">
    <label for="w-code">Wachtwoord van ${esc(naam)}</label>
    <input type="password" id="w-code" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="63">
    <label class="row"><span>Toon wachtwoord</span><input type="checkbox" class="switch" role="switch" id="w-toon"></label>
    <p class="fout" id="w-fout" role="alert" hidden></p>
    <button class="btn" id="w-ok">Verbind</button>
    <button type="button" class="btn quiet" id="w-ander">Andere wifi</button>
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
      meld('Verbinden…', 'zoekt');
      for (const knop of knoppen) knop.disabled = true;
      try {
        klaar(await probeer(code.value));
      } catch (er) {
        if (er.name !== 'Error') return mis(Error('Halo reageert niet meer. Zoek hem opnieuw.'));
        fout.textContent = er.message;
        fout.hidden = false;
        meld(naam, 'fout');
        beweeg(code, [{}, { translate: '-8px 0' }, { translate: '7px 0' }, { translate: '-4px 0' }, {}], 380);
        for (const knop of knoppen) knop.disabled = false;
      }
    };
  });
}
