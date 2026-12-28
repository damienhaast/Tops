// Haalt de stem van de caller op bij ElevenLabs en maakt er één bestand van voor de app: app/stem/caller.bin.
//   node training/stem-maken.mjs proef              één zin, om te zien of de sleutel en de stem werken
//   node training/stem-maken.mjs alles              alles wat nog mist; stopt hij halverwege, start hem dan gewoon opnieuw
//   node training/stem-maken.mjs opnieuw r26 h140   deze fragmenten nog een keer maken
//   node training/stem-maken.mjs lijst              laat de teksten zien, zonder iets op te halen
// Zet er `betaald` achter als je een betaald abonnement hebt. Die fragmenten mag je commercieel gebruiken en
// staan apart van de gratis fragmenten. Zonder `betaald` zet de app er elevenlabs.io bij, want dat moet dan.
// Het script vraagt om je API-sleutel en bewaart hem niet. Losse fragmenten staan in training/stem/ (niet in git).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.STEM_API || 'https://api.elevenlabs.io';
const STEM = 'tops caller';
const MODEL = 'eleven_v4';
const TEGELIJK = 2;
const BYTES_PER_SECONDE = 8000; // mp3 van 64 kbit/s

const [doe, ...rest] = process.argv.slice(2);
const betaald = rest.includes('betaald');
const gekozen = rest.filter(woord => woord !== 'betaald');
const MAP = path.join(ROOT, 'training/stem', betaald ? 'betaald' : 'gratis');
const UIT = path.join(process.env.STEM_UIT || path.join(ROOT, 'app/stem'), 'caller.bin');

/* ---------- teksten ---------- */

const KLEIN =
  ' one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TIENTAL = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function inWoorden(n) {
  if (n < 20) return KLEIN[n];
  if (n < 100) return TIENTAL[Math.floor(n / 10)] + (n % 10 ? `-${KLEIN[n % 10]}` : '');
  return `one hundred${n % 100 ? ` and ${inWoorden(n % 100)}` : ''}`;
}
const hoofdletter = tekst => tekst[0].toUpperCase() + tekst.slice(1);

/** Alle scores die je met drie pijlen kunt gooien. */
function mogelijkeScores() {
  const vakken = [0, 25, 50];
  for (let n = 1; n <= 20; n++) vakken.push(n, 2 * n, 3 * n);
  const scores = new Set();
  for (const a of vakken) for (const b of vakken) for (const c of vakken) scores.add(a + b + c);
  return scores;
}

/** Naam van het fragment en de tekst. `#2` is een andere versie van hetzelfde; js/onderdelen/caller.js wisselt ze af. */
function maakTeksten() {
  const teksten = {
    180: '[shouts] One hundred and eiiiiighty!',
    '180#2': '[shouts] One hundred and eiiiiiiighty!',
    '180#3': '[shouts] ONE HUNDRED AND EIIIIIGHTY!',
    match: '[shouts] Game shot, and the match!',
    'match#2': '[shouts] Game shot... and the match!',
    shot: '[shouts] Game shot!',
    'shot#2': '[shouts] GAME SHOT!',
    winner: '[shouts] And the winner is...',
    niks: '[flat] No score.',
    'niks#2': '[calm] No score.',
    bust: '[flat] Bust.',
    'bust#2': '[calm] Bust.',
    require: '[calm] You require...',
    'require#2': '[calm] You require...',
  };
  const scores = mogelijkeScores();
  for (let n = 1; n <= 170; n++) teksten[`r${n}`] = `[calm] ${hoofdletter(inWoorden(n))}.`;
  for (let n = 100; n < 180; n++) {
    if (scores.has(n)) teksten[`h${n}`] = `[${n < 140 ? 'loud' : 'shouts'}] ${hoofdletter(inWoorden(n))}!`;
  }
  return teksten;
}

/* ---------- ElevenLabs ---------- */

const wacht = ms => new Promise(klaar => setTimeout(klaar, ms));

