# Hoe Tops werkt

Tops is een installeerbare web-app (PWA) in gewone HTML, CSS en JavaScript, zonder build-stap. Paden hieronder gaan uit van de hoofdmap.

## Mappen

| Plek | Wat er staat |
| --- | --- |
| `app/` | De app. Alleen deze map staat online |
| `functions/` | De server voor accounts. Cloudflare zoekt hem onder deze naam |
| `server/` | De database en het controleren van passkeys |
| `docs/` | Deze uitleg en de plaatjes voor de README |
| `training/` | Netwerken trainen, meten, het bord tekenen en de stem ophalen. Niet nodig om de app te draaien |

In `app/`:

| Plek | Wat er staat |
| --- | --- |
| `index.html`, `style.css` | De pagina en de vormgeving |
| `js/app.js`, `js/opslag.js` | Begin van de app, en spelers, potjes en instellingen bewaren |
| `js/schermen/` | Eén bestand per scherm |
| `js/account/` | Inloggen, koppelen, uitslagen versturen en ophalen, QR-code. `gedeeld.js` gebruikt de server ook |
| `js/onderdelen/` | Wat schermen delen: knoppen, vensters, dartbord, iconen, animaties, geluid, taal, installeren |
| `js/spel/` | Maten van het bord, spelregels, uitgooiroutes en computertegenstander |
| `js/herkenning/` | Camera, ring, bord zoeken, pijlen volgen, netwerken en demo-bord |
| `sw.js` | Offline werken en updates |
| `stem/` | De fragmenten van de Engelse caller |
| `img/`, `icons/`, `fonts/` | Dartbord, vilt en stralen, app-iconen en lettertype |

Lettertype: Archivo, SIL Open Font License (`app/fonts/OFL.txt`).

## Taal

De app gebruikt de taal van het toestel: Nederlands of Engels. Staat het toestel op een andere taal, dan is hij Engels. De Nederlandse tekst staat in de code, binnen `t` uit `js/onderdelen/taal.js`; het Engels staat in `js/onderdelen/engels.js`. Controleer na een nieuwe of veranderde tekst of er niets ontbreekt:

```
node training/taal-nakijken.mjs
```

## Proberen en online zetten

Lokaal: `npx serve app`. Accounts werken dan niet, dus kies **Speel nu zonder account**.

Elke `git push` op `main` zet de nieuwe versie online via Cloudflare Pages. Build command leeg, output directory `app`. Verhoog bij elke wijziging `VERSIE` in `app/sw.js`, anders blijft de oude versie op de telefoon staan. De camera werkt alleen via https of `localhost`.

## Accounts en uitslagen delen

Je logt in met een passkey (vingerafdruk of schermvergrendeling). Nodig iemand één keer uit met een QR-code of link. Na elk potje krijgt iedereen die meespeelde en gekoppeld is de uitslag vanzelf, met de worpen erbij om terug te kijken. Een potje van meer dan 1500 worpen en beurten gaat zonder de worpen. Zonder internet wacht de uitslag op het toestel.

### Online spelen

Zet op Start een vriend met een groene stip aan, kies **Online** en daag hem uit. Hij moet Tops open hebben. Jullie gooien allebei op je eigen bord en zien elkaars pijlen na ongeveer een seconde. Valt het internet weg, dan gaan je pijlen mee zodra het terug is. Een potje kost ongeveer 70 verzoeken per minuut; gratis mag Cloudflare er 100.000 per dag doen, dus samen zo’n 24 uur spelen per dag. Staat Start of Spelers in beeld, dan kijkt Tops elke 5 seconden wie er online is: 12 verzoeken per minuut.

### De server

- De server is een Cloudflare Pages Function (`functions/api/`) met een D1-database (`server/schema.sql`). Binding: `DB`.
- Op de server staan namen, passkeys (alleen het openbare deel), koppelingen, uitslagen met de worpen, je eigen potjes, spelers en instellingen (`archief` en `stand`, alleen voor jezelf), wanneer je het laatst online was en lopende online potjes. Alleen gekoppelde vrienden zien of je online bent. Geen e-mailadressen, wachtwoorden of camerabeeld.
- Een passkey hoort bij het webadres. Na een ander adres moet iedereen een nieuw account maken.

