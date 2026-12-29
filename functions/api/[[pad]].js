// De server van Tops: accounts met een passkey, elkaar uitnodigen en uitslagen doorgeven. Draait als Cloudflare Pages Function.
import { kanSleutel, klopt, leesAntwoord, sha } from '../../server/passkey.js';
import { naamVan, naarB64, schoonEigen, schoonPotje, schoonSpel, schoonWorpen } from '../../app/js/account/gedeeld.js';

const MIN = 6e4;
const UUR = 60 * MIN;
const DAG = 24 * UUR;
const SESSIE = 390 * DAG;
const ONLINE = 40e3; // zo lang na het laatste teken ben je nog online
const WEG = 75e3; // in een potje komt er minder vaak een teken
const VRAAG = 70e3; // zo lang geldt een uitdaging
const MAX_WORPEN = 6000;
class Fout extends Error {
  constructor(status, tekst) {
    super(tekst);
    this.status = status;
  }
}
const nee = (status, tekst) => {
  throw new Fout(status, tekst);
};
const code = n => naarB64(crypto.getRandomValues(new Uint8Array(n)));
const nieuwId = () => crypto.randomUUID().replaceAll('-', '');
const hash = async s => naarB64(await sha(s));
const tekst = (v, max = 4000) => (typeof v === 'string' && v && v.length <= max ? v : nee(400, 'Onjuist verzoek'));
const antwoord = (data, status = 200, extra) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra },
  });

const koekje = (waarde, duur) => ({
  'set-cookie': `__Host-tops=${waarde}; Path=/; Max-Age=${duur}; HttpOnly; Secure; SameSite=Strict`,
});
const uitKoekje = r => /(?:^|;\s*)__Host-tops=([\w-]+)/.exec(r.headers.get('cookie') || '')?.[1];

