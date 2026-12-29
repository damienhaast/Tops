// De camera in de ring om het bord: een ESP32-S3 op het eigen wifi die foto's geeft.
// Hij kent GET /status (JSON met naam, versie, breedte en hoogte) en GET /foto.jpg (het nieuwste beeld).

export const RING = 'http://tops-ring.local';
const GEDULD = 6000; // zo lang mag een antwoord duren
const LOS = 2500; // zo lang zonder beeld is de verbinding weg
const RUST = 50; // even ademen tussen twee beelden
const LOKAAL_VANAF = 142; // vanaf deze Chrome mag een https-pagina bij een apparaat op het eigen wifi

export const GEEN_ANTWOORD = 'Tops Halo antwoordt niet. Staat hij aan en zit dit toestel op dezelfde wifi?';

const wacht = ms => new Promise(klaar => setTimeout(klaar, ms));

/** Maakt van wat er is ingetypt een net adres, zoals 'http://192.168.1.20'. Geeft een fout als dat niet kan. */
export function ringAdres(tekst) {
  const heel = /^https?:\/\//i.test(tekst.trim()) ? tekst.trim() : `http://${tekst.trim()}`;
  try {
    const { origin, hostname } = new URL(heel);
    if (!hostname) throw Error();
    return origin;
  } catch {
    throw Error('Dit adres klopt niet');
  }
}

/** Waar het adres staat. Chrome wil dat weten, en vraagt dan zelf of het mag. */
const ruimte = adres => (/^(localhost|127\.[\d.]+|\[::1\])$/.test(new URL(adres).hostname) ? 'loopback' : 'local');

async function vraag(adres, pad, stop, geduld = GEDULD) {
  const signalen = [AbortSignal.timeout(geduld), ...(stop ? [stop] : [])];
  const r = await fetch(adres + pad, {
    cache: 'no-store',
    credentials: 'omit',
    targetAddressSpace: ruimte(adres),
    signal: AbortSignal.any(signalen),
  });
  if (!r.ok) throw Error(`ring ${r.status}`);
  return r;
}

/** Waarom het niet lukt, in woorden waar je iets aan hebt. */
async function reden(adres) {
  const merken = navigator.userAgentData?.brands || [];
  const chrome = +merken.find(m => m.brand === 'Chromium')?.version || 0;
  if (location.protocol === 'https:' && adres.startsWith('http:') && chrome < LOKAAL_VANAF)
    return 'Deze browser kan niet met Tops Halo praten. Open Tops in een nieuwe Chrome.';
  for (const name of ['local-network', 'local-network-access']) {
    const recht = await navigator.permissions?.query({ name }).catch(() => null);
    if (recht?.state === 'denied')
      return 'Tops mag niet op je wifi kijken. Sta Lokaal netwerk toe bij de instellingen van deze site.';
  }
  return GEEN_ANTWOORD;
}

/** Is daar een ring? Geeft zijn naam, versie en beeldmaat. Een bordje zonder camera zegt `camera: false`. */
export async function zoekRing(adres, geduld) {
  const status = await vraag(adres, '/status', null, geduld)
    .then(r => r.json())
    .catch(() => null);
  if (status?.camera === false || (status?.breedte > 0 && status.hoogte > 0)) return status;
  throw Error(await reden(adres));
}

/** Haalt steeds het nieuwste beeld op en zet het op `canvas`. */
export class RingCamera {
  constructor(adres) {
    this.adres = adres;
    this.canvas = document.createElement('canvas');
    this.beeld = 0; // telt op bij elk nieuw beeld
    this.los = false; // is de verbinding weg?
    this.stop = new AbortController();
    this.bijBeeld = () => {};
    this.bijLos = () => {};
  }
  async start() {
    const { breedte, hoogte, camera } = await zoekRing(this.adres);
    if (camera === false) throw Error('Deze Tops Halo heeft nog geen camera.');
    this.canvas.width = breedte;
    this.canvas.height = hoogte;
    try {
      await this.haal();
    } catch {
      throw Error('Tops Halo geeft geen beeld. Zet hem uit en weer aan.');
    }
    this.volg();
  }
  sluit() {
    this.stop.abort();
  }
  async haal() {
    const r = await vraag(this.adres, '/foto.jpg', this.stop.signal);
    const foto = await createImageBitmap(await r.blob());
    const { canvas } = this;
    canvas.getContext('2d').drawImage(foto, 0, 0, canvas.width, canvas.height);
    foto.close();
    this.beeld++;
  }
  async volg() {
    const { signal } = this.stop;
    let goed = performance.now();
    while (!signal.aborted) {
      if (document.hidden) {
        await wacht(300);
        goed = performance.now();
        continue;
      }
      try {
        await this.haal();
        if (signal.aborted) return;
        goed = performance.now();
        this.zetLos(false);
        this.bijBeeld();
        await wacht(RUST);
      } catch {
        if (signal.aborted) return;
        if (performance.now() - goed > LOS) this.zetLos(true);
        await wacht(700);
      }
    }
  }
  zetLos(los) {
    if (los === this.los) return;
    this.los = los;
    this.bijLos();
  }
}