Opnieuw beginnen in Cloudflare: maak een D1-database `tops`, voer daarin `server/schema.sql` uit en koppel hem aan het Pages-project onder **Settings > Bindings**, met naam `DB`.

Lokaal proberen met Wrangler, op `http://localhost:8788` (niet op `127.0.0.1`, daar werken passkeys niet):

```
npx wrangler pages dev app --d1 DB=tops
```

Voer eerst `server/schema.sql` uit op de lokale database.

## De stem van de caller

De Engelse caller speelt opgenomen fragmenten af uit `app/stem/caller.bin`. Zonder dat bestand leest de telefoon de tekst zelf voor. De fragmenten maak je één keer met ElevenLabs, met de stem `Tops caller`:

```
node training/stem-maken.mjs proef
node training/stem-maken.mjs alles
```

- Het script vraagt om een API-sleutel (met toegang tot Text to Speech en Voices) en bewaart hem niet. Zet de sleutel nooit in deze map.
- Gratis gemaakte fragmenten mag je niet commercieel gebruiken; de app zet er dan `elevenlabs.io` bij. Neem voor commercieel gebruik eerst een betaald abonnement en draai `node training/stem-maken.mjs alles betaald`. Dat maakt alles opnieuw.
- Klinkt er een niet goed, maak hem dan opnieuw: `node training/stem-maken.mjs opnieuw r26`.

## Camera neerzetten

- Zet de telefoon op een statief naast de werplijn, met de achtercamera naar het bord en het scherm naar jou.
- Kijk 30 tot 60 graden schuin op het bord. Recht ervoor ziet de camera de punten van de pijlen niet.
- Zorg dat het hele bord in beeld is en het grootste deel van de hoogte vult.
- Licht rondom het bord werkt beter dan een enkele spot, want die geeft harde schaduwen.

## Tops Halo: de ring met camera

In de app heet de ring Tops Halo; in de code heet hij `ring`. De ring is een ESP32 om het bord. Tops haalt zijn beeld op via je eigen wifi; er gaat niets naar internet. Koppelen kan met het icoon op Start of bij **Instellingen > Tops Halo**; heeft hij een camera, dan staat daarna **Tellen met Halo** aan. Een adres invullen hoeft niet. Op die pagina zie je de verbinding, de wifi en de camera, en wat je kunt doen als hij niet verbonden is. De pagina en het stipje op Start kijken elke 3 seconden. Met **Kijk mee** zie je wat de camera ziet. Het bord zoekt Tops zelf bij het begin van een potje; lukt dat niet, dan komt het instelscherm. Tops krijgt het ip-adres bij het instellen via bluetooth en zoekt anders op `http://tops-ring.local`. De app op https heeft daarvoor Chrome 142 of nieuwer nodig, die om toestemming vraagt.

De ring moet dit kunnen:

| Adres | Antwoord |
| --- | --- |
| `GET /status` | JSON: `naam`, `versie`, `breedte` en `hoogte` van het beeld |
| `GET /foto.jpg` | Het nieuwste beeld, als JPEG. Wacht tot er een nieuw beeld is |
| `GET /stroom` | Doorlopend beeld (MJPEG), om in een browser te kijken. Tops gebruikt dit niet |

Elk antwoord krijgt `Access-Control-Allow-Origin` met het adres van Tops of `localhost`, en geen ander.

Het plaatje op de pagina (`app/img/ring.webp`) komt uit het Blender-bestand van de Dartring, dat niet in deze repo staat: `blender -b "Tops dartring.blend" -P training/ring-tekenen.py`.

### Proberen zonder ESP32

Met de foto's uit `training/fotos/`:

```
node training/nep-ring.mjs
npx serve app
```

Open Tops op `localhost` en tik bij Tops Halo op **Halo is al ingesteld**. Alleen op `localhost` zoekt Tops ook op `localhost:8090`. Op `http://localhost:8090` gooi je pijlen en zet je de wifi uit en aan. Op deze foto's telt Tops een T12 te veel; dat is de herkenning (zie `training/METINGEN.md`), niet de verbinding.

### Instellen via bluetooth

