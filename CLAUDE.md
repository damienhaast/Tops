# Tops

Darts-app die pijlen telt met de camera van de telefoon. Installeerbare web-app in gewone HTML, CSS en JavaScript, zonder build-stap. Een kleine server is er alleen voor accounts; na het inloggen werkt alles ook zonder internet. De app werkt al. Lees `docs/techniek.md` voor de mappen en de herkenning. `README.md` is de korte voorpagina voor GitHub: weinig tekst, plaatjes uit `docs/`, geen techniek en op verzoek geen emoji’s. De app zelf staat in `app/`; paden hieronder die met `js/`, `img/` of `stem/` beginnen en `style.css` en `sw.js` staan daar.

## Stand van zaken

- Stap 1 tot en met 6 van het nieuwe ontwerp zijn klaar: kleuren en maten, logo en iconen, Start, Potje instellen, Spelers, het potje, Uitslag, Statistieken, Instellingen, Camera instellen, de overige spellen en het liggende scherm.
- Bij Cricket tonen de cijfers alleen 15 tot en met 20, 25 en Bull. Bij Rond de klok, Shanghai en Bob’s 27 licht het doel op; bij Bob’s 27 staat Dubbel klaar.
- Op verzoek staan de stralen ook tijdens een potje op het vlak, zachter dan op Start, en is het bord groot.
- Liggend staan score en stand links, bord of cijfers en knoppen rechts.
- Zelf invoeren (bord of cijfers) is de standaard. De camera is een demo van automatisch tellen.
- Het commentaar bij worpen is op verzoek weggehaald, ook uit Instellingen. Zet het niet terug. De omroeper blijft.
- Geluid heeft drie standen (`set.geluid`): Commentaar, Alleen geluiden, Uit. Met commentaar is hier alleen de stem van de omroeper bedoeld. Op verzoek geen belletjes: een pijl klinkt als een inslag in het bord, al het andere als zachte pianotonen in één toonsoort. Hout en nagemaakt applaus vond Damien niet mooi; houd het rustig en verfijnd (`js/onderdelen/geluid.js`). De waarde `bel` blijft zo heten, want die staat al op telefoons.
- De caller is op verzoek altijd Engels; er is geen Nederlandse stem en geen keuze meer. Hij speelt fragmenten af uit `stem/caller.bin` (`js/onderdelen/caller.js`), gemaakt met `training/stem-maken.mjs` en ElevenLabs. Ontbreekt het bestand, dan leest het toestel voor. Namen zijn voorbereid (`naamStuk`) maar nog niet opgenomen, dus vallen ze weg. Damien wil niets per maand betalen; vóór commercieel gebruik moeten de fragmenten opnieuw met een betaalde maand. Het bestand staat in een eigen cache `stem`, niet in `FILES`.
- In het potje staat op verzoek alles in het midden: alleen de naam in de balk bovenaan (geen spelnaam of leg), dan score, grote uitworp, en boven de drie pijlvakken gemiddelde en vorige beurt. Alleen als er om sets of legs wordt gespeeld, staan die er op verzoek ook bij, ervoor, en bij wie wacht naast het gemiddelde (`cijfersHtml` en `standHtml` in `potje-beeld.js`). De cijfers zijn altijd gelijk verdeeld, met twee, drie of vier. Op verzoek geen beurttotaal: je ziet de pijlen er al onder. Wie wacht staat links uitgelijnd. Meer cijfers vond Damien te veel, en een band of vakken achter deze cijfers vond hij niet mooi: ze staan los op het vlak.
- Start is op verzoek zo: groen vlak met stralen tot onderaan, spelkeuze als simpele rij namen eronder (geen tegels, iconen of bordjes; Damien wil het simpel), daaronder één schuivende rij cirkels Wie speelt mee? (jij, vrienden, gasten, Dartbot) met + Nieuw, en de instellingen op een eigen scherm Spelregels (`js/schermen/spelregels.js`). Een tik doet mee, ingedrukt houden is aanpassen; dat kan ook bij Instellingen > Spelers. Daar staan op verzoek alleen mensen, geen Dartbots. Geen aparte kopjes voor vrienden op Start: dat vond Damien onlogisch. Houd dat zo.
- Instellingen en Statistieken hebben op verzoek geen groen vilt en geen lange bruine lijst. Bovenaan staat één opvallend blok in de kleur van de hoofdknop (`.blok`): bij Instellingen je account, bij Statistieken het gemiddelde met het verloop. Instellingen staat daaronder in groepen (Spelen, Camera, Geluid en scherm, App) met tegels (`.tegel`), iconen in één kleur. Bij Statistieken kies je de speler met dezelfde cirkels als op Start; alleen de cijfers wisselen dan. Onderaan Instellingen staat het nummer van de versie (`VERSIE` in `instellingen.js`, los van die in `sw.js`); verhoog het alleen als Damien om een nieuwe versie vraagt.
- De computer heet Dartbot en stel je op verzoek in met een schuif voor zijn gemiddelde, dat op verzoek ongeveer is en per potje schommelt (`BOT` en `SPREIDING` in `js/spel/regels.js`, gemeten met 501). `bot` op een speler betekent alleen nog: computer; `gem` is zijn gemiddelde. Oude niveaus zonder `gem` blijven werken.
- Potjes terugkijken (`js/schermen/terugkijken.js`) kan via Statistieken: de cijfers van het hele potje, of per leg met een rij knoppen. Dezelfde cijfers staan onder de uitslag (`js/schermen/cijfers.js`). Onder elke waarde staat het algemene cijfer van die speler over al zijn potjes van dat spel (`alg.` of `record`). Op verzoek geen losse beurten of pijlen: dat vond Damien veel te veel. Scorend gemiddelde telt alleen beurten die boven 170 beginnen. Een potje bewaart daarvoor `worpen` (vak en ring, niet de plek in mm, dat scheelt ruimte); de beurten komen uit `compute` (`S.beurten`). Potjes van vóór versie 2 hebben geen `worpen` en missen scorend gemiddelde, 100+ en de cijfers per leg.
- Bij elke volgende beurt klinkt de toon, ook als je alleen speelt.
- Tik op een van de drie pijlvakken om die pijl aan te passen (`kiesPijl` in `potje.js`): de volgende score van bord of cijfers vervangt hem. Op verzoek zonder pop-up.
- `potje.js` is het verloop van het potje, `potje-beeld.js` maakt de HTML en de beweging ervan.
- Mis staat bij de cijfers, niet onderin. Op het bord is een tik naast de dubbelring mis.
- Accounts (`js/account/`, `js/schermen/account.js`, server in `functions/api/`): de uitslag komt na afloop bij iedereen die meespeelde. Eén keer uitnodigen is genoeg. Gegevens van een ander gaan altijd door `schoonPotje`, op de server en in de app.
- Een account is op verzoek verplicht bij de eerste start (`toonWelkom`). Alleen als dat echt niet kan (geen internet, browser zonder passkeys) mag het voor die keer zonder. Je naam staat op verzoek niet op Start, alleen bij Account in Instellingen.
- Online (`js/account/online.js`, `js/schermen/uitdagen.js`): een groene stip is online, een oranje speelt al een potje. Online spelen is met z’n tweeën, ieder op zijn eigen bord, en alleen met gekoppelde vrienden die Tops open hebben. `cfg.duel` in een potje betekent: online. De worpen gaan als korte lijst heen en weer (`naarWorpen`); wie de laatste stand niet kent, moet eerst ophalen. Iedere telefoon bewaart zelf de uitslag, met het nummer van het duel, dus `deelPotje` slaat online potjes over. Zuinig blijven met verzoeken: gratis mag Cloudflare er 100.000 per dag doen.
- Op het bord kiest een korte tik het vak. Slepen of vasthouden opent een vergrootglas boven je vinger; loslaten telt, van het bord af slepen niet (`bindBoard` in `js/onderdelen/bord-kiezen.js`).
- Animaties staan in `style.css` onder Beweging en in `js/onderdelen/beweging.js` (`beweeg`, `kort`, `schuif`, `tel`, `vloei`). Gebruik `--uit` en `--veer`. Een volgend scherm komt van rechts, terug van links (`keerTerug`). Houd rekening met `prefers-reduced-motion`. Bij het openen valt het logo in elkaar (`js/onderdelen/opstart.js`); `background_color` in het manifest is hetzelfde groen, zodat het opstartbeeld van Android daarin overloopt.
- De ontwerpplaatjes en het design system zijn op verzoek weg. De app zelf is nu het voorbeeld; kleuren en maten staan bovenaan `style.css`.
- Het dartbord is van onszelf en moet er op verzoek realistisch uitzien, zonder merken. `training/bord-tekenen.js` tekent `img/dartbord.webp`; de ringen zijn iets breder dan in het echt (`SCHERM` in `js/onderdelen/dartbord.js`), en een tik mag er net naast vallen (`TIK`). Op verzoek smalle ringen en kleine cijfers die in een cirkel meedraaien. Bewaard wordt altijd de echte plek in mm. Verander je de maten of het uiterlijk, draai dan `node training/start.cjs bord`.
- Geïnstalleerd draait de app in volledig scherm (`display` in het manifest, en `volledigScherm()` bij de eerste tik zolang Android een oude installatie nog niet heeft bijgewerkt; zonder tik kan het alleen via het manifest), omdat Android niets achter de tijdbalk laat tekenen. Waar dat niet kan, geeft `bar()` de tijdbalk de kleur van de rand eronder: meet die opnieuw als vilt of stralen veranderen.
- Er is op verzoek geen instelling Gevoeligheid meer: de drempel in `js/herkenning/pijlen-volgen.js` volgt de ruis van de camera.
- De ring heet op verzoek Tops Halo, kort Halo; in de code en de opslag blijft hij `ring` (`set.ring`, `set.input`), want dat staat al op telefoons. Het is een ESP32 om het bord. Damien heeft nu een gewone ESP32 zonder camera; `esp32/ring-test/` stuurt daarom beelden uit het geheugen, en de knop BOOT is een pijl. Later komt er een ESP32-S3 met camera. `js/herkenning/ring.js` haalt steeds `/foto.jpg` op van `set.ring`; `Cam.track` bekijkt alleen nieuwe beelden, omdat er maar een paar per seconde komen. `training/nep-ring.mjs` doet zich op de computer voor als de ring. Op verzoek staat op Start een icoon van de ring van voren met de camera bovenop (door Damien gekozen) en een gekleurd stipje (groen verbonden, rood niet; geen vinkje of kruisje), alleen voor wie een ring gebruikt (`ringKnop`). Een tik opent op verzoek een hele pagina (`toonRing`), geen pop-up en zonder Bord uitlijnen: een lege pagina zonder vilt of stralen, met een render van alleen de ring (`training/ring-tekenen.py`, uit Damiens Blender-bestand, zonder bord, surround of muur) en de instellingen als vlak ervoor. Het camerabeeld komt pas na een tik op Kijk mee, op de plek van de render. Houd de afspraak in `docs/techniek.md` gelijk met het bordje.
- Een tweede telefoon als camera is op verzoek weggehaald. Zet hem niet terug.
- Meet elke wijziging aan de herkenning met `training/start.cjs meet`, voor en na.

