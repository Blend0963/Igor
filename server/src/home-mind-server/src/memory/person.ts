/**
 * Une seule mémoire (K1) : une demande de Home Assistant porte `userId` (l'utilisateur de
 * Home Assistant, ou `default` pour un satellite ou une automatisation). Le cœur la range
 * chez une personne d'Igor :
 *  - l'utilisateur HA est réglé dans `ha_personnes` → cette personne ;
 *  - sinon (inconnu, `default`, absent) → le propriétaire (`proprietaire`) ;
 *  - sans propriétaire réglé → null : la route répond 503 « propriétaire d'Igor non réglé ».
 *
 * Les réglages viennent du magasin du cœur (lot R) par une simple lecture injectée
 * (`getSetting(cle)` ou un objet `{ get(cle) }`) : ce module n'en connaît pas le code.
 * Une liste `ha_personnes` illisible veut dire « rien » (tout va au propriétaire), jamais « tout ».
 */

/** Lecture d'un réglage du cœur par sa clé. */
export type SettingsReader = ((cle: string) => unknown) | { get(cle: string): unknown };

/** Un nom de personne admis (celui d'un compte du portier ; les caractères que Shodh accepte). */
const PERSON = /^[A-Za-z0-9_.@-]{1,64}$/;
/** Un identifiant d'utilisateur de Home Assistant (en pratique 32 hex ; on reste large mais borné). */
const HA_USER = /^[A-Za-z0-9_.@-]{1,128}$/;

function read(settings: SettingsReader, cle: string): unknown {
  return typeof settings === "function" ? settings(cle) : settings.get(cle);
}

function owner(settings: SettingsReader): string | null {
  const v = read(settings, "proprietaire");
  if (typeof v !== "string") return null;
  const name = v.trim();
  return PERSON.test(name) ? name : null;
}

function pair(ha: unknown, person: unknown, into: Map<string, string>): void {
  if (typeof ha !== "string" || typeof person !== "string") return;
  const h = ha.trim();
  const p = person.trim();
  if (HA_USER.test(h) && PERSON.test(p) && h !== "default") into.set(h, p);
}

/**
 * La liste `ha_personnes`, sous les formes qu'un magasin de réglages peut donner : un objet
 * `{ <utilisateur HA>: <personne> }`, une liste d'objets `{ ha | utilisateur, personne }`,
 * une liste de lignes « utilisateur = personne » (ou « → », « : »), ou le texte JSON de l'une
 * d'elles. Une entrée mal formée est ignorée ; une liste illisible est vide.
 */
export function readHaPeople(value: unknown): Map<string, string> {
  const found = new Map<string, string>();
  let v = value;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return found;
    }
  }
  if (Array.isArray(v)) {
    for (const entry of v) {
      if (typeof entry === "string") {
        const m = /^\s*([^=:→]+?)\s*(?:=|→|:)\s*(.+?)\s*$/.exec(entry);
        if (m) pair(m[1], m[2], found);
      } else if (entry && typeof entry === "object") {
        const e = entry as Record<string, unknown>;
        pair(e.ha ?? e.utilisateur ?? e.ha_user, e.personne ?? e.person, found);
      }
    }
  } else if (v && typeof v === "object") {
    for (const [ha, person] of Object.entries(v as Record<string, unknown>)) pair(ha, person, found);
  }
  return found;
}

/** La personne d'Igor d'une demande de Home Assistant ; null si le propriétaire n'est pas réglé. */
export function resolvePerson(haUser: string | undefined, settings: SettingsReader): string | null {
  try {
    const me = owner(settings);
    if (!me) return null;
    const who = typeof haUser === "string" ? haUser.trim() : "";
    if (!who || who === "default") return me;
    return readHaPeople(read(settings, "ha_personnes")).get(who) ?? me;
  } catch {
    return null;
  }
}
