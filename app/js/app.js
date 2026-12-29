// Begin van de app: thema, updates en het eerste scherm.
import { db } from './opslag.js';
import { MODES } from './spel/regels.js';
import { volgUpdates, volledigScherm } from './onderdelen/installeren.js';
import { opstart } from './onderdelen/opstart.js';
import { $, theme, toast } from './onderdelen/scherm.js';
import { t } from './onderdelen/taal.js';
import { volgAccount } from './account/account.js';
import { meldNu, volgOnline } from './account/online.js';
import { magDoor, toonUitnodiging, toonWelkom } from './schermen/account.js';
import { toonSpelers, ververs } from './schermen/spelers.js';
import { toonStart, ververStart } from './schermen/start.js';
import { toonStatistieken } from './schermen/statistieken.js';
import { toonUitdaging } from './schermen/uitdagen.js';

theme();
volgUpdates();
volledigScherm();
const spel = new URLSearchParams(location.search).get('spel');
if (MODES[spel]) db.setup.mode = spel; // snelkoppeling op het beginscherm
if (magDoor()) toonStart();
else toonWelkom();
opstart();

// Account: nieuwe koppelingen en uitslagen melden, behalve tijdens een potje.
document.addEventListener('account', ({ detail: d }) => {
  if ($('.game')) return;
  if (d.soort === 'gekoppeld') {
    toast(d.namen.length > 1 ? t`${d.namen.join(', ')} zijn gekoppeld` : t`${d.namen[0]} is gekoppeld`);
    if ($('.spelers') && !$('#sheet').open) toonSpelers();
    ververStart();
    meldNu();
  }
  if (d.soort === 'bewaard') {
    theme();
    if (d.vers && $('.home')) toonStart();
    else ververStart();
    if ($('.spelers') && !$('#sheet').open) toonSpelers();
    if (d.vers) toast(t`Je spelers en potjes zijn terug`);
  }
  if (d.soort === 'verstuurd' && $('.result'))
    toast(d.naar > 1 ? t`De uitslag staat ook op de andere telefoons` : t`De uitslag staat ook op de andere telefoon`);
  if (d.soort === 'uitslagen')
    toast(d.potjes.length > 1 ? t`${d.potjes.length} nieuwe uitslagen` : t`Er is een nieuwe uitslag`, t`Bekijk`, () => {
      if (!$('.game')) toonStatistieken();
    });
});
// Online: wie er is, en of iemand je uitdaagt.
document.addEventListener('online', ({ detail: { veranderd, uitdaging } }) => {
  if (veranderd) {
    ververStart();
    ververs();
  }
  toonUitdaging(uitdaging);
});
/** Een uitnodiging zit achter het hekje in de link, zodat de code niet in logboeken komt. */
function uitnodiging() {
  const code = /^#samen=([\w-]{16,40})$/.exec(location.hash)?.[1];
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search);
  toonUitnodiging(code, () => {
    if ($('.home')) toonStart();
  });
}
volgAccount();
volgOnline();
uitnodiging();
addEventListener('hashchange', uitnodiging);