## Regels

- Schrijf leesbare code: één stap per regel, duidelijke namen en korte functies. Geen losse lege elementen voor versiering; gebruik `::before`.
- `functions/` moet zo heten en in de hoofdmap blijven: daar zoekt Cloudflare de server voor accounts. Alleen `app/` staat online (output directory in Cloudflare).
- Verander `js/herkenning/` en `js/spel/` niet voor het uiterlijk. Daar zitten de herkenning en de spelregels.
- Gebruik HTML die zegt wat het is: `h1` per scherm, `ul` voor lijsten, `table` voor standen, `dl` voor cijfers, `footer` voor de knoppen onderaan.
- Bekijk een veranderd scherm op 390 × 844, voor en na.
- Rand links en rechts 16 px, tussen vakken 8 px. Tekst is minstens 14 px. Grote cijfers en titels zijn smal (`font-stretch: 62%`).
- Bewaar bestaande gegevens: spelers en potjes in de browser moeten na een update blijven werken.
- Zet nieuwe bestanden in de lijst `FILES` in `sw.js` en verhoog `VERSIE` bij elke wijziging, anders blijft de oude versie staan.
- Teksten in de app zijn kort en in het Nederlands.
- Vlakken om op te tikken zijn minstens 44 × 44 px.
- Geen hout, messing of sisal, behalve het dartbord zelf. Vilt alleen op het groene vlak bovenaan.

## Proberen

`npx serve app`. De camera werkt alleen op `localhost` of via https. Gebruik Tellen > Demo om zonder camera te testen.

## Online zetten

De stappen voor GitHub (`damienhaast/Tops`) en Cloudflare Pages staan in `docs/techniek.md`. Push alleen als Damien dat vraagt.