/** Vraagt om de sleutel zonder hem te laten zien. */
function vraagSleutel() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY;
  // Op een eigen regel: readline wist de regel waarop je plakt.
  console.log('Plak je API-sleutel van ElevenLabs en druk op Enter. Je ziet hem niet.');
  return new Promise(klaar => {
    const vraag = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    vraag.question('', antwoord => {
      vraag.close();
      console.log(antwoord.trim() ? 'Sleutel ontvangen, even wachten.' : '');
      klaar(antwoord.trim());
    });
    vraag._writeToOutput = () => {};
  });
}

class Fout extends Error {}
function uitleg(status, tekst) {
  if (/quota|credit/i.test(tekst)) return 'Je credits zijn op. Wat klaar is, blijft bewaard; ga later verder met `alles`.';
  if (status === 401) return 'De sleutel klopt niet of mag dit niet. Maak een nieuwe met toegang tot Text to Speech en Voices.';
  if (status === 402 || status === 403) return 'Dit abonnement mag deze stem niet via een sleutel gebruiken.';
  return 'ElevenLabs gaf een fout.';
}
async function roep(sleutel, pad, inhoud) {
  for (let poging = 1; ; poging++) {
    const antwoord = await fetch(API + pad, {
      method: inhoud ? 'POST' : 'GET',
      headers: { 'xi-api-key': sleutel, 'content-type': 'application/json' },
      body: inhoud && JSON.stringify(inhoud),
      signal: AbortSignal.timeout(60000),
    });
    if (antwoord.ok) return antwoord;
    const tekst = (await antwoord.text()).slice(0, 300);
    const straksWeer = antwoord.status === 429 || antwoord.status >= 500;
    if (!straksWeer || poging === 5) throw new Fout(`${uitleg(antwoord.status, tekst)}\n(${antwoord.status}) ${tekst}`);
    await wacht(1500 * poging);
  }
}
async function zoekStem(sleutel) {
  const { voices } = await (await roep(sleutel, '/v2/voices?page_size=100')).json();
  const stem = voices.find(v => v.name.trim().toLowerCase() === STEM);
  if (!stem) throw new Fout(`Geen stem met de naam "Tops caller". Wel gevonden: ${voices.map(v => v.name).join(', ')}`);
  return stem.voice_id;
}
const isMp3 = data => data.length > 1000 && ((data[0] === 0xff && data[1] >= 0xe0) || data.toString('latin1', 0, 3) === 'ID3');

const bestand = naam => path.join(MAP, `${naam.replace('#', '_')}.mp3`);
async function maakFragment(sleutel, stem, naam, tekst) {
  const antwoord = await roep(sleutel, `/v1/text-to-speech/${stem}?output_format=mp3_44100_64`, {
    text: tekst,
    model_id: MODEL,
    voice_settings: { stability: 0.5, similarity_boost: 0.75 },
  });
  const data = Buffer.from(await antwoord.arrayBuffer());
  if (!isMp3(data)) throw new Fout(`Geen geluid gekregen voor ${naam}.`);
  fs.writeFileSync(bestand(naam), data);
}

/* ---------- controleren en inpakken ---------- */

const seconden = naam => fs.statSync(bestand(naam)).size / BYTES_PER_SECONDE;

/** Fragmenten die veel langer of korter zijn dan andere met evenveel letters. Daar gaat het lezen meestal mis. */
function verdacht(teksten, namen) {
  const letters = naam => teksten[naam].replace(/\[.*?\]|\W/g, '').length;
  const tempo = naam => seconden(naam) / (letters(naam) + 6);
  const midden = namen.map(tempo).sort((a, b) => a - b)[Math.floor(namen.length / 2)];
  return namen.filter(naam => tempo(naam) > midden * 1.9 || tempo(naam) < midden * 0.45);
}

/** Eén bestand: TOPS, de lengte van de lijst, de lijst als JSON en daarna alle fragmenten achter elkaar. */
function pakIn(namen) {
  const stukken = {};
  const delen = [];
  let plek = 0;
  for (const naam of namen) {
    const data = fs.readFileSync(bestand(naam));
    stukken[naam] = [plek, data.length];
    delen.push(data);
    plek += data.length;
  }
  const lijst = Buffer.from(JSON.stringify({ bron: betaald ? '' : 'elevenlabs.io', stukken }));
  const kop = Buffer.alloc(8);
  kop.write('TOPS');
  kop.writeUInt32LE(lijst.length, 4);
  fs.mkdirSync(path.dirname(UIT), { recursive: true });
  fs.writeFileSync(UIT, Buffer.concat([kop, lijst, ...delen]));
}

