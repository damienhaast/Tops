// De Engelse caller: opgenomen fragmenten uit stem/caller.bin, gemaakt met training/stem-maken.mjs.
// Dat bestand staat in een eigen cache, want het is groot en verandert bijna nooit.
const BESTAND = 'stem/caller.bin';
const CACHE = 'stem';
const PAUZE = 0.12; // seconden tussen twee stukken
const STIL = 0.012; // zachter dan dit is stilte aan de rand van een fragment
const STERKTE = 0.9;

let pak = null; // { bron, stukken, data }
let bezig = null;
let bronnen = []; // wat er nu klinkt
let beurt = 0; // telt op bij elke nieuwe zin, zodat een oude niet alsnog begint
const klaar = new Map(); // fragmenten die al zijn uitgepakt
const laatst = {}; // welke versie als laatste klonk

/** Leest het bestand, of geeft null als het geen caller is. Cloudflare stuurt bij een onbekend adres de startpagina. */
function lees(buffer) {
  if (buffer.byteLength < 8) return null;
  const tekst = (van, lengte) => new TextDecoder().decode(new Uint8Array(buffer, van, lengte));
  if (tekst(0, 4) !== 'TOPS') return null;
  const lengte = new DataView(buffer).getUint32(4, true);
  const { bron, stukken } = JSON.parse(tekst(8, lengte));
  return { bron, stukken, data: buffer.slice(8 + lengte) };
}
async function haalOp(cache, oud) {
  const antwoord = await fetch(BESTAND, { cache: 'no-cache' });
  if (!antwoord.ok) return null;
  if (oud && oud.headers.get('etag') && oud.headers.get('etag') === antwoord.headers.get('etag')) return null;
  const kopie = antwoord.clone();
  const nieuw = lees(await antwoord.arrayBuffer());
  if (nieuw) await cache?.put(BESTAND, kopie);
  return nieuw;
}
async function laad() {
  const cache = await globalThis.caches?.open(CACHE);
  const oud = await cache?.match(BESTAND);
  if (!oud) return haalOp(cache);
  haalOp(cache, oud).catch(() => {}); // een nieuwe stem klinkt vanaf de volgende keer openen
  return lees(await oud.arrayBuffer());
}
/** Zet de caller klaar. Geeft hem terug, of null als hij er (nog) niet is. */
export function laadCaller() {
  bezig ??= laad()
    .then(gevonden => (pak = gevonden))
    .catch(() => {
      bezig = null; // geen internet: later nog eens proberen
      return null;
    });
  return bezig;
}

const sleutel = naam => `naam-${naam.trim().toLowerCase()}`;
/** De naam van een speler als fragment. Er zijn nog geen namen opgenomen; dan is dit leeg en valt de naam weg. */
export const naamStuk = (naam, soort) => {
  const stuk = `${sleutel(naam)}-${soort}`;
  return pak?.stukken[stuk] ? [stuk] : [];
};
/** De score van een beurt: laag is rustig, vanaf 100 hard. */
export function scoreStuk(punten) {
  if (!punten) return 'niks';
  if (punten === 180) return '180';
  return punten < 100 ? `r${punten}` : `h${punten}`;
}

/** Kiest een versie van een stuk, en niet twee keer achter elkaar dezelfde. */
function versie(stuk) {
  const versies = Object.keys(pak.stukken).filter(naam => naam === stuk || naam.startsWith(`${stuk}#`));
  const anders = versies.filter(naam => naam !== laatst[stuk]);
  const keuze = anders.length ? anders : versies;
  laatst[stuk] = keuze[Math.floor(Math.random() * keuze.length)];
  return laatst[stuk];
}
async function pakUit(ac, naam) {
  if (klaar.has(naam)) return klaar.get(naam);
  const [plek, lengte] = pak.stukken[naam];
  const buffer = await ac.decodeAudioData(pak.data.slice(plek, plek + lengte));
  const golf = buffer.getChannelData(0);
  let begin = 0;
  let eind = golf.length - 1;
  while (begin < eind && Math.abs(golf[begin]) < STIL) begin++;
  while (eind > begin && Math.abs(golf[eind]) < STIL) eind--;
  const van = Math.max(0, begin / buffer.sampleRate - 0.02);
  const tot = Math.min(buffer.duration, eind / buffer.sampleRate + 0.08);
  const stuk = { buffer, van, duur: tot - van };
  klaar.set(naam, stuk);
  return stuk;
}

export function stilCaller() {
  beurt++;
  for (const bron of bronnen) {
    try {
      bron.stop();
    } catch {
      /* was al klaar */
    }
  }
  bronnen = [];
}
/** Zegt de stukken achter elkaar. Geeft false als dat niet kan; dan is er een andere stem nodig. */
export async function roepOm(ac, stukken) {
  if (!ac || !pak || !stukken?.length) return false;
  stilCaller();
  const nu = beurt;
  const bekend = stuk => pak.stukken[stuk];
  if (!stukken.every(bekend)) return false;
  try {
    const delen = await Promise.all(stukken.map(stuk => pakUit(ac, versie(stuk))));
    if (nu !== beurt) return true;
    let start = ac.currentTime + 0.03;
    for (const { buffer, van, duur } of delen) {
      const bron = ac.createBufferSource();
      const sterkte = ac.createGain();
      sterkte.gain.value = STERKTE;
      bron.buffer = buffer;
      bron.connect(sterkte).connect(ac.destination);
      bron.start(start, van, duur);
      bronnen.push(bron);
      start += duur + PAUZE;
    }
    return true;
  } catch {
    return false;
  }
}
