/**
 * Le client CalDAV de l'agenda (Nextcloud) : la liste des calendriers de la personne, les étiquettes
 * (ETag) de leurs événements, la lecture par lots, l'envoi et la suppression conditionnels.
 *
 * Sûreté :
 *  - le mot de passe d'application n'est lu qu'au moment de l'appel (`motDePasse()`), ne part que
 *    dans l'en-tête Authorization, et jamais vers une autre origine que celle réglée : toute adresse
 *    rendue par le serveur est résolue puis vérifiée (même origine, sous le dossier des calendriers
 *    de l'utilisateur) avant d'être appelée ; aucune redirection n'est suivie ;
 *  - les réponses sont bornées (4 Mo par réponse, 512 Ko par événement) et lues avec un délai ;
 *  - aucune erreur ne porte le mot de passe ni un contenu d'événement : seulement un statut.
 *
 * Le XML de WebDAV est lu par un petit lecteur borné (préfixes d'espaces de noms retirés), sans
 * dépendance : il ne sert qu'aux réponses « multistatus » de PROPFIND et REPORT.
 */

export class CalDavErreur extends Error {
  constructor(message: string, readonly statut?: number) {
    super(message);
  }
}

export interface CalDavOptions {
  /** L'adresse de Nextcloud (https://…), sans le chemin de WebDAV. */
  base: string;
  utilisateur: string;
  motDePasse: () => string | undefined;
  fetch?: typeof fetch;
  delaiMs?: number;
}

export interface CalendrierDistant {
  /** Le chemin du calendrier, toujours sous le dossier des calendriers de l'utilisateur. */
  href: string;
  nom: string;
  couleur?: string;
  ctag?: string;
  synctoken?: string;
  /** L'utilisateur peut-il y écrire (droit WebDAV « write » ou « write-content ») ? */
  ecriture: boolean;
}

export interface ObjetDistant {
  href: string;
  etag: string;
  ics?: string;
}

export const REPONSE_MAX = 4 * 1024 * 1024;
export const ICS_MAX = 512 * 1024;
/** Les événements lus par requête « multiget ». */
export const LOT = 50;

const DAV_PROPS_CALENDRIERS = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:oc="http://apple.com/ns/ical/">
  <d:prop><d:resourcetype/><d:displayname/><cs:getctag/><d:sync-token/><d:current-user-privilege-set/><c:supported-calendar-component-set/><oc:calendar-color/></d:prop>
</d:propfind>`;
const DAV_PROPS_ETAGS = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/><d:getcontenttype/></d:prop></d:propfind>`;

const ENTITES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
/** Le texte d'un élément XML : CDATA ou entités décodées. */
export function texteXml(v: string): string {
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(v);
  if (cdata) return cdata[1];
  return v.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return ENTITES[e] ?? m;
  });
}

/** Le XML sans préfixes d'espaces de noms (`<d:href>` → `<href>`). */
function sansPrefixes(xml: string): string {
  return xml.replace(/<(\/?)[A-Za-z][\w.-]*:/g, "<$1");
}

/** Le contenu (brut) du premier élément `nom`, ou undefined ; un élément vide `<nom/>` rend "". */
function element(xml: string, nom: string): string | undefined {
  const m = new RegExp(`<${nom}(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</${nom}\\s*>)`).exec(xml);
  return m ? (m[1] ?? "") : undefined;
}

export interface ReponseDav {
  href: string;
  /** Les propriétés trouvées (statut 200), brutes. */
  props: string;
}

/** Les réponses d'un « multistatus » : chaque href et ses propriétés en 200. */
export function lireMultistatus(xml: string): ReponseDav[] {
  const x = sansPrefixes(xml);
  const out: ReponseDav[] = [];
  const re = /<response(?:\s[^>]*)?>([\s\S]*?)<\/response\s*>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(x))) {
    const corps = m[1];
    const href = element(corps, "href");
    if (href === undefined) continue;
    let props = "";
    const rp = /<propstat(?:\s[^>]*)?>([\s\S]*?)<\/propstat\s*>/g;
    let p: RegExpExecArray | null;
    while ((p = rp.exec(corps))) {
      const statut = element(p[1], "status") ?? "";
      if (/\s200\s/.test(` ${statut} `) || /HTTP\/[\d.]+\s+200/.test(statut)) props += element(p[1], "prop") ?? "";
    }
    out.push({ href: texteXml(href.trim()), props });
  }
  return out;
}

const echapperXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export class CalDav {
  private readonly origine: string;
  /** Le dossier des calendriers de l'utilisateur, encodé, finissant par « / ». */
  readonly dossier: string;
  private readonly f: typeof fetch;
  private readonly delai: number;

  constructor(private readonly o: CalDavOptions) {
    const u = new URL(o.base);
    if (u.username || u.password) throw new CalDavErreur("adresse de Nextcloud refusée");
    this.origine = u.origin;
    const racine = u.pathname.replace(/\/+$/, "");
    this.dossier = `${racine}/remote.php/dav/calendars/${encodeURIComponent(o.utilisateur)}/`;
    this.f = o.fetch ?? fetch;
    this.delai = o.delaiMs ?? 20_000;
  }

  /** Une adresse rendue par le serveur, vérifiée : même origine, sous le dossier des calendriers. */
  chemin(href: string): string {
    let u: URL;
    try {
      u = new URL(href, this.origine);
    } catch {
      throw new CalDavErreur("adresse illisible");
    }
    // Une seule écriture pour un même chemin (« %40 » ou « @ ») : chaque segment décodé puis réencodé.
    let segments: string[];
    try {
      segments = u.pathname.split("/").map((x) => decodeURIComponent(x));
    } catch {
      throw new CalDavErreur("adresse illisible");
    }
    const p = segments.map((x) => encodeURIComponent(x)).join("/");
    if (u.origin !== this.origine || !p.startsWith(this.dossier) || segments.some((x) => x === "." || x === ".." || x.includes("/")) || u.search || u.hash) {
      throw new CalDavErreur("adresse hors des calendriers");
    }
    return p;
  }

  private async appel(methode: string, chemin: string, entetes: Record<string, string>, corps?: string): Promise<{ statut: number; texte: string; etag?: string }> {
    const mdp = this.o.motDePasse();
    if (!mdp) throw new CalDavErreur("mot de passe d'application non réglé");
    const auth = Buffer.from(`${this.o.utilisateur}:${mdp}`, "utf8").toString("base64");
    let r: Response;
    try {
      r = await this.f(this.origine + this.chemin(chemin), {
        method: methode,
        headers: { Authorization: `Basic ${auth}`, ...entetes, ...(corps !== undefined ? { "Content-Type": entetes["Content-Type"] ?? "application/xml; charset=utf-8" } : {}) },
        body: corps,
        redirect: "error",
        signal: AbortSignal.timeout(this.delai),
      });
    } catch (e) {
      if (e instanceof CalDavErreur) throw e;
      throw new CalDavErreur("Nextcloud injoignable");
    }
    const texte = await lireBorne(r, REPONSE_MAX);
    if (r.status === 401 || r.status === 403) {
      if (methode === "PROPFIND" || methode === "REPORT") throw new CalDavErreur(r.status === 401 ? "identifiants refusés" : "accès refusé", r.status);
    }
    return { statut: r.status, texte, etag: r.headers.get("etag") ?? undefined };
  }

  /** Les calendriers d'événements de l'utilisateur. */
  async calendriers(): Promise<CalendrierDistant[]> {
    const r = await this.appel("PROPFIND", this.dossier, { Depth: "1" }, DAV_PROPS_CALENDRIERS);
    if (r.statut !== 207) throw new CalDavErreur(`liste des calendriers : HTTP ${r.statut}`, r.statut);
    const out: CalendrierDistant[] = [];
    for (const x of lireMultistatus(r.texte)) {
      const type = element(x.props, "resourcetype") ?? "";
      if (!/<calendar[\s/>]/.test(type)) continue;
      const comps = element(x.props, "supported-calendar-component-set");
      if (comps !== undefined && comps.trim() && !/name\s*=\s*["']VEVENT["']/i.test(comps)) continue;
      let href: string;
      try {
        href = this.chemin(x.href);
      } catch {
        continue;
      }
      if (href === this.dossier) continue;
      const priv = element(x.props, "current-user-privilege-set") ?? "";
      const couleur = texteXml(element(x.props, "calendar-color") ?? "").trim().slice(0, 7);
      const nom = texteXml(element(x.props, "displayname") ?? "").trim() || decodeURIComponent(href.slice(this.dossier.length).replace(/\/$/, ""));
      const ctag = texteXml(element(x.props, "getctag") ?? "").trim();
      const synctoken = texteXml(element(x.props, "sync-token") ?? "").trim();
      out.push({
        href: href.endsWith("/") ? href : `${href}/`, nom: nom.slice(0, 60),
        ...(/^#[0-9A-Fa-f]{6}$/.test(couleur) ? { couleur: couleur.toUpperCase() } : {}),
        ...(ctag ? { ctag: ctag.slice(0, 200) } : {}), ...(synctoken ? { synctoken: synctoken.slice(0, 200) } : {}),
        ecriture: /<(write|write-content|all)[\s/>]/.test(priv),
      });
    }
    return out;
  }

  /** Les événements d'un calendrier : leur chemin et leur étiquette (sans contenu). */
  async etiquettes(calendrier: string): Promise<ObjetDistant[]> {
    const r = await this.appel("PROPFIND", calendrier, { Depth: "1" }, DAV_PROPS_ETAGS);
    if (r.statut !== 207) throw new CalDavErreur(`étiquettes : HTTP ${r.statut}`, r.statut);
    const out: ObjetDistant[] = [];
    for (const x of lireMultistatus(r.texte)) {
      const etag = texteXml(element(x.props, "getetag") ?? "").trim();
      if (!etag) continue;
      const type = element(x.props, "getcontenttype") ?? "";
      if (type && !/text\/calendar/i.test(type)) continue;
      try {
        const href = this.chemin(x.href);
        if (href.startsWith(calendrier) && href !== calendrier) out.push({ href, etag: etag.slice(0, 200) });
      } catch {
        // une adresse hors des calendriers : ignorée
      }
    }
    return out;
  }

  /** Le contenu de quelques événements (REPORT calendar-multiget), par lots de `LOT`. */
  async lire(calendrier: string, hrefs: string[]): Promise<ObjetDistant[]> {
    const out: ObjetDistant[] = [];
    for (let i = 0; i < hrefs.length; i += LOT) {
      const lot = hrefs.slice(i, i + LOT).map((h) => this.chemin(h));
      const corps = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop>${lot.map((h) => `<d:href>${echapperXml(h)}</d:href>`).join("")}</c:calendar-multiget>`;
      const r = await this.appel("REPORT", calendrier, { Depth: "1" }, corps);
      if (r.statut !== 207) throw new CalDavErreur(`lecture : HTTP ${r.statut}`, r.statut);
      for (const x of lireMultistatus(r.texte)) {
        const ics = texteXml(element(x.props, "calendar-data") ?? "");
        const etag = texteXml(element(x.props, "getetag") ?? "").trim();
        if (!ics || !etag || Buffer.byteLength(ics, "utf8") > ICS_MAX) continue;
        try {
          const href = this.chemin(x.href);
          if (lot.includes(href)) out.push({ href, etag: etag.slice(0, 200), ics });
        } catch {
          // ignorée
        }
      }
    }
    return out;
  }

  /**
   * Envoie un événement : `etag` connu → seulement s'il n'a pas changé (If-Match) ; sinon seulement
   * s'il n'existe pas (If-None-Match). Rend la nouvelle étiquette (absente si le serveur ne la donne pas),
   * ou « conflit » (412), ou « refuse » (403 : calendrier en lecture seule).
   */
  async envoyer(href: string, ics: string, etag?: string): Promise<{ etag?: string } | "conflit" | "refuse"> {
    const r = await this.appel("PUT", href, { ...(etag ? { "If-Match": etag } : { "If-None-Match": "*" }), "Content-Type": "text/calendar; charset=utf-8" }, ics);
    if (r.statut === 412) return "conflit";
    if (r.statut === 403) return "refuse";
    if (r.statut === 401) throw new CalDavErreur("identifiants refusés", 401);
    if (r.statut !== 201 && r.statut !== 204 && r.statut !== 200) throw new CalDavErreur(`envoi : HTTP ${r.statut}`, r.statut);
    return r.etag ? { etag: r.etag.slice(0, 200) } : {};
  }

  /** Supprime un événement s'il n'a pas changé : « ok » (ou déjà absent), « conflit », « refuse ». */
  async effacer(href: string, etag?: string): Promise<"ok" | "conflit" | "refuse"> {
    const r = await this.appel("DELETE", href, etag ? { "If-Match": etag } : {});
    if (r.statut === 412) return "conflit";
    if (r.statut === 403) return "refuse";
    if (r.statut === 401) throw new CalDavErreur("identifiants refusés", 401);
    if (r.statut === 404 || r.statut === 410 || r.statut === 204 || r.statut === 200) return "ok";
    throw new CalDavErreur(`suppression : HTTP ${r.statut}`, r.statut);
  }
}

/** Le corps d'une réponse, `max` octets au plus (au-delà : erreur, la lecture est coupée). */
async function lireBorne(r: Response, max: number): Promise<string> {
  if (!r.body) return "";
  const lecteur = r.body.getReader();
  const morceaux: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) {
      await lecteur.cancel().catch(() => undefined);
      throw new CalDavErreur("réponse trop grosse");
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux).toString("utf8");
}
