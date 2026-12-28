# Metingen

Nieuwe metingen komen onderaan. Meet elke stap met dezelfde opdrachten:

```
node training/start.cjs meet 100000 100200
node training/start.cjs fotos 12
```

- `meet` speelt beurten na op 200 borden: 1.800 pijlen, ongeveer 6 minuten. Verschillen onder ongeveer 1,5 procentpunt bij "juist vak" kunnen toeval zijn. Gebruik deze borden niet om op te trainen.
- `fotos` gebruikt de echte foto's: 16 foto's en 12 pijlen, ruim een minuut. Dat is te weinig voor bewijs. De herhalingen met ruis laten alleen zien of een uitslag wankel is; het blijven dezelfde pijlen.

Hoe `fotos` telt:

- Bord gevonden: zelfde stappen als in de app, en elk ijkpunt ligt binnen 1% van de beeldbreedte.
- Pijlen: de `Tracker` krijgt de goede ijkpunten. Een pijl telt alleen als hij gemeld wordt bij de foto waar hij bij kwam.
- Reeks 1 tot en met 3 zijn rechtgezet op het vlak van het bord. De muur en de pijlen verspringen dan nog, want de camera bewoog. Dat gebeurt niet bij een vaste camera, dus alleen reeks 4 is een eerlijke proef voor het tellen.

## Stap 0: beginstand, 28 december 2026

Nagespeelde beurten: 1.800 pijlen, gemist 3,7%, juist vak 91,2%, extra 50, leeghalen gezien 98,0%, te vroeg leeg 3.

| Reeks | Bord gevonden | Goed | Gemist | Fout vak | Extra | Met ruis goed (van 36) |
| --- | --- | --- | --- | --- | --- | --- |
| 1, telefoon 31 graden | 4 van 4 | 0 | 1 | 2 | 1 | 2 |
| 2, telefoon 47 graden | 0 van 4 | 0 | 3 | 0 | 0 | 0 |
| 3, ultrawide 45 graden | 2 van 4 (foto 0 en 3) | 0 | 3 | 0 | 0 | 2 |
| 4, ultrawide vast | 0 van 4 | 2 | 0 | 1 | 0 | 29 |

- Vanaf de goede ijkpunten blijft het bord op alle 16 foto's goed liggen, hooguit 0,6% ernaast. Het zoeken naar een begin gaat mis, niet het verfijnen.
- Reeks 4: de eerste T20 en de D3 zijn goed, de tweede T20 wordt T12. Alle drie met twijfel. Met ruis per pijl goed: 12, 6 en 11 van de 12, met 6 extra pijlen.
- `blocked`: reeks 2 en 3 blijven zonder ruis vanaf de eerste pijl geblokkeerd. Reeks 4 eindigt met ruis 1 van de 12 keer geblokkeerd.
- Bij reeks 3 verandert er buiten het bord 3.800 tot 18.000 mm² (de verspringende muur), bij reeks 4 hooguit 730 mm².
- Brandpunt zonder ondergrens: 0,70 bij reeks 1 en 2, 0,41 tot 0,42 bij reeks 3 en 4. `pose()` maakt daar 0,55 van.

## Stap 1 en 2: bord vinden en rechttrekken

| Reeks | Bord gevonden, voor | Na |
| --- | --- | --- |
| 1 | 4 van 4 | 4 van 4 |
| 2 | 0 van 4 | 4 van 4 |
| 3 | 2 van 4 | 4 van 4 |
| 4 | 0 van 4 | 4 van 4 |

- De ijkpunten in `antwoorden.json` komen waarschijnlijk uit de oude `calibrate`: ze liggen tot 0,1% van zijn uitkomst. Uitvergroot lag die een paar millimeter naast de draad. De nieuwe stand ligt 0,1 tot 0,8% van `antwoorden.json`.
- Op 48 nagemaakte borden, waar de stand precies bekend is (`start.cjs stand 100000 100048`): fout van het slechtste ijkpunt van 0,78 naar 0,08 mm (midden), 90% binnen 1,21 en nu 1,03 mm. Alle 48 borden gevonden.
- De ringen op het echte bord zijn breder dan de standaardmaat: tripel 97,9 tot 107,7 mm en dubbel 160,9 tot 171,2 mm, op alle reeksen ongeveer gelijk. Met die maten daalt de afwijking van de kruisingen van 1,3 à 2,5 naar 0,5 à 0,7 px.
- Rechttrekken (`start.cjs bol`): foto's van reeks 3 en 4 kunstmatig bol gemaakt met k1/k2 en als visoog. Grootste afwijking tot 19 cm van de bull: 1,9 tot 6,1 mm zonder en 0,4 tot 0,8 mm met rechttrekken. Echt bol beeld van de ESP32 is nog niet getest.
- Nagespeelde beurten: gelijk aan stap 0 (3,7% gemist, 91,2% juist, 50 extra).
- Pijlen op reeks 4 met de nieuwe stand: alle drie goed, met 1 extra (T12). Met ruis 23 van 36 goed; dat was 29. De tweede T20 blijft dus wankel.

## Eigen bord in de testbeelden, 28 december 2026

De bordfoto in `wereld.js` is vervangen door het eigen, getekende bord. Aan de herkenning zelf is niets veranderd.

| Nagespeelde beurten, 1.800 pijlen | Met de foto | Met het eigen bord |
| --- | --- | --- |
| Gemist | 3,7% | 5,2% |
| Juist vak | 91,2% | 89,9% |
| Extra | 50 | 32 |
| Leeghalen gezien | 98,0% | 96,7% |
| Te vroeg leeg | 3 | 1 |

- Vergelijk nieuwe metingen met de rechterkolom, niet met de cijfers hierboven: de testbeelden zijn anders.
- Het verschil bij "juist vak" kan toeval zijn. Een mogelijke oorzaak is dat de netwerken op beelden met de oude foto getraind zijn; dat is niet onderzocht.