export async function onRequest({ request, env, params }) {
  const url = new URL(request.url);
  const pad = [params.pad].flat().join('/');
  const db = env.DB;
  const nu = Date.now();
  const q = (sql, ...w) => db.prepare(sql).bind(...w);
  /** Hooguit `max` keer per `duur`; de sleutel staat er als hash in en verdwijnt daarna. */
  const limiet = async (wat, max, duur) => {
    const h = await hash(`${wat}|${Math.floor(nu / duur)}`);
    const r = await q('SELECT n FROM limiet WHERE hash=?', h).first();
    if (r?.n >= max) nee(429, 'Te vaak geprobeerd. Wacht even.');
    await q('INSERT INTO limiet VALUES (?,1,?) ON CONFLICT(hash) DO UPDATE SET n=n+1', h, nu + duur).run();
  };
  const ip = request.headers.get('cf-connecting-ip') || 'lokaal';
  const ik = async () => {
    const k = uitKoekje(request);
    const a =
      k &&
      (await q(
        'SELECT a.id, a.naam FROM sessie s JOIN account a ON a.id=s.account WHERE s.hash=? AND s.tot>?',
        await hash(k),
        nu,
      ).first());
    return a || nee(401, 'Log opnieuw in');
  };
  const sessie = async account => {
    const s = code(32);
    await q('INSERT INTO sessie VALUES (?,?,?)', await hash(s), account.id, nu + SESSIE).run();
    return antwoord({ account }, 200, koekje(s, SESSIE / 1000));
  };
  /** Een uitdaging geldt één keer: hij wordt meteen weggehaald. */
  const uitdaging = async (body, soort, type) => {
    const a =
      (await leesAntwoord({ clientData: tekst(body.clientData), authData: tekst(body.authData) }, type, url).catch(
        () => null,
      )) || nee(400, 'Inloggen is niet gelukt');
    const u =
      (await q(
        'DELETE FROM uitdaging WHERE hash=? AND soort=? AND tot>? RETURNING account',
        await hash(a.challenge),
        soort,
        nu,
      ).first()) || nee(400, 'Dat duurde te lang. Probeer het opnieuw.');
    return { ...a, account: u.account };
  };
  const vrienden = async id =>
    (await q('SELECT a.id, a.naam, v.uit FROM vriend v JOIN account a ON a.id=v.ander WHERE v.account=?', id).all())
      .results;

  /** Een online potje waar je zelf in zit. */
  const mijnDuel = async (a, id) =>
    (await q('SELECT * FROM duel WHERE id=?1 AND (van=?2 OR naar=?2)', tekst(id, 32), a.id).first()) ||
    nee(404, 'Dit potje bestaat niet meer');
  const teken = async id => (await q('SELECT op FROM aanwezig WHERE account=?', id).first())?.op || 0;

  const POST = {
    async begin(body) {
      const soort = ['nieuw', 'inloggen'].includes(body.soort) ? body.soort : nee(400, 'Onjuist verzoek');
      await limiet('begin' + ip, 40, UUR);
      const challenge = code(32);
      const account = soort === 'nieuw' ? nieuwId() : null;
      await db.batch([
        q('DELETE FROM uitdaging WHERE tot<?', nu),
        q('DELETE FROM limiet WHERE tot<?', nu),
        q('DELETE FROM sessie WHERE tot<?', nu),
        q('DELETE FROM uitnodiging WHERE tot<?', nu),
        q('INSERT INTO uitdaging VALUES (?,?,?,?)', await hash(challenge), soort, account, nu + 10 * MIN),
      ]);
      return antwoord({ challenge, account });
    },
    async nieuw(body) {
      let naam;
      try {
        naam = naamVan(body.naam);
      } catch {
        nee(400, 'Vul een naam in van hooguit 18 tekens');
      }
      const id = tekst(body.id, 1400);
      const spki = tekst(body.spki);
      if (!(await kanSleutel(spki, body.alg).catch(() => false))) nee(400, 'Dit toestel wordt niet ondersteund');
      const u = await uitdaging(body, 'nieuw', 'webauthn.create');
      const account = { id: u.account, naam };
      if (await q('SELECT 1 FROM sleutel WHERE id=?', id).first()) nee(409, 'Deze passkey is al in gebruik');
      await db.batch([
        q('INSERT INTO account VALUES (?,?,?)', account.id, naam, nu),
        q('INSERT INTO sleutel VALUES (?,?,?,?,?)', id, account.id, spki, body.alg, u.teller),
      ]);
      return sessie(account);
    },
    async inloggen(body) {
      const u = await uitdaging(body, 'inloggen', 'webauthn.get');
      const s = await q(
        'SELECT s.spki, s.alg, s.teller, a.id, a.naam FROM sleutel s JOIN account a ON a.id=s.account WHERE s.id=?',
        tekst(body.id, 1400),
      ).first();
      if (!s) nee(404, 'Dit account bestaat niet meer');
      if (
        !(await klopt(
          { clientData: body.clientData, authData: body.authData, handtekening: tekst(body.handtekening) },
          s,
        ).catch(() => false))
      )
        nee(400, 'Inloggen is niet gelukt');
      if ((u.teller || s.teller) && u.teller <= s.teller) nee(400, 'Inloggen is niet gelukt'); // teruglopende teller: een gekopieerde sleutel
      await q('UPDATE sleutel SET teller=? WHERE id=?', u.teller, body.id).run();
      return sessie({ id: s.id, naam: s.naam });
    },
    async uitloggen() {
      const k = uitKoekje(request);
      if (k) await q('DELETE FROM sessie WHERE hash=?', await hash(k)).run();
      return antwoord({}, 200, koekje('', 0));
    },
    async verwijder() {
      const a = await ik();
      await db.batch([q('DELETE FROM potje WHERE van=?', a.id), q('DELETE FROM account WHERE id=?', a.id)]);
      return antwoord({}, 200, koekje('', 0));
    },
    async naam(body) {
      const a = await ik();
      await limiet('naam' + a.id, 20, DAG);
      let naam;
      try {
        naam = naamVan(body.naam);
      } catch {
        nee(400, 'Vul een naam in van hooguit 18 tekens');
      }
      await q('UPDATE account SET naam=? WHERE id=?', naam, a.id).run();
      return antwoord({ account: { id: a.id, naam } });
    },
    async uitnodiging() {
      const a = await ik();
      await limiet('uit' + a.id, 40, DAG);
      const c = code(16);
      const id = nieuwId();
      await q('INSERT INTO uitnodiging VALUES (?,?,?,?)', await hash(c), id, a.id, nu + 7 * DAG).run();
      return antwoord({ code: c, id });
    },
    async 'uitnodiging/bekijk'(body) {
      await limiet('kijk' + ip, 60, UUR);
      return antwoord(
        (await q(
          'SELECT a.naam FROM uitnodiging u JOIN account a ON a.id=u.account WHERE u.hash=? AND u.tot>?',
          await hash(tekst(body.code, 60)),
          nu,
        ).first()) || nee(404, 'Deze uitnodiging is al gebruikt of verlopen'),
      );
    },
    async 'uitnodiging/aan'(body) {
      const a = await ik();
      await limiet('aan' + a.id, 40, DAG);
      if ((await vrienden(a.id)).length >= 100) nee(400, 'Je hebt al honderd spelers gekoppeld');
      const h = await hash(tekst(body.code, 60));
      const u =
        (await q('SELECT account FROM uitnodiging WHERE hash=? AND tot>?', h, nu).first()) ||
        nee(404, 'Deze uitnodiging is al gebruikt of verlopen');
      if (u.account === a.id) nee(400, 'Dit is je eigen uitnodiging');
      const w =
        (await q('DELETE FROM uitnodiging WHERE hash=? RETURNING id', h).first()) ||
        nee(404, 'Deze uitnodiging is al gebruikt of verlopen');
      await db.batch([
        q('INSERT OR REPLACE INTO vriend VALUES (?,?,?)', u.account, a.id, w.id),
        q('INSERT OR REPLACE INTO vriend VALUES (?,?,NULL)', a.id, u.account),
      ]);
      return antwoord({ van: u.account });
    },
    async 'vriend/weg'(body) {
      const a = await ik();
      const b = tekst(body.id, 32);
      await q('DELETE FROM vriend WHERE (account=?1 AND ander=?2) OR (account=?2 AND ander=?1)', a.id, b).run();
      return antwoord({});
    },
    /** Laat weten dat je er bent. Terug: welke vrienden er zijn, en of iemand je uitdaagt. */
    async online(body) {
      const a = await ik();
      const bezet = body.bezet ? 1 : 0;
      const op = body.weg ? 0 : nu;
      await q(
        'INSERT INTO aanwezig VALUES (?1,?2,?3) ON CONFLICT(account) DO UPDATE SET op=?2, bezet=?3 WHERE ?2=0 OR op<?2-20000 OR bezet<>?3',
        a.id,
        op,
        bezet,
      ).run();
      if (body.weg) return antwoord({});
      const { results } = await q(
        'SELECT w.account AS id, w.op, w.bezet FROM vriend v JOIN aanwezig w ON w.account=v.ander WHERE v.account=? AND w.op>?',
        a.id,
        nu - WEG,
      ).all();
      const vraag = await q(
        "SELECT d.id, d.van, d.spel FROM duel d JOIN vriend v ON v.account=d.naar AND v.ander=d.van WHERE d.naar=? AND d.stand='vraag' AND d.op>? ORDER BY d.op DESC LIMIT 1",
        a.id,
        nu - VRAAG,
      ).first();
      const online = results.filter(w => w.op > nu - (w.bezet ? WEG : ONLINE));
      return antwoord({
        online: online.map(w => ({ id: w.id, bezet: !!w.bezet })),
        vraag: vraag && { id: vraag.id, van: vraag.van, spel: JSON.parse(vraag.spel) },
      });
    },
    async 'duel/nieuw'(body) {
      const a = await ik();
      await limiet('duel' + a.id, 100, DAG);
      const naar = tekst(body.naar, 32);
      let spel;
      try {
        spel = schoonSpel(body.spel);
      } catch {
        nee(400, 'Onjuist spel');
      }
      if (!(await q('SELECT 1 FROM vriend WHERE account=? AND ander=?', a.id, naar).first()))
        nee(403, 'Jullie zijn niet gekoppeld');
      // Daagt de ander jou net ook uit, dan beginnen jullie meteen aan dat potje.
      const al = await q(
        "UPDATE duel SET stand='speelt', op=?1 WHERE van=?2 AND naar=?3 AND stand='vraag' AND op>?4 RETURNING id, spel",
        nu,
        naar,
        a.id,
        nu - VRAAG,
      ).first();
      if (al) return antwoord({ id: al.id, van: naar, spel: JSON.parse(al.spel) });
      const id = nieuwId();
      await db.batch([
        q("DELETE FROM duel WHERE op<? OR (van=? AND stand='vraag')", nu - 2 * DAG, a.id),
        q("INSERT INTO duel VALUES (?,?,?,?,'vraag',?,0,NULL,'[]')", id, a.id, naar, nu, JSON.stringify(spel)),
      ]);
      return antwoord({ id });
    },
    async 'duel/antwoord'(body) {
      const a = await ik();
      const stand = body.ja ? 'speelt' : 'nee';
      const d =
        (await q(
          "UPDATE duel SET stand=?, op=? WHERE id=? AND naar=? AND stand='vraag' AND op>? RETURNING id, van, spel",
          stand,
          nu,
          tekst(body.id, 32),
          a.id,
          nu - VRAAG,
        ).first()) || nee(404, 'Deze uitdaging geldt niet meer');
      return antwoord({ id: d.id, van: d.van, spel: JSON.parse(d.spel) });
    },
    /** Hoe staat het ervoor? De worpen gaan alleen mee als er iets is veranderd. */
    async 'duel/stand'(body) {
      const a = await ik();
      const d = await mijnDuel(a, body.id);
      const uit = { stand: d.stand, nr: d.nr, door: d.door };
      uit.weg = (await teken(d.van === a.id ? d.naar : d.van)) < nu - WEG;
      if (d.nr !== body.nr) uit.worpen = JSON.parse(d.worpen);
      return antwoord(uit);
    },
    /** Zet worpen neer vanaf een plek in de lijst. Dat lukt alleen als je de laatste stand kent. */
    async 'duel/zet'(body) {
      const a = await ik();
      const d = await mijnDuel(a, body.id);
      if (d.stand !== 'speelt') nee(410, 'Dit potje is gestopt');
      let bij;
      try {
        bij = schoonWorpen(body.bij);
      } catch {
        nee(400, 'Onjuiste worp');
      }
      const worpen = JSON.parse(d.worpen);
      if (!Number.isInteger(body.vanaf) || body.vanaf < 0 || body.vanaf > worpen.length) nee(409, 'De stand is veranderd');
      worpen.splice(body.vanaf, Infinity, ...bij);
      if (worpen.length > MAX_WORPEN) nee(400, 'Dit potje is te lang');
      const r = await q(
        "UPDATE duel SET worpen=?, nr=nr+1, door=?, op=? WHERE id=? AND nr=? AND stand='speelt' RETURNING nr",
        JSON.stringify(worpen),
        a.id,
        nu,
        d.id,
        Number(body.nr),
      ).first();
      return antwoord(r || nee(409, 'De stand is veranderd'));
    },
    async 'duel/stop'(body) {
      const a = await ik();
      await q(
        "UPDATE duel SET stand='gestopt', op=?1, door=?2 WHERE id=?3 AND (van=?2 OR naar=?2) AND stand IN ('vraag','speelt')",
        nu,
        a.id,
        tekst(body.id, 32),
      ).run();
      return antwoord({});
    },
    async potje(body) {
      const a = await ik();
      await limiet('potje' + a.id, 300, DAG);
      let p;
      try {
        p = schoonPotje(body);
      } catch {
        nee(400, 'Onjuist potje');
      }
      const mag = new Set((await vrienden(a.id)).map(v => v.id));
      const voor = p.players.map(s => s.acc).filter(x => x && x !== a.id && mag.has(x));
      for (const s of p.players) if (s.acc && s.acc !== a.id && !mag.has(s.acc)) delete s.acc; // alleen wie gekoppeld is
      const data = JSON.stringify(p);
      if (voor.length)
        await db.batch(
          voor.map(v =>
            q('INSERT OR IGNORE INTO potje (voor,van,id,op,data) VALUES (?,?,?,?,?)', v, a.id, p.id, nu, data),
          ),
        );
      return antwoord({ naar: voor.length });
    },
  };
  /** Bewaart je eigen potjes, haalt ze weg, of bewaart je spelers en instellingen. */
  POST.bewaar = async body => {
    const a = await ik();
    await limiet('bewaar' + a.id, 600, DAG);
    if (body.stand) {
      const oud = Number(body.op) || 0;
      // Alleen als dit toestel de laatste stand kent. Anders haalt het die eerst op.
      const r = await q(
        'INSERT INTO stand SELECT ?1,?2,?3 WHERE ?4=0 OR EXISTS (SELECT 1 FROM stand WHERE account=?1) ON CONFLICT(account) DO UPDATE SET op=MAX(?2,op+1), data=?3 WHERE op=?4 RETURNING op',
        a.id,
        nu,
        tekst(body.stand, 1e5),
        oud,
      ).first();
      return antwoord({ op: r?.op || 0 });
    }
    const potjes = Array.isArray(body.potjes) ? body.potjes : [];
    const weg = Array.isArray(body.weg) ? body.weg : [];
    if (potjes.length + weg.length > 20) nee(400, 'Te veel tegelijk');
    let rijen;
    try {
      rijen = potjes.map(schoonEigen).map(p => [p.id, JSON.stringify(p)]);
    } catch {
      nee(400, 'Onjuist potje');
    }
    for (const id of weg) rijen.push([tekst(id, 64), null]);
    // Vervangen geeft een nieuw nummer, zodat je andere toestellen het ook zien.
    if (rijen.length)
      await db.batch(rijen.map(([id, data]) => q('INSERT OR REPLACE INTO archief (account,id,data) VALUES (?,?,?)', a.id, id, data)));
    return antwoord({});
  };
  const GET = {
    /** Alles wat je bewaarde na een bepaald nummer. Een potje zonder inhoud is verwijderd. */
    async bewaard() {
      const a = await ik();
      const na = Number(url.searchParams.get('na')) || 0;
      const op = Number(url.searchParams.get('op')) || 0;
      const s = await q('SELECT op, data FROM stand WHERE account=?', a.id).first();
      const r = await q('SELECT nr, id, data FROM archief WHERE account=? AND nr>? ORDER BY nr LIMIT 50', a.id, na).all();
      const uit = {
        op: s?.op || 0,
        potjes: r.results.map(p => ({ nr: p.nr, id: p.id, potje: JSON.parse(p.data) })),
      };
      if (s && s.op !== op) uit.stand = s.data;
      if (!s && !na) {
        const e = await q('SELECT data FROM potje WHERE van=? GROUP BY id ORDER BY op DESC LIMIT 400', a.id).all();
        if (e.results.length) uit.eerder = e.results.map(p => JSON.parse(p.data));
        uit.vrienden = await vrienden(a.id);
      }
      return antwoord(uit);
    },
    async nieuws() {
      const a = await ik();
      const na = Number(url.searchParams.get('na')) || 0;
      const r = (await q('SELECT nr, van, data FROM potje WHERE voor=? AND nr>? ORDER BY nr LIMIT 50', a.id, na).all())
        .results;
      return antwoord({
        ik: a,
        vrienden: await vrienden(a.id),
        potjes: r.map(p => ({ nr: p.nr, van: p.van, potje: JSON.parse(p.data) })),
      });
    },
  };
  try {
    const m = request.method;
    const f = m === 'POST' ? Object.hasOwn(POST, pad) && POST[pad] : m === 'GET' && Object.hasOwn(GET, pad) && GET[pad];
    if (!f) nee(404, 'Niet gevonden');
    if (m === 'GET') return await f();
    if (
      request.headers.get('origin') !== url.origin ||
      !/^application\/json/.test(request.headers.get('content-type') || '')
    )
      nee(403, 'Niet toegestaan');
    const t = await request.text();
    if (t.length > (pad === 'bewaar' ? 3e5 : 20000)) nee(413, 'Te groot');
    let body;
    try {
      body = JSON.parse(t);
    } catch {
      nee(400, 'Onjuist verzoek');
    }
    return await f(body && typeof body === 'object' ? body : {});
  } catch (e) {
    if (e instanceof Fout) return antwoord({ fout: e.message }, e.status);
    console.error(e);
    return antwoord({ fout: 'Er ging iets mis op de server' }, 500);
  }
}
