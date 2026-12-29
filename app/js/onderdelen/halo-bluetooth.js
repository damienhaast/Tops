// Praat via bluetooth met een Tops Halo die nog geen wifi heeft. De afspraak staat in docs/techniek.md.
const DIENST = '7d2a0001-5b0e-4c1b-9c55-70b5a1d0c0de';
const OPDRACHT = '7d2a0002-5b0e-4c1b-9c55-70b5a1d0c0de';
const ANTWOORD = '7d2a0003-5b0e-4c1b-9c55-70b5a1d0c0de';
const GEDULD = 45e3; // zo lang mag een antwoord duren
const KIJK = 1500; // kwam er geen seintje, kijk dan toch even

/** Alleen Chrome kan dit, en niet op een iPhone. */
export const kanBluetooth = () => !!navigator.bluetooth;

const FOUTEN = {
  weg: 'Halo ziet deze wifi niet meer. Zet hem dichter bij je router.',
  wachtwoord: 'Dit wachtwoord klopt niet',
  anders: 'Verbinden lukt niet. Probeer het nog een keer.',
};

export class HaloBluetooth {
  /** Laat de telefoon zoeken en verbindt met de gekozen Halo. Moet bij een tik gebeuren. */
  async zoek() {
    if (!(await navigator.bluetooth.getAvailability())) throw Error('Zet eerst bluetooth aan op je telefoon');
    try {
      this.toestel = await navigator.bluetooth.requestDevice({ filters: [{ services: [DIENST] }] });
    } catch (e) {
      if (e.name === 'NotFoundError') throw Error('Geen Halo gekozen. Zie je hem niet, kijk dan of zijn lampje knippert.');
      throw Error('Tops mag geen bluetooth gebruiken. Sta het toe bij de instellingen van deze site.');
    }
  }
  async verbind() {
    try {
      const server = await this.toestel.gatt.connect();
      const dienst = await server.getPrimaryService(DIENST);
      this.opdracht = await dienst.getCharacteristic(OPDRACHT);
      this.antwoord = await dienst.getCharacteristic(ANTWOORD);
      this.antwoord.addEventListener('characteristicvaluechanged', () => this.seintje?.());
      await this.antwoord.startNotifications();
    } catch {
      this.sluit();
      throw Error('Verbinden met Halo lukt niet. Houd je telefoon er dichterbij.');
    }
  }
  sluit() {
    this.toestel?.gatt.disconnect();
  }

  /** Stuurt een opdracht en wacht tot hij klaar is. Geeft de regels van het antwoord. */
  async vraag(tekst) {
    await this.opdracht.writeValueWithResponse(new TextEncoder().encode(tekst));
    const tot = Date.now() + GEDULD;
    while (Date.now() < tot) {
      const regels = new TextDecoder().decode(await this.antwoord.readValue()).split('\n');
      if (regels[0] !== 'bezig') return regels;
      await new Promise(klaar => {
        this.seintje = klaar;
        setTimeout(klaar, KIJK);
      });
    }
    throw Error('Halo antwoordt niet');
  }
  /** De namen van de wifi's die Halo ziet, de sterkste eerst. */
  async netten() {
    try {
      const [soort, ...namen] = await this.vraag('zoek');
      if (soort === 'netten') return namen;
    } catch {
      /* hieronder */
    }
    throw Error('Halo reageert niet meer. Zoek hem opnieuw.');
  }
  /** Zet Halo op de wifi en geeft zijn ip-adres. Leeg als hij al weg was voor hij dat kon zeggen. */
  async zetOpWifi(naam, wachtwoord) {
    let regels;
    try {
      regels = await this.vraag(`verbind\n${naam}\n${wachtwoord}`);
    } catch (e) {
      if (!this.toestel.gatt.connected) return '';
      throw e;
    }
    const [soort, wat] = regels;
    if (soort === 'gelukt') return wat;
    throw Error(FOUTEN[wat] || FOUTEN.anders);
  }
}
