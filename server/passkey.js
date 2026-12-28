// Controle van een passkey (WebAuthn) met alleen Web Crypto.
import { vanB64 } from '../app/js/account/gedeeld.js';

export const sha = async b =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', typeof b === 'string' ? new TextEncoder().encode(b) : b));
const gelijk = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const SOORTEN = {
  '-7': { name: 'ECDSA', namedCurve: 'P-256' },
  '-257': { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
};
const sleutel = (spki, alg) => crypto.subtle.importKey('spki', vanB64(spki), SOORTEN[alg], false, ['verify']);
/** Is dit een sleutel die later te controleren is? */
export const kanSleutel = async (spki, alg) =>
  !!SOORTEN[alg] &&
  sleutel(spki, alg).then(
    () => true,
    () => false,
  );

/** Leest clientData en authData, en kijkt of ze bij deze site horen. Geeft { challenge, teller } of null. */
export async function leesAntwoord({ clientData, authData }, type, url) {
  const c = JSON.parse(new TextDecoder().decode(vanB64(clientData)));
  const a = vanB64(authData);
  if (c.type !== type || c.origin !== url.origin || c.crossOrigin === true || typeof c.challenge !== 'string')
    return null;
  if (a.length < 37 || !gelijk(a.subarray(0, 32), await sha(url.hostname))) return null;
  if ((a[32] & 5) !== 5) return null; // aanwezig én herkend met vinger, gezicht of pincode
  return { challenge: c.challenge, teller: new DataView(a.buffer).getUint32(33) };
}
/** ECDSA-handtekeningen komen als DER binnen; Web Crypto wil r en s achter elkaar. */
function derNaarRauw(d) {
  const uit = new Uint8Array(64);
  let i = 2;
  if (d[0] !== 0x30 || d[1] !== d.length - 2) throw Error('der');
  for (const eind of [32, 64]) {
    if (d[i] !== 2) throw Error('der');
    let n = d[i + 1];
    let van = i + 2;
    i = van + n;
    while (n > 32 && d[van] === 0) {
      van++;
      n--;
    }
    if (n > 32 || i > d.length) throw Error('der');
    uit.set(d.subarray(van, van + n), eind - n);
  }
  return uit;
}
export async function klopt({ clientData, authData, handtekening }, { spki, alg }) {
  const a = vanB64(authData);
  const h = await sha(vanB64(clientData));
  const data = new Uint8Array(a.length + 32);
  data.set(a);
  data.set(h, a.length);
  const sig = vanB64(handtekening);
  const soort = alg === -7 ? { name: 'ECDSA', hash: 'SHA-256' } : SOORTEN[alg];
  return crypto.subtle.verify(soort, await sleutel(spki, alg), alg === -7 ? derNaarRauw(sig) : sig, data);
}
