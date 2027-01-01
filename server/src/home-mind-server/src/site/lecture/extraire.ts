/**
 * Le mode lecture (croquis 130, planche 2) : une page HTML réduite à son texte, ses intertitres, ses images et
 * ses liens, réaffichée aux couleurs d'Igor. Rien de la page n'est exécuté ni interprété en HTML par l'écran : il
 * reçoit des blocs de texte (posés en `textContent`), des liens https absolus et des images désignées par un
 * identifiant du relais (jamais l'adresse d'origine).
 *
 * Sans dépendance : un découpage borné des balises, après avoir retiré les scripts, les styles, les cadres, les
 * formulaires, les menus et les pieds de page. Bornes : 300 blocs, 60 000 caractères, 30 images, 200 liens.
 */
import { premierBloc, remplacerBlocs } from "../../utils/blocs.js";

export const BLOCS_MAX = 300;
export const TEXTE_MAX = 60_000;
export const IMAGES_MAX = 30;
export const LIENS_MAX = 200;

export type Segment = { t: string; lien?: string };
export type Bloc =
  | { g: "titre"; n: 1 | 2 | 3; t: string }
  | { g: "para"; s: Segment[]; puce?: true; citation?: true }
  | { g: "image"; src: string; alt?: string };

export type Nature = "article" | "video" | "compte" | "vide";

export interface PageLue {
  url: string;
  site: string;
  titre: string;
  langue?: string;
  blocs: Bloc[];
  nature: Nature;
  /** Le texte seul, pour « Lire à voix haute » et « Résumer » (jamais envoyé sans geste). */
  texte: string;
}

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", ugrave: "ù", icirc: "î", iuml: "ï", euml: "ë", oelig: "œ", laquo: "«", raquo: "»", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", ndash: "–", mdash: "—", deg: "°", euro: "€", copy: "©", middot: "·" };

export function decoder(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
    }
    return ENTITES[e.toLowerCase()] ?? m;
  });
}

const INVISIBLES = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g;
const net = (s: string) => decoder(s).replace(INVISIBLES, "").replace(/\s+/g, " ");

function attribut(attrs: string, nom: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${nom}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs);
  return m ? decoder(m[1] ?? m[2] ?? m[3] ?? "").trim() : undefined;
}

/** Une adresse https absolue, résolue contre la page, ou undefined. */
function absolue(href: string | undefined, base: URL): string | undefined {
  if (!href || /^\s*(javascript|data|vbscript|file|mailto|tel):/i.test(href)) return undefined;
  try {
    const u = new URL(href, base);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    return u.toString().slice(0, 2000);
  } catch { return undefined; }
}

const SAUTES = ["script", "style", "noscript", "template", "svg", "iframe", "object", "embed", "form", "nav", "footer", "aside", "button", "select", "textarea", "canvas", "math", "dialog"];

