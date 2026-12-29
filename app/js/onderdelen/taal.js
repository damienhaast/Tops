// De taal van de app: die van het toestel. Nederlands staat in de code zelf, Engels in engels.js.
// Staat het toestel op een andere taal, dan is de app Engels.
import { ENGELS } from './engels.js';

const VERTALINGEN = { nl: {}, en: ENGELS };

const voorkeuren = () => (navigator.languages?.length ? navigator.languages : [navigator.language || 'en']);
const zonderLand = code => code.split('-')[0].toLowerCase();

const kies = () => voorkeuren().map(zonderLand).find(taal => taal in VERTALINGEN) || 'en';

export const TAAL = kies();
/** De taal met het land erbij, voor hoe je daar getallen en datums schrijft. */
export const LAND = voorkeuren().find(code => zonderLand(code) === TAAL) || 'en-GB';

document.documentElement.lang = TAAL;
// Zet je het toestel op een andere taal, dan gaat Tops mee. Tijdens een potje pas bij de volgende start.
addEventListener('languagechange', () => {
  if (kies() !== TAAL && !document.querySelector('.game')) location.reload();
});

/**
 * Vertaalt een Nederlandse tekst: t`Gooi ${getal}`, of t(tekst) als de tekst ergens anders vandaan komt.
 * In engels.js staat op de plek van elke waarde een nummer: 'Gooi {1}'. Zonder vertaling blijft het Nederlands.
 */
export function t(tekst, ...waarden) {
  const sleutel = typeof tekst === 'string' ? tekst : tekst.reduce((heel, stuk, i) => `${heel}{${i}}${stuk}`);
  const vertaald = VERTALINGEN[TAAL][sleutel] ?? sleutel;
  return vertaald.replace(/\{(\d)\}/g, (_, nummer) => waarden[nummer - 1]);
}