Een Halo zonder wifi is via bluetooth te vinden. De app (Chrome op Android; een iPhone kan dit niet) stuurt een opdracht en leest daarna het antwoord, allebei als gewone tekst met een regel per waarde.

| Wat | Waarde |
| --- | --- |
| Dienst | `7d2a0001-5b0e-4c1b-9c55-70b5a1d0c0de` |
| Opdracht (schrijven), met `7d2a0002` vooraan | `zoek`, of `verbind` + naam + wachtwoord |
| Antwoord (lezen, met seintje), met `7d2a0003` vooraan | `bezig`, `netten` + namen, `gelukt` + ip-adres, of `fout` + `weg`, `wachtwoord` of `anders` |

Na `gelukt` start hij opnieuw op, zonder bluetooth. Het wachtwoord gaat zonder extra versleuteling via bluetooth, dus alleen tijdens het instellen. Een Halo zonder camera geeft bij `/status` `"camera": false`; de app verbindt dan wel, maar telt niet en kijkt niet mee.

### Proberen met een gewone ESP32

De code staat op Damiens computer in `Documents/Arduino/halo-wifi/`, niet in deze repo. Hij test alleen het verbinden: geen beelden en geen pijlen.

1. Open `halo-wifi.ino` in de Arduino IDE, kies **ESP32 Dev Module** en bij **Partition Scheme** voor **Huge APP**, en upload.
2. Knippert het lampje langzaam, dan kun je hem instellen. Open Tops op je telefoon, ga naar **Tops Halo** en tik op **Zoek Halo**.
3. Kies je wifi (2,4 GHz) en geef het wachtwoord. Daarna staat er **Halo verbonden**.

Drie seconden op BOOT drukken wist de wifi. Kent hij een wifi, dan blijft hij die proberen; bluetooth gaat dan niet aan.

- Het lampje zit op pin 2: langzaam knipperen is instellen, snel knipperen is wifi zoeken, aan is verbonden. Niet elk bordje heeft daar een lampje.
- De eerste keer bouwen duurt minuten, daarna veel korter. Verander niets onder Tools, want dan begint hij opnieuw.
- Hij gebruikt `esp_http_server` en niet `WebServer`: die helpt maar één verbinding tegelijk, waardoor een stille verbinding hem 5 seconden ophield.
- Hij verbindt zelf opnieuw (`bewaakWifi`). De ESP32 doet dat niet als de router hem wegstuurt (reden 12), en bleef dan weg tot een herstart.

### Later: de echte camera

- Een ESP32-S3 met OV5640 en een lens van 120 graden, recht boven de 20: ongeveer 31 cm boven de bull, 31 cm voor het bord, 45 graden naar beneden.
- Beeld van 2048 x 1536 als JPEG, met PSRAM. Op 1600 x 1200 begon de herkenning te twijfelen.
- Zet belichting en witbalans vast zodra het beeld goed is. Zet de pinnen in een apart bestand.
- `lens.js` trekt bol beeld recht, maar dat is nog niet met een echte lens getest.
- Op de proeffoto’s telt Tops nog een T12 te veel (zie `training/METINGEN.md`).

## Hoe de herkenning werkt

1. `calibrate` zoekt het bord aan het rood/groene patroon van de ringen, ook als het deels buiten beeld valt. Daarna meet `verfijn` (`bord-stand.js`) alle kruisingen van draden en ringen, gooit uitschieters weg en bepaalt stand, brandpunt, bolling van de lens en de ringmaten van dit bord. `lens.js` trekt een bol beeld recht met een vaste tabel.
2. `Tracker` wacht tot het beeld stil is, zet het recht op het lege bord en corrigeert het licht per plek. De drempel volgt de ruis van de camera; er valt niets in te stellen.
3. Een neuraal netwerk (de zoeker, 62.000 getallen) kijkt naar het hele bord, nu en net voor de worp, en wijst aan waar nieuwe pijlen zitten.
4. Een tweede netwerk (de punt, 49.000 getallen) kijkt van dichtbij, legt de punt vast en schat hoe zeker het vak is.
5. Per pijl houdt `Tracker` bij of hij er nog in zit. Zijn ze er allemaal uit, dan is de beurt voorbij, ook als er nog iemand voor het bord staat.

