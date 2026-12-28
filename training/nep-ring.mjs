// Doet zich voor als de ring met camera (ESP32-S3), zodat je Tops kunt proberen zonder bordje.
//   node training/nep-ring.mjs [reeks of map] [beelden per seconde]
// De adressen zijn dezelfde als die van de echte ring: /status, /foto.jpg en /stroom.
// Enter gooit een pijl, na de derde wordt het bord leeg. Dat kan ook op http://localhost:8090.
// De foto's komen uit training/fotos (niet in git), of uit een eigen map met 0.jpg tot en met 3.jpg. Alleen deze computer kan erbij.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const POORT = Number(process.env.POORT) || 8090;
const MAG = /^(http:\/\/(localhost|127\.0\.0\.1)(:\d+)?|https:\/\/tops-d0q\.pages\.dev)$/;
const MAP = path.join(import.meta.dirname, 'fotos');
const reeks = process.argv[2] || '4-ultrawide-vaste-camera';
const perSeconde = Number(process.argv[3]) || 3; // zoveel haalt een ESP32 ongeveer over wifi

const fotos = [0, 1, 2, 3].map(i => fs.readFileSync(path.resolve(MAP, reeks, `${i}.jpg`)));
let nu = 0; // welke foto de camera ziet: 0 is leeg, daarna per foto een pijl erbij
let weg = false; // doen alsof de ring van de wifi is

const wacht = ms => new Promise(klaar => setTimeout(klaar, ms));
/** Wacht tot de camera een nieuw beeld heeft, net als de echte. */
const volgendBeeld = async () => {
  const duur = 1000 / perSeconde;
  await wacht(duur - (Date.now() % duur));
  return fotos[nu];
};
/** Breedte en hoogte uit de kop van een JPEG. */
function maat(jpeg) {
  let i = 2;
  while (jpeg[i] === 0xff) {
    const soort = jpeg[i + 1];
    if (soort >= 0xc0 && soort <= 0xc2) return { hoogte: jpeg.readUInt16BE(i + 5), breedte: jpeg.readUInt16BE(i + 7) };
    i += 2 + jpeg.readUInt16BE(i + 2);
  }
  throw Error('Dit is geen JPEG');
}
const vertel = () => console.log(nu ? `${nu} ${nu > 1 ? 'pijlen' : 'pijl'} in het bord` : 'Bord is leeg');

const DOEN = {
  gooi: () => (nu = (nu + 1) % fotos.length),
  leeg: () => (nu = 0),
  weg: () => (weg = true),
  terug: () => (weg = false),
};
const PAGINA = `<!DOCTYPE html><html lang="nl"><meta name="viewport" content="width=device-width"><title>Nep-ring</title>
<style>body{font:18px system-ui;margin:16px;background:#1d130c;color:#f6ecd9}img{width:100%;max-width:900px;display:block;margin-top:12px}
button{font:inherit;min-height:44px;padding:0 14px;margin:0 6px 6px 0}</style>
<h1>Nep-ring</h1>
<button data-d="gooi">Gooi pijl</button><button data-d="leeg">Bord leeg</button><button data-d="weg">Wifi weg</button><button data-d="terug">Wifi terug</button>
<img src="/stroom" alt="Wat de camera ziet">
<script>document.onclick = e => { const { d } = e.target.dataset; if (d) fetch('/nep/' + d, { method: 'POST' }); };</script></html>`;

async function antwoord(vraag, uit) {
  const { pathname } = new URL(vraag.url, 'http://ring');
  const doe = pathname.startsWith('/nep/') && DOEN[pathname.slice(5)];
  if (doe && vraag.method === 'POST') {
    // Alleen de eigen pagina en een script op deze computer mogen gooien.
    if (vraag.headers.origin && vraag.headers.origin !== `http://${vraag.headers.host}`) return uit.writeHead(403).end();
    doe();
    vertel();
    return uit.end();
  }
  if (pathname === '/') return uit.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGINA);
  if (weg) return vraag.socket.destroy();
  const { origin } = vraag.headers;
  uit.setHeader('Vary', 'Origin');
  uit.setHeader('Cache-Control', 'no-store');
  if (MAG.test(origin)) uit.setHeader('Access-Control-Allow-Origin', origin);
  if (pathname === '/status') {
    uit.setHeader('content-type', 'application/json');
    return uit.end(JSON.stringify({ naam: 'tops-ring', versie: 'nep-1', ...maat(fotos[0]) }));
  }
  if (pathname === '/foto.jpg') {
    const foto = await volgendBeeld();
    return uit.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': foto.length }).end(foto);
  }
  if (pathname === '/stroom') {
    uit.writeHead(200, { 'content-type': 'multipart/x-mixed-replace; boundary=beeld' });
    while (!uit.destroyed && !weg) {
      const foto = await volgendBeeld();
      uit.write(`--beeld\r\nContent-Type: image/jpeg\r\nContent-Length: ${foto.length}\r\n\r\n`);
      uit.write(foto);
      uit.write('\r\n');
    }
    return uit.destroy();
  }
  uit.writeHead(404).end();
}

const server = http.createServer(antwoord);
server.listen(POORT, '127.0.0.1', () => {
  console.log(`Nep-ring op http://localhost:${POORT}. Enter gooit een pijl.`);
  vertel();
});
readline.createInterface({ input: process.stdin }).on('line', () => {
  DOEN.gooi();
  vertel();
});
