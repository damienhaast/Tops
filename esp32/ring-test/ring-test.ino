// De ring van Tops op een gewone ESP32 (WROOM-32), nog zonder camera.
// Hij stuurt beelden uit zijn geheugen. Elke druk op de knop BOOT is een pijl: T20, T19, D16, en daarna een leeg bord.
// De afspraak met de app staat in README.md, bij De ring met camera. De echte ring houdt zich daar ook aan.
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include "geheim.h"
#include "fotos.h"

const int KNOP = 0;             // de knop BOOT op het bordje
const int LAMP = 2;             // het blauwe lampje, op de meeste bordjes
const int PER_BEELD = 250;      // ms: een camera geeft ook maar een paar beelden per seconde
const int AANTAL_FOTOS = 4;

WebServer server(80);
volatile int nu = 0;  // welke foto de camera ziet: 0 is een leeg bord

/** Kijkt naar de knop, ook terwijl er een foto wordt verstuurd. */
void volgKnop(void*) {
  bool ingedrukt = false;
  int gelijk = 0;
  for (;;) {
    bool laag = digitalRead(KNOP) == LOW;
    gelijk = laag == ingedrukt ? 0 : gelijk + 1;
    if (gelijk >= 4) {  // 40 ms hetzelfde, dus geen trilling van de knop
      ingedrukt = laag;
      gelijk = 0;
      digitalWrite(LAMP, ingedrukt);
      if (ingedrukt) nu = (nu + 1) % AANTAL_FOTOS;
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

/** Alleen Tops en je eigen computer mogen meelezen. */
void zetKoppen() {
  String van = server.header("Origin");
  bool goed = van == "https://tops-d0q.pages.dev" || van == "http://localhost" || van.startsWith("http://localhost:");
  if (goed) server.sendHeader("Access-Control-Allow-Origin", van);
  server.sendHeader("Vary", "Origin");
  server.sendHeader("Cache-Control", "no-store");
}

void stuurStatus() {
  zetKoppen();
  String json = "{\"naam\":\"tops-ring\",\"versie\":\"test-1\",\"breedte\":" + String(BREEDTE);
  json += ",\"hoogte\":" + String(HOOGTE) + "}";
  server.send(200, "application/json", json);
}

void stuurFoto() {
  static unsigned long vorige = 0;
  unsigned long geleden = millis() - vorige;
  if (geleden < PER_BEELD) delay(PER_BEELD - geleden);
  vorige = millis();
  int foto = nu;
  zetKoppen();
  server.send_P(200, "image/jpeg", (PGM_P)FOTOS[foto], LENGTES[foto]);
}

/** Om in een gewone browser te kijken of het wifi werkt. */
void stuurPagina() {
  String html = "<!doctype html><html lang=nl><meta charset=utf-8><meta name=viewport content='width=device-width'>";
  html += "<meta http-equiv=refresh content=2><title>Ring</title><h1>De ring werkt</h1>";
  html += "<p>Pijlen in het bord: " + String((int)nu) + "</p><img src=/foto.jpg style='width:100%' alt='Het bord'>";
  server.send(200, "text/html", html);
}

void verbind() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // sneller antwoord
  WiFi.begin(WIFI_NAAM, WIFI_WACHTWOORD);
  Serial.print("Verbinden met wifi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.println("Vul dit adres in bij Ring in Tops: " + WiFi.localIP().toString());
}

void setup() {
  Serial.begin(115200);
  pinMode(KNOP, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);
  xTaskCreate(volgKnop, "knop", 2048, nullptr, 1, nullptr);
  verbind();
  MDNS.begin("tops-ring");
  const char* koppen[] = { "Origin" };
  server.collectHeaders(koppen, 1);
  server.on("/", stuurPagina);
  server.on("/status", stuurStatus);
  server.on("/foto.jpg", stuurFoto);
  server.begin();
}

void loop() {
  server.handleClient();
}
