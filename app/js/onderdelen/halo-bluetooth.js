// Praat via bluetooth met een Tops Halo die nog geen wifi heeft. De afspraak staat in docs/techniek.md.
import { t } from './taal.js';

const DIENST = '7d2a0001-5b0e-4c1b-9c55-70b5a1d0c0de';
const OPDRACHT = '7d2a0002-5b0e-4c1b-9c55-70b5a1d0c0de';
const ANTWOORD = '7d2a0003-5b0e-4c1b-9c55-70b5a1d0c0de';
const GEDULD = 45e3; // zo lang mag een antwoord duren
const KIJK = 1500; // kwam er geen seintje, kijk dan toch even

/** Alleen Chrome kan dit, en niet op een iPhone. */
export const kanBluetooth = () => !!navigator.bluetooth;

const FOUTEN = {
  weg: t`Halo ziet deze wifi niet meer. Zet hem dichter bij je router.`,
  wachtwoord: t`Dit wachtwoord klopt niet`,
  anders: t`Verbinden lukt niet. Probeer het nog een keer.`,
};

/** Een fout met een kop, en tips om het op te lossen. */
const metTips = (kop, ...tips) => Object.assign(Error(kop), { tips });
export const haloWeg = () =>
  metTips(t`Halo is even kwijt`, t`Houd je telefoon dicht bij Halo.`, t`Staat Halo nog aan? Zoek hem dan opnieuw.`);

export class HaloBluetooth {
  /** Laat de telefoon zoeken en verbindt met de gekozen Halo. Moet bij een tik gebeuren. */
  async zoek() {
    if (!(await navigator.bluetooth.getAvailability()))
      throw metTips(t`Bluetooth staat uit`, t`Zet bluetooth aan op je telefoon en zoek opnieuw.`);
    try {
      this.toestel = await navigator.bluetooth.requestDevice({ filters: [{ services: [DIENST] }] });
    } catch (e) {
      if (e.name === 'NotFoundError')
        throw metTips(
          t`Zie je Halo niet?`,
          t`Zet Halo aan. Zijn lampje knippert dan langzaam.`,
          t`Knippert het snel of blijft het aan? Houd de knop op Halo drie seconden in.`,
          t`Houd je telefoon dicht bij Halo.`,
        );
      throw metTips(t`Tops mag geen bluetooth gebruiken`, t`Sta bluetooth toe bij de instellingen van deze site.`);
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
      throw metTips(t`Verbinden lukt niet`, t`Houd je telefoon dichter bij Halo en zoek opnieuw.`);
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
    throw Error(t`Halo antwoordt niet`);
  }
  /** De namen van de wifi's die Halo ziet, de sterkste eerst. */
  async netten() {
    try {
      const [soort, ...namen] = await this.vraag('zoek');
      if (soort === 'netten') return namen;
    } catch {
      /* hieronder */
    }
    throw haloWeg();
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
