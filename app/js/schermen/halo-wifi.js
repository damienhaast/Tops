// Tops Halo op je wifi zetten: Halo zoeken via bluetooth, je wifi kiezen en het wachtwoord geven.
import { HaloBluetooth } from '../onderdelen/halo-bluetooth.js';
import { $, $$, esc } from '../onderdelen/scherm.js';
import { vanaf } from '../onderdelen/beweging.js';
import { icon } from '../onderdelen/logo-iconen.js';

/** Loopt de stappen langs in `vak`. Geeft het ip-adres van Halo en de naam van de wifi, of een fout met uitleg. */
export async function zetHaloOpWifi(vak) {
  const halo = new HaloBluetooth();
  const toon = html => {
    vak.innerHTML = html;
    vanaf(vak, { opacity: 0, translate: '16px 0' }, 260);
  };
  const wacht = tekst => toon(`<p class="stap" role="status">${tekst}</p>`);
  await halo.zoek();
  try {
    wacht('Verbinden met Halo…');
    await halo.verbind();
    let netten = null;
    for (;;) {
      if (!netten) {
        wacht('Halo zoekt wifi…');
        netten = await halo.netten();
      }
      const naam = await kiesWifi(vak, toon, netten);
      if (!naam) {
        netten = null;
        continue;
      }
      const ip = await vraagWachtwoord(vak, toon, naam, wachtwoord => halo.zetOpWifi(naam, wachtwoord));
      if (ip != null) return { ip, naam };
    }
  } finally {
    halo.sluit();
  }
}

/** Geeft de gekozen naam, of leeg om opnieuw te zoeken. */
function kiesWifi(vak, toon, netten) {
  const rij = (naam, i) => `<li><button class="row" data-net="${i}"><span>${esc(naam)}</span>${icon('chev')}</button></li>`;
  toon(`<h2>Kies je wifi</h2>
    ${netten.length ? `<ul>${netten.map(rij).join('')}</ul>` : '<p>Halo ziet geen wifi. Zet hem dichter bij je router.</p>'}
    <button class="btn quiet" id="w-opnieuw">Zoek opnieuw</button>`);
  return new Promise(kies => {
    for (const knop of $$('[data-net]', vak)) knop.onclick = () => kies(netten[knop.dataset.net]);
    $('#w-opnieuw', vak).onclick = () => kies('');
  });
}

/** Vraagt het wachtwoord tot het klopt. Geeft wat `probeer` geeft, of null voor een andere wifi. */
function vraagWachtwoord(vak, toon, naam, probeer) {
  toon(`<form id="w-form">
    <label for="w-code">Wachtwoord van ${esc(naam)}</label>
    <input type="password" id="w-code" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="63">
    <label class="row"><span>Toon wachtwoord</span><input type="checkbox" class="switch" role="switch" id="w-toon"></label>
    <p class="fout" id="w-fout" role="alert" hidden></p>
    <button class="btn" id="w-ok">Verbind</button>
    <button type="button" class="btn quiet" id="w-ander">Andere wifi</button>
  </form>`);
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
      $('#w-ok', vak).textContent = 'Verbinden…';
      for (const knop of knoppen) knop.disabled = true;
      try {
        klaar(await probeer(code.value));
      } catch (er) {
        if (er.name !== 'Error') return mis(Error('Halo reageert niet meer. Zoek hem opnieuw.'));
        fout.textContent = er.message;
        fout.hidden = false;
        $('#w-ok', vak).textContent = 'Verbind';
        for (const knop of knoppen) knop.disabled = false;
      }
    };
  });
}