Het rekenwerk is in stukjes geknipt, zodat animaties op een tragere telefoon doorlopen.

### Rekenen op de GPU

`gpu.js` laat de GPU van de telefoon de netwerken uitrekenen (WebGPU). Bij het begin van het tellen rekent Tops elk netwerk één keer na: klopt de uitkomst niet met `netwerk.js`, of is de GPU trager, dan blijft `netwerk.js` het doen. Valt de GPU later weg, dan gaat het vanzelf verder met `netwerk.js`.

Na een inslag wacht Tops tot het beeld 130 ms stilstaat en middelt hij 2 beelden (`opties` in `pijlen-volgen.js`). Net na beweging kijkt hij elke 40 ms, anders elke 75 ms.

### Trainen en meten

De netwerken zijn op 30 december 2026 vanaf nul getraind op 96.680 nagespeelde beelden van ruim 3.200 borden (de punt op 187.147 close-ups), met steeds andere borden, pijlen, licht, schaduw, ruis en mensen voor het bord. Van elke 12 borden zijn er 5 gezien vanaf de plek van Halo, 5 met een telefoon opzij (van vlakbij tot naast de werplijn) en 2 vanaf een andere hoek. Alleen het eigen, getekende bord is gebruikt: geen foto's van borden en geen echte worpen.

| Bestand | Wat het doet |
| --- | --- |
| `training/wereld.js` | Nagemaakte borden, pijlen en beurten |
| `training/bord-tekenen.js` | Tekent het eigen dartbord, voor de app (`app/img/dartbord.webp`) en voor de oefenbeelden |
| `training/beelden.js` | Oefenbeelden maken |
| `training/trainen.js` | Trainen op de videokaart (WebGPU in Chrome) |
| `training/meten.js` | Hele beurten naspelen en fouten tellen |
| `training/dartscribe.js` | Echte worpen uit dartscribe: oefenbeelden maken en meten |
| `training/meten-fotos.js` | Meten op echte foto's: bord vinden en pijlen tellen |
| `training/METINGEN.md` | De gemeten standen, van oud naar nieuw |
| `training/stem-maken.mjs` | De stem van de caller ophalen bij ElevenLabs |
| `training/ring-tekenen.py` | Het plaatje van de ring renderen met Blender |
| `training/nep-ring.mjs` | Doet zich op de computer voor als de ring |
| `training/taal-nakijken.mjs` | Kijkt of elke tekst in de app een Engelse vertaling heeft |
| `training/start.cjs` | Alles starten; de opdrachten staan bovenin |

#### Modellen en datasets van anderen

Nagekeken op 28 december 2026.

| Bron | Licentie | Gebruikt |
| --- | --- | --- |
| [dartscribe](https://huggingface.co/datasets/geforcefan/dartscribe), echte worpen van Ercan Akyürek | CC BY-SA 4.0 | Niet voor de netwerken in de app. `training/dartscribe.js` kan ermee meten; train er niet op, want het is onduidelijk of je netwerk dan onder dezelfde licentie moet |
| [cyclefive/dart-tip](https://huggingface.co/cyclefive/dart-tip) | AGPL-3.0 (Ultralytics YOLO) | Nee |
| [bnww/dart-sense](https://github.com/bnww/dart-sense) (YOLOv8) | Alleen niet-commercieel, niet verspreiden | Nee |
| [Der-Penz/Scored](https://github.com/Der-Penz/Scored) | Geen licentie gevonden | Nee |
| [wmcnally/deep-darts](https://github.com/wmcnally/deep-darts), code en dataset | Geen licentie gevonden | Nee |
| [Dart Tip Detection](https://universe.roboflow.com/dartsdetector/dart-tip-detection-6d3mw) op Roboflow | CC BY 4.0 volgens een zoekresultaat | Nee: losse foto's, geen beeld van voor de worp |
| RTMPose en RF-DETR Keypoint | Apache 2.0 | Nee, zie `training/METINGEN.md` |

De echte foto's staan in `training/fotos/`. Die map staat niet in git, want er staat een kamer op. Gebruik ze alleen om te meten, nooit om op te trainen.

De herkenning draait op het toestel. Er gaat geen beeld naar een server.
