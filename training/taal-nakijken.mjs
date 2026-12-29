// Kijkt of elke tekst in de app een Engelse vertaling heeft: node training/taal-nakijken.mjs
// Laat zien wat er mist in app/js/onderdelen/engels.js, en wat daar staat maar nergens meer wordt gebruikt.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const lees = pad => fs.readFileSync(path.join(ROOT, pad), 'utf8');
const sleutels = new Set();

/** Leest een tekst tussen ` en ` vanaf `i`. Een waarde wordt een nummer; staan daar ook teksten in, dan gaan die mee. */
function leesTekst(code, i) {
  let tekst = '';
  let nummer = 0;
  while (code[i] !== '`') {
    if (code.startsWith('${', i)) {
      tekst += `{${++nummer}}`;
      i = leesCode(code, i + 2, '}');
    } else tekst += code[i];
    i++;
  }
  return { tekst, eind: i };
}
/** Loopt door code tot `stop` en onthoudt elke t`...`. Geeft de plek van `stop`. */
function leesCode(code, i, stop) {
  for (; i < code.length && code[i] !== stop; i++) {
    const c = code[i];
    if (code.startsWith('//', i) && /\s/.test(code[i - 1] ?? ' ')) i = code.indexOf('\n', i);
    else if (code.startsWith('/*', i)) i = code.indexOf('*/', i) + 1;
    else if (c === '{') i = leesCode(code, i + 1, '}');
    else if (c === "'") i = eindVan(code, i);
    else if (c === '`') {
      const { tekst, eind } = leesTekst(code, i + 1);
      if (code[i - 1] === 't' && !/\w/.test(code[i - 2])) sleutels.add(tekst);
      i = eind;
    }
  }
  return i;
}
/** Het einde van een tekst tussen enkele aanhalingstekens. In een regex als /["']/ staat er geen einde op de regel. */
function eindVan(code, i) {
  const regel = code.slice(i + 1).match(/^(?:[^'\\\n]|\\.)*'/);
  return regel ? i + regel[0].length : i;
}

for (const pad of fs.readdirSync(path.join(ROOT, 'app/js'), { recursive: true })) {
  if (!pad.endsWith('.js') || /herkenning|engels|taal/.test(pad)) continue;
  leesCode(lees(path.join('app/js', pad)), 0, null);
}
/* Teksten die pas in beeld worden vertaald: meldingen van de server en de herkenning, en de namen van de spellen. */
const voegToe = (code, patroon) => {
  for (const [, tekst] of code.matchAll(patroon)) sleutels.add(tekst);
};
voegToe(lees('functions/api/[[pad]].js'), /nee\(\s*\d+,\s*'([^']+)'/g);
voegToe(lees('app/js/account/account.js'), /\|\| '([A-Z][^']+)'/g);
voegToe(lees('app/js/spel/regels.js'), /(?:name|title|text): '([^']+)'/g);
voegToe(lees('app/js/spel/bord.js'), /\? '(Mis)'/g);
voegToe(lees('app/js/herkenning/camera.js'), /(?:Error\(|return |\? |: )'([A-Z][^']+\.)'/g);
voegToe(lees('app/js/herkenning/ring.js'), /(?:Error\(|return |const \w+ = )'([A-Z][^']+)'/g);

const { ENGELS } = await import('../app/js/onderdelen/engels.js');
const ZELFDE = /^(501|X01|Cricket|Shanghai|Bob’s 27)$/;
const mist = [...sleutels].filter(tekst => !(tekst in ENGELS) && !ZELFDE.test(tekst));
const over = Object.keys(ENGELS).filter(tekst => !sleutels.has(tekst));
const waarden = tekst => (tekst.match(/\{\d\}/g) || []).sort().join();
const scheef = Object.keys(ENGELS).filter(tekst => waarden(tekst) !== waarden(ENGELS[tekst]));
for (const [kop, lijst] of [['Mist', mist], ['Niet meer gebruikt', over], ['Andere waarden', scheef]]) {
  if (lijst.length) console.log(`${kop}:\n${lijst.map(tekst => `  ${tekst}`).join('\n')}`);
}
console.log(`${sleutels.size} teksten, ${mist.length} zonder vertaling`);
process.exitCode = mist.length || scheef.length ? 1 : 0;