export function extraire(html: string, adresse: string): PageLue {
  const base = new URL(adresse);
  // Toutes les recherches de cette fonction sont linéaires (utils/blocs.ts) :
  // une page hostile de 2 Mo ne doit pas occuper le cœur pendant des minutes.
  let h = remplacerBlocs(html.slice(0, 2 * 1024 * 1024), /<!--[\s\S]*?-->/g, /-->/g, " ");
  const meta = (nom: string) => {
    const re = new RegExp(`<meta[^<>]+(?:property|name)\\s*=\\s*["']${nom}["'][^<>]*>`, "i");
    const m = re.exec(h);
    return m ? attribut(m[0], "content") : undefined;
  };
  const ogType = (meta("og:type") ?? "").toLowerCase();
  const titreBrut = meta("og:title") ?? (premierBloc(h, /<title[^<>]*>([\s\S]*?)<\/title>/i, /<\/title>/gi)?.[1] ?? "");
  const titre = net(titreBrut).trim().slice(0, 200) || base.hostname;
  const langue = /<html[^<>]*\slang\s*=\s*["']?([a-zA-Z-]{2,10})/i.exec(h)?.[1]?.toLowerCase();
  const compte = /<input[^<>]+type\s*=\s*["']?password/i.test(h);
  for (const t of SAUTES) h = remplacerBlocs(h, new RegExp(`<${t}\\b[\\s\\S]*?<\\/${t}\\s*>`, "gi"), new RegExp(`<\\/${t}\\s*>`, "gi"), " ");
  h = remplacerBlocs(h, /<header\b[\s\S]*?<\/header\s*>/gi, /<\/header\s*>/gi, (m) => (/<h1/i.test(m) ? m : " "));
  const dedans = (nom: string) => premierBloc(h, new RegExp(`<${nom}\\b[^<>]*>([\\s\\S]*)<\\/${nom}>`, "i"), new RegExp(`<\\/${nom}>`, "gi"))?.[1];
  // La boucle des balises garde « [^>]* » (un attribut peut contenir « < ») : elle reste linéaire parce que chaque « < »
  // de ce texte a un « > » après lui ; ce qui suit le dernier « > » n'est que du texte.
  const brut = dedans("article") ?? dedans("main") ?? dedans("body") ?? h;
  const dernier = brut.lastIndexOf(">") + 1;
  const corps = brut.slice(0, dernier) + brut.slice(dernier).replace(/</g, " ");

  const blocs: Bloc[] = [];
  let total = 0, images = 0, liens = 0;
  let courant: Segment[] = [];
  let mode: { puce?: true; citation?: true } = {};
  let titreN: 1 | 2 | 3 | 0 = 0;
  let titreTxt = "";
  let lien: string | undefined;
  const plein = () => blocs.length >= BLOCS_MAX || total >= TEXTE_MAX;
  const fermer = () => {
    const s = courant.map((x) => ({ ...x, t: x.t })).filter((x) => x.t.trim());
    if (s.length) {
      s[0].t = s[0].t.replace(/^\s+/, ""); s[s.length - 1].t = s[s.length - 1].t.replace(/\s+$/, "");
      const longueur = s.reduce((n, x) => n + x.t.length, 0);
      if (longueur && !plein()) { blocs.push({ g: "para", s, ...mode }); total += longueur; }
    }
    courant = []; mode = {};
  };
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(corps)) && !plein()) {
    if (m[4] !== undefined) {
      const t = net(m[4]);
      if (!t.trim() && !t) continue;
      if (titreN) titreTxt += t;
      else courant.push(lien && liens < LIENS_MAX ? { t, lien } : { t });
      continue;
    }
    const fin = m[1] === "/", nom = m[2].toLowerCase(), attrs = m[3];
    if (/^h[1-6]$/.test(nom)) {
      if (!fin) { fermer(); titreN = Math.min(3, Number(nom[1])) as 1 | 2 | 3; titreTxt = ""; }
      else if (titreN) { const t = titreTxt.trim().slice(0, 300); if (t && !plein()) { blocs.push({ g: "titre", n: titreN, t }); total += t.length; } titreN = 0; }
      continue;
    }
    if (["p", "div", "section", "br", "tr", "table", "ul", "ol", "dl", "figure", "figcaption", "pre"].includes(nom)) { if (nom !== "br" || courant.length) fermer(); continue; }
    if (nom === "li" || nom === "dt" || nom === "dd") { fermer(); if (!fin && nom === "li") mode = { puce: true }; continue; }
    if (nom === "blockquote") { fermer(); if (!fin) mode = { citation: true }; continue; }
    if (nom === "a") {
      if (fin) { if (lien) liens++; lien = undefined; } else lien = absolue(attribut(attrs, "href"), base);
      continue;
    }
    if (nom === "img" && !fin && images < IMAGES_MAX) {
      const src = absolue(attribut(attrs, "src") ?? attribut(attrs, "data-src"), base);
      const larg = Number(attribut(attrs, "width") ?? "0");
      if (src && !(larg > 0 && larg < 80)) {
        fermer();
        const alt = net(attribut(attrs, "alt") ?? "").trim().slice(0, 200);
        blocs.push({ g: "image", src, ...(alt ? { alt } : {}) });
        images++;
      }
    }
  }
  fermer();
  const texte = blocs.map((b) => (b.g === "titre" ? b.t : b.g === "para" ? b.s.map((x) => x.t).join("") : "")).filter(Boolean).join("\n").slice(0, TEXTE_MAX);
  const video = ogType.startsWith("video") || /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|twitch\.tv)$/i.test(base.hostname);
  const nature: Nature = video ? "video" : texte.length < 200 ? (compte ? "compte" : "vide") : "article";
  return { url: base.toString(), site: base.hostname.replace(/^www\./, ""), titre, ...(langue ? { langue } : {}), blocs, nature, texte };
}