function maakLuisterpagina(teksten, namen, vreemd) {
  const volgorde = [...vreemd, ...namen.filter(naam => !vreemd.includes(naam))];
  const rij = naam => {
    const src = encodeURIComponent(path.basename(bestand(naam)));
    const let_op = vreemd.includes(naam) ? ' <em>luister goed: vreemde lengte</em>' : '';
    return `<li><b>${naam}</b> ${teksten[naam]}${let_op}<audio controls preload="none" src="${src}"></audio></li>`;
  };
  const stijl =
    'body{margin:0;padding:24px 16px;background:#1e130b;color:#f5ebd7;font:16px system-ui}main{max-width:560px;margin:auto}ul{padding:0;list-style:none}li{padding:12px 0;border-top:1px solid #573f2b}audio{display:block;width:100%;margin-top:6px}em{color:#ef8b22}';
  const pagina = path.join(MAP, 'luister.html');
  fs.writeFileSync(
    pagina,
    `<!DOCTYPE html><html lang="nl"><meta charset="utf-8"><title>Caller beluisteren</title><style>${stijl}</style><main><h1>Caller beluisteren</h1><ul>${volgorde.map(rij).join('')}</ul></main></html>`,
  );
  return pagina;
}

/* ---------- beginnen ---------- */

async function haalOp(teksten, namen) {
  const sleutel = await vraagSleutel();
  if (!sleutel) throw new Fout('Geen sleutel ingevuld.');
  const stem = await zoekStem(sleutel);
  const wachtrij = [...namen];
  let klaar = 0;
  let fout = null;
  const werk = async () => {
    while (wachtrij.length && !fout) {
      const naam = wachtrij.shift();
      try {
        await maakFragment(sleutel, stem, naam, teksten[naam]);
        klaar++;
        process.stdout.write(`\r${klaar} van ${namen.length} opgehaald `);
      } catch (e) {
        fout = e;
      }
    }
  };
  await Promise.all(Array.from({ length: TEGELIJK }, werk));
  process.stdout.write('\n');
  if (fout) throw fout;
}

async function begin() {
  const teksten = maakTeksten();
  const alle = Object.keys(teksten);
  const tekens = namen => namen.reduce((som, naam) => som + teksten[naam].length, 0);
  if (doe === 'lijst') {
    for (const naam of alle) console.log(`${naam}\t${teksten[naam]}`);
    return console.log(`${alle.length} fragmenten, ${tekens(alle)} tekens`);
  }
  if (!['proef', 'alles', 'opnieuw'].includes(doe)) return console.log('Kies: proef, alles, opnieuw of lijst.');
  const onbekend = gekozen.filter(naam => !teksten[naam]);
  if (onbekend.length) throw new Fout(`Dit ken ik niet: ${onbekend.join(', ')}. Kijk bij: lijst`);

  fs.mkdirSync(MAP, { recursive: true });
  const mist = alle.filter(naam => !fs.existsSync(bestand(naam)));
  const nodig = { proef: ['180'], alles: mist, opnieuw: gekozen }[doe];
  if (nodig.length) {
    console.log(`${nodig.length} fragmenten, ongeveer ${tekens(nodig)} credits.`);
    await haalOp(teksten, nodig);
  }
  if (doe === 'proef') return console.log(`Gelukt. Luister naar ${bestand('180')}`);

  const nogMist = alle.filter(naam => !fs.existsSync(bestand(naam)));
  if (nogMist.length) return console.log(`Er missen nog ${nogMist.length} fragmenten. Ga verder met: alles`);
  const vreemd = verdacht(teksten, alle);
  pakIn(alle);
  console.log(`Klaar: ${path.relative(ROOT, UIT)}, ${(fs.statSync(UIT).size / 1e6).toFixed(1)} MB.`);
  if (vreemd.length) console.log(`Luister vooral naar: ${vreemd.join(', ')}`);
  console.log(`Alles beluisteren: ${maakLuisterpagina(teksten, alle, vreemd)}`);
}

begin().catch(e => {
  console.error(e instanceof Fout ? e.message : e);
  process.exitCode = 1;
});
