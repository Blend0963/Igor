/**
 * Un faux Nextcloud pour les essais de l'agenda : un serveur HTTP en mémoire qui répond à PROPFIND,
 * REPORT (calendar-multiget), PUT et DELETE comme le WebDAV de Nextcloud, avec étiquettes (ETag),
 * conditions If-Match / If-None-Match, calendriers en lecture seule et un mot de passe. Essais seulement.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";

export interface FauxCalendrier {
  nom: string;
  couleur?: string;
  ecriture: boolean;
  /** VEVENT par défaut ; « VTODO » pour une liste de tâches (à ignorer). */
  composant?: "VEVENT" | "VTODO";
  ctag: number;
  objets: Map<string, { etag: string; ics: string }>;
}

export interface FauxNextcloud {
  base: string;
  /** Les calendriers, par chemin complet (« /remote.php/dav/calendars/<u>/<nom>/ »). */
  calendriers: Map<string, FauxCalendrier>;
  dossier: string;
  requetes: Array<{ methode: string; chemin: string; auth: string | undefined; ifMatch?: string; ifNoneMatch?: string }>;
  enPanne: boolean;
  ajouter(cal: string, nom: string, ics: string): string;
  close(): Promise<void>;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function fauxNextcloud(utilisateur: string, motDePasse: string): Promise<FauxNextcloud> {
  const dossier = `/remote.php/dav/calendars/${utilisateur}/`;
  const calendriers = new Map<string, FauxCalendrier>();
  const requetes: FauxNextcloud["requetes"] = [];
  let n = 0;
  const etiquette = () => `"e${++n}"`;
  const attendu = "Basic " + Buffer.from(`${utilisateur}:${motDePasse}`).toString("base64");
  const etat = { enPanne: false };

  const multistatus = (reponses: string[]) =>
    `<?xml version="1.0"?>\n<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:x1="http://apple.com/ns/ical/">${reponses.join("")}</d:multistatus>`;
  const reponse = (href: string, props: string) =>
    `<d:response><d:href>${esc(href)}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat><d:propstat><d:prop><d:inconnu/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>`;

  const serveur = http.createServer((req, res) => {
    const morceaux: Buffer[] = [];
    req.on("data", (c: Buffer) => morceaux.push(c));
    req.on("end", () => {
      const corps = Buffer.concat(morceaux).toString("utf8");
      const chemin = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
      requetes.push({ methode: req.method ?? "", chemin, auth: req.headers.authorization, ifMatch: req.headers["if-match"] as string | undefined, ifNoneMatch: req.headers["if-none-match"] as string | undefined });
      if (etat.enPanne) { res.destroy(); return; }
      if (req.headers.authorization !== attendu) { res.writeHead(401).end(); return; }
      const cal = [...calendriers.entries()].find(([h]) => chemin.startsWith(h));
      if (req.method === "PROPFIND" && chemin === dossier) {
        const lignes = [reponse(dossier, "<d:resourcetype><d:collection/></d:resourcetype>")];
        for (const [h, c] of calendriers) {
          lignes.push(reponse(h, `<d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><d:displayname>${esc(c.nom)}</d:displayname>`
            + `<cs:getctag>ctag-${c.ctag}</cs:getctag><d:sync-token>tok-${c.ctag}</d:sync-token>`
            + `<d:current-user-privilege-set><d:privilege><d:read/></d:privilege>${c.ecriture ? "<d:privilege><d:write/></d:privilege>" : ""}</d:current-user-privilege-set>`
            + `<cal:supported-calendar-component-set><cal:comp name="${c.composant ?? "VEVENT"}"/></cal:supported-calendar-component-set>`
            + (c.couleur ? `<x1:calendar-color>${c.couleur}FF</x1:calendar-color>` : "")));
        }
        // Une adresse d'ailleurs, que le client doit ignorer.
        lignes.push(reponse("https://ailleurs.example/remote.php/dav/calendars/x/", "<d:resourcetype><cal:calendar/></d:resourcetype>"));
        res.writeHead(207, { "Content-Type": "application/xml" }).end(multistatus(lignes));
        return;
      }
      if (!cal) { res.writeHead(404).end(); return; }
      const [hc, c] = cal;
      if (req.method === "PROPFIND" && chemin === hc) {
        const lignes = [reponse(hc, "<d:resourcetype><d:collection/><cal:calendar/></d:resourcetype>")];
        for (const [h, o] of c.objets) lignes.push(reponse(h, `<d:getetag>${esc(o.etag)}</d:getetag><d:getcontenttype>text/calendar; charset=utf-8; component=vevent</d:getcontenttype>`));
        res.writeHead(207).end(multistatus(lignes));
        return;
      }
      if (req.method === "REPORT") {
        const hrefs = [...corps.matchAll(/<d:href>([^<]*)<\/d:href>/g)].map((m) => decodeURIComponent(m[1].replace(/&amp;/g, "&")));
        const lignes = hrefs.flatMap((h) => {
          const o = c.objets.get(h);
          return o ? [reponse(h, `<d:getetag>${esc(o.etag)}</d:getetag><cal:calendar-data>${esc(o.ics)}</cal:calendar-data>`)] : [];
        });
        res.writeHead(207).end(multistatus(lignes));
        return;
      }
      const o = c.objets.get(chemin);
      const im = req.headers["if-match"], inm = req.headers["if-none-match"];
      if ((im && (!o || o.etag !== im)) || (inm === "*" && o)) { res.writeHead(412).end(); return; }
      if (req.method === "PUT") {
        if (!c.ecriture) { res.writeHead(403).end(); return; }
        const etag = etiquette();
        c.objets.set(chemin, { etag, ics: corps });
        c.ctag++;
        res.writeHead(o ? 204 : 201, { ETag: etag }).end();
        return;
      }
      if (req.method === "DELETE") {
        if (!c.ecriture) { res.writeHead(403).end(); return; }
        if (!o) { res.writeHead(404).end(); return; }
        c.objets.delete(chemin);
        c.ctag++;
        res.writeHead(204).end();
        return;
      }
      res.writeHead(405).end();
    });
  });
  serveur.listen(0, "127.0.0.1");
  await new Promise((r) => serveur.once("listening", r));
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  return {
    base, calendriers, dossier, requetes,
    get enPanne() { return etat.enPanne; },
    set enPanne(v: boolean) { etat.enPanne = v; },
    ajouter(cal: string, nom: string, ics: string) {
      const c = calendriers.get(cal)!;
      const h = `${cal}${nom}.ics`;
      c.objets.set(h, { etag: etiquette(), ics });
      c.ctag++;
      return h;
    },
    close: () => new Promise((r) => { serveur.closeAllConnections(); serveur.close(() => r()); }),
  };
}

/** Un VEVENT simple, en heure de Paris. */
export function vevent(uid: string, titre: string, debut: string, fin: string): string {
  const v = (s: string) => s.replace(/[-:]/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Faux//FR", "BEGIN:VEVENT", `UID:${uid}`, "DTSTAMP:20261201T000000Z",
    `DTSTART;TZID=Europe/Paris:${v(debut)}00`, `DTEND;TZID=Europe/Paris:${v(fin)}00`, `SUMMARY:${titre}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
