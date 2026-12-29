/**
 * The site's roles: who may read and do what.
 *
 * The site is Igor's shop window: people and screens reach it through the
 * portal in front (Authelia), which tells who they are and which groups they
 * belong to. A role is found from that, and with it a CLOSED list: the
 * entities it may read, the services it may call and on what, the pages it
 * sees. Whatever is not listed is refused; a user with no role gets nothing.
 *
 * Patterns: an exact id ("light.salon"), a whole domain ("light.*"), the ids
 * that begin alike ("light.browser_mod_*"), or "*". Nothing cleverer on
 * purpose: a list a person can read and check.
 *
 * `except` takes things back out of a role, for reading and for calling
 * alike: "every light, except the screens another integration dresses up as
 * lights". What is excepted is refused whatever the other lists say.
 */
import { z } from "zod";

const pattern = z.string().regex(/^(\*|[a-z_]+\.[a-z0-9_]*\*|[a-z_]+\.[a-z0-9_]+)$/, "exact id, domain.*, domain.prefix* or *");

const roleSchema = z.object({
  name: z.string().min(1),
  /** Portal groups that give this role. */
  groups: z.array(z.string().min(1)).default([]),
  /** Portal user names that give this role (a screen's own account). */
  users: z.array(z.string().min(1)).default([]),
  read: z.array(pattern).default([]),
  /** Taken back out of `read` and `call`: refused whatever they say. */
  except: z.array(pattern).default([]),
  call: z
    .array(
      z.object({
        services: z.array(pattern).min(1),
        entities: z.array(pattern).default([]),
        /** The service may be called with no entity named (a script, a scene of its own). */
        bare: z.boolean().default(false),
      })
    )
    .default([]),
  pages: z.array(z.string().regex(/^[a-z0-9-]+$/)).default([]),
  /** The dashboards this role may open, by address ("igor-wall"). */
  dashboards: z.array(z.string().regex(/^igor-[a-z0-9-]+$/)).default([]),
  /**
   * May talk to Igor. Igor then acts with his own reach in the house, not
   * the role's lists: give it only to who may ask him anything.
   */
  talk: z.boolean().default(false),
  /** The theme this role's screens wear ("Igor Sobre"); the site's own when unset. */
  theme: z.string().min(1).max(60).optional(),
  /** Where this role lands: "/igor-wall/maison". Must be in one of its dashboards. */
  home: z.string().regex(/^\/igor-[a-z0-9-]+(\/[a-z0-9-]+)?$/).optional(),
  /** Where this role lands on a narrow screen (a phone's browser): "/igor-admin". Unset: `home` everywhere. */
  home_narrow: z.string().regex(/^\/igor-[a-z0-9-]+(\/[a-z0-9-]+)?$/).optional(),
  /**
   * A role for paired devices (a phone, a head unit: site/devices.ts), never
   * for people: the portal cannot give it, so it has no groups and no users.
   */
  device: z.boolean().default(false),
  /** A device with this role may disarm the alarm with its numeric code (its own route, counted tries). */
  disarm: z.boolean().default(false),
  /**
   * A device that is the owner's own (the phone): reads and drives what the
   * role lists, like the owner on the site, and talks to Igor unbounded.
   */
  admin: z.boolean().default(false),
  /**
   * The views (by path) a device shows; it then reads and drives only the
   * entities those views name (site/shown.ts): the tablet of switches.
   */
  views: z.array(z.string().regex(/^[a-z0-9-]+$/)).min(1).optional(),
  /** The dashboards this role may change with the editor (site/editor-routes.ts). */
  edit: z.array(z.string().regex(/^igor-[a-z0-9-]+$/)).default([]),
  /** A device with this role also gets Igor's notifications (reminders, the house watch, send_notification). */
  notify: z.boolean().default(false),
  /** A device with this role may send its position (POST /site/app/position): the phone. */
  sendPosition: z.boolean().default(false),
  /** The device roles whose position a device with this role receives on its stream: the head unit, ["telephone"]. */
  positions: z.array(z.string().min(1)).default([]),
  /**
   * The map (igor-geo, through site/geo-relay.ts): "carte" sees the map, searches, goes;
   * "tout" also the memories, the parked car, the trips, the map's settings. "none" by
   * default: nothing. The level « site » (what only the site itself sends) is never a role's.
   */
  geo: z.enum(["none", "carte", "tout"]).default("none"),
  /**
   * The phone (site/phone-bridge.ts): "tout" IS a phone of Igor (it receives his actions, announces
   * its capabilities and triggers; admin only); "telecommande" drives the owner's phone with a short
   * list and receives its state (the head unit). "none" by default.
   */
  phone: z.enum(["none", "telecommande", "tout"]).default("none"),
  /**
   * La voiture (site/app-voiture.ts) : un appareil de ce rôle envoie ses mesures et sa file, lit le
   * carnet et reçoit les ordres « obd ». Pour l'autoradio ; jamais pour une personne.
   */
  vehicle: z.boolean().default(false),
  /**
   * L'oreille d'Igor (la machine du son) : un appareil de ce rôle parle à Igor avec le texte déjà transcrit
   * (`POST /igor/ask`, `/igor/tts`) et fait passer le mur en écoute (`POST /igor/ecoute`) ; son tour s'affiche au
   * mur comme une demande écrite. Il ne reçoit pas plus que les autres appareils : une action lourde (scène,
   * script, serrure, alarme) n'est jamais faite par sa voix. `talk` est exigé ; ni administrateur, ni mur.
   */
  oreille: z.boolean().default(false),
  /**
   * Le mur (l'ordinateur du mur) : un appareil de ce rôle peut ouvrir la session courte
   * de son navigateur (site/mur-router.ts). Jamais pour une personne.
   */
  wall: z.boolean().optional(),
  /**
   * Le son de la maison (son/routes.ts, l'API de la machine du son) : régler le volume général et celui de la télé,
   * le muet et le Bluetooth depuis le site, le téléphone, la tablette ou le mur. Faux par défaut ; le
   * propriétaire d'Igor y a droit au navigateur sans ce champ.
   */
  son: z.boolean().default(false),
  /**
   * Le PC (site/app-bureau.ts) : un appareil de ce rôle lit et fait sonner le téléphone de SON propriétaire,
   * envoie l'état du bureau, tient la concentration et reçoit les ordres « verrouiller » et « concentration ».
   * Jamais téléphone d'Igor, ni voiture, mur, oreille, vues ou position (`cumulBureau`) : ce sont les droits d'autres machines.
   * SANS `admin` : borné. Il ne se cumule avec aucun autre droit d'appareil (ni alarme, ni éditeur, ni son, ni carte) et
   * ce qu'il lit et commande dans la maison reste nommé (jamais « * », ni serrure, alarme, personne, traceur ou caméra).
   * AVEC `admin` (décision du 26 décembre 2026 : « le PC devient administrateur comme le téléphone ») : il lit, parle et
   * commande la maison comme le téléphone administrateur de son propriétaire (`appareilPersonnel`) ; les ordres que le
   * site lui envoie ne changent pas. Il a tout d'office (`toutAuPc`) : aucun autre droit à écrire dans le fichier.
   */
  bureau: z.boolean().default(false),
  /**
   * L'interphone (interphone/routes.ts) : un appareil de ce rôle peut ouvrir la porte de l'interphone (l'autoradio).
   * Faux par défaut ; l'appareil personnel du propriétaire (téléphone ou PC administrateur) y a droit sans ce champ.
   * Jamais le mur ; un PC ne le porte pas (administrateur, il l'a déjà ; sinon, il n'ouvre pas la maison).
   */
  interphone: z.boolean().default(false),
  /**
   * L'enceinte « Autoradio » de Music Assistant (musique/enceinte/) : un appareil de ce rôle en joue le son et commande CE
   * lecteur, et lui seul ; jamais une enceinte de la maison, même avec `son`. Pour l'autoradio du propriétaire d'Igor.
   */
  enceinte: z.boolean().default(false),
  /**
   * Le rôle donné à la place de celui-ci quand la clé (`binary_sensor.igor_cle`) n'est pas
   * exactement « on » (site/key-gate.ts) : un rôle d'appareil, ni administrateur, ni lui-même.
   */
  key_locked: z.string().min(1).optional(),
}).superRefine((role, ctx) => {
  // The devices' API aims at « all », a device id or a role name: the first two cannot be names.
  if (role.name === "all" || /^[0-9a-f]{24}$/.test(role.name)) ctx.addIssue({ code: "custom", message: `role "${role.name}": this name is reserved (« all » or a device id)` });
  if (role.edit.length && role.device && !role.admin) ctx.addIssue({ code: "custom", message: `role "${role.name}": only an admin device may edit dashboards` });
  if (role.admin && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": admin is for device roles only (the portal gives the owner his own)` });
  if (role.views && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": views is for device roles only` });
  if (role.admin && role.views) ctx.addIssue({ code: "custom", message: `role "${role.name}": an admin sees every view; admin and views cannot go together` });
  if (role.device && (role.groups.length || role.users.length)) ctx.addIssue({ code: "custom", message: `role "${role.name}": a device role cannot have groups or users` });
  if ((role.notify || role.sendPosition || role.positions.length) && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": notify, sendPosition and positions are for device roles only` });
  if (role.phone !== "none" && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": phone is for device roles only` });
  if (role.phone === "tout" && !role.admin) ctx.addIssue({ code: "custom", message: `role "${role.name}": phone « tout » needs admin` });
  if (role.vehicle && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": vehicle is for device roles only` });
  if (role.disarm && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": disarm is for device roles only` });
  if (role.oreille && (!role.device || !role.talk || role.admin || role.wall)) ctx.addIssue({ code: "custom", message: `role "${role.name}": oreille is for a device role that talks, neither admin nor wall` });
  if (role.bureau && (!role.device || role.phone === "tout")) ctx.addIssue({ code: "custom", message: `role "${role.name}": bureau is for a device role, never phone « tout »` });
  if (role.bureau) for (const quoi of cumulBureau(role)) ctx.addIssue({ code: "custom", message: `role "${role.name}": bureau cannot go with ${quoi} (the PC's key gives the PC's gestures and nothing else)` });
  if (role.interphone && (!role.device || role.bureau || role.wall)) ctx.addIssue({ code: "custom", message: `role "${role.name}": interphone is for a device role, neither a PC (bureau) nor the wall` });
  if (role.enceinte && (!role.device || role.bureau || role.wall)) ctx.addIssue({ code: "custom", message: `role "${role.name}": enceinte is for a device role, neither a PC (bureau) nor the wall` });
  if (role.wall && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": wall is for device roles only` });
  if (role.key_locked !== undefined && !role.device) ctx.addIssue({ code: "custom", message: `role "${role.name}": key_locked is for device roles only` });
  if (role.wall && role.key_locked === undefined) ctx.addIssue({ code: "custom", message: `role "${role.name}": a wall role needs key_locked (the role it becomes without the key)` });
  if (role.wall && role.admin) ctx.addIssue({ code: "custom", message: `role "${role.name}": a wall role cannot be admin` });
  if (role.key_locked === role.name) ctx.addIssue({ code: "custom", message: `role "${role.name}": key_locked cannot name the role itself` });
});

/** Ce qu'un rôle `bureau` ne lit ni ne commande jamais, même nommé : ce qui ouvre la maison ou dit où sont les gens. */
export const BUREAU_JAMAIS: readonly string[] = ["lock", "alarm_control_panel", "person", "device_tracker", "camera"];

/**
 * Ce qu'un rôle `bureau` ne peut pas porter en plus (relecture de sécurité du lot 1) : chaque droit de plus est un
 * pouvoir de plus pour une clé volée sur le PC. Rend les noms de ce qui est de trop, pour un refus au chargement.
 * Toujours refusés, administrateur ou non : les droits propres à une autre machine (voiture, mur, oreille, téléphone ou
 * télécommande, vues, positions). Refusés seulement SANS `admin` : ce qui élargit la maison (alarme, éditeur, son,
 * carte, « * », serrure, alarme, personne, traceur, caméra) ; un PC administrateur les porte comme le téléphone.
 */
function cumulBureau(role: { admin: boolean; disarm: boolean; vehicle: boolean; wall?: boolean; oreille: boolean; phone: string; views?: string[]; edit: string[]; son: boolean; geo: string; positions: string[]; sendPosition: boolean; read: string[]; call: { services: string[]; entities: string[] }[] }): string[] {
  const trop: string[] = [];
  if (role.vehicle) trop.push("vehicle");
  if (role.wall) trop.push("wall");
  if (role.oreille) trop.push("oreille");
  if (role.phone !== "none") trop.push(`phone « ${role.phone} »`);
  if (role.views) trop.push("views");
  if (role.positions.length) trop.push("positions");
  if (role.sendPosition) trop.push("sendPosition");
  if (role.admin) return trop;
  if (role.disarm) trop.push("disarm");
  if (role.edit.length) trop.push("edit");
  if (role.son) trop.push("son");
  if (role.geo !== "none") trop.push(`geo « ${role.geo} »`);
  const large = (p: string) => p === "*" || BUREAU_JAMAIS.includes(p.slice(0, p.indexOf(".")));
  if (role.read.some(large)) trop.push("read « * » or a lock, an alarm, a person, a tracker or a camera");
  if (role.call.some((rule) => rule.services.some(large) || rule.entities.some(large))) trop.push("call « * » or a lock, an alarm, a person, a tracker or a camera");
  return trop;
}

/**
 * L'appareil personnel de son propriétaire : son téléphone d'Igor (`phone: "tout"`, donc `admin`) ou son PC
 * administrateur (`bureau` ET `admin`). Lui seul parle dans la mémoire commune et y apprend, lit les notes, l'agenda et
 * le carnet de la montre dans un tour, et retrouve les lieux de la personne sur la carte. Jamais un mur, une tablette,
 * une voiture, ni un PC sans `admin`. Ce n'est PAS « un téléphone » : ce qui tient à la machine (actions du téléphone,
 * position, guidage, envois de la montre) reste sur `phone: "tout"`.
 */
export function appareilPersonnel(role: Pick<Role, "device" | "admin" | "phone" | "bureau"> | undefined): boolean {
  return !!role && role.device && role.admin && (role.phone === "tout" || role.bureau);
}

const fileSchema = z.object({ roles: z.array(roleSchema) });

export type Role = z.infer<typeof roleSchema>;
export interface Identity {
  user: string;
  groups: string[];
  name?: string;
}

const ID = /^[a-z_]+\.[a-z0-9_]+$/;

/**
 * Le PC administrateur a tout d'office (décision du propriétaire, 29 décembre 2026 : « le PC est administrateur, pas
 * besoin de droit supplémentaire ») : lire et commander toute la maison, parler, le son, l'alarme (avec son code), la
 * carte, quoi que le fichier des rôles en dise. Seul `except` retire encore quelque chose : c'est un choix écrit.
 */
function toutAuPc(role: Role): void {
  Object.assign(role, { talk: true, son: true, disarm: true, geo: "tout", read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }] } satisfies Partial<Role>);
}

/** Parses the roles file; throws with a readable message when it is wrong. */
export function parseRoles(json: unknown): Role[] {
  const roles = fileSchema.parse(json).roles;
  const names = new Set<string>();
  for (const role of roles) {
    if (names.has(role.name)) throw new Error(`role "${role.name}" is defined twice`);
    names.add(role.name);
    if (!role.device && !role.groups.length && !role.users.length) throw new Error(`role "${role.name}" has neither groups nor users: nobody could have it`);
    if (role.home && !role.dashboards.includes(role.home.split("/")[1])) throw new Error(`role "${role.name}" lands on a dashboard it may not open`);
    if (role.home_narrow && !role.dashboards.includes(role.home_narrow.split("/")[1])) throw new Error(`role "${role.name}": home_narrow lands on a dashboard it may not open`);
    for (const from of role.positions) if (!roles.some((r) => r.device && r.name === from)) throw new Error(`role "${role.name}" receives the positions of "${from}", which is not a device role`);
    if (role.key_locked !== undefined && !roles.some((r) => r.device && !r.admin && r.name === role.key_locked)) throw new Error(`role "${role.name}": key_locked names "${role.key_locked}", which is not a device role (nor may it be an admin one)`);
    if (role.key_locked !== undefined) {
      // Le rôle verrouillé ne fait rien : ni mur, ni parole, ni commande, ni son, ni second verrou.
      const ferme = roles.find((r) => r.name === role.key_locked)!;
      if (ferme.wall || ferme.talk || ferme.call.length || ferme.key_locked !== undefined || ferme.phone !== "none" || ferme.vehicle || ferme.geo !== "none" || ferme.son || ferme.bureau || ferme.interphone || ferme.enceinte)
        throw new Error(`role "${role.name}": its locked role "${ferme.name}" must not be a wall, talk, call services, set the sound, open the gate, phone, drive nor see the map`);
    }
    if (role.bureau && role.admin) toutAuPc(role);
    for (const rule of role.call) if (!rule.bare && !rule.entities.length) throw new Error(`role "${role.name}" has a call rule with neither entities nor bare`);
  }
  return roles;
}

/** The first role that names the user, else the first that names one of their groups. */
export function roleOf(roles: readonly Role[], who: Identity): Role | undefined {
  return roles.find((r) => r.users.includes(who.user)) ?? roles.find((r) => r.groups.some((g) => who.groups.includes(g)));
}

export function matches(patterns: readonly string[], id: string): boolean {
  if (!ID.test(id)) return false;
  return patterns.some((p) => p === "*" || p === id || (p.endsWith("*") && p.includes(".") && id.startsWith(p.slice(0, -1))));
}

export function canRead(role: Role, entityId: string): boolean {
  return matches(role.read, entityId) && !matches(role.except, entityId);
}

/**
 * True when ONE rule of the role allows this service on EVERY entity asked.
 * With no entity at all, only a rule marked `bare` allows it.
 */
export function canCall(role: Role, service: string, entityIds: readonly string[]): boolean {
  if (!ID.test(service)) return false;
  // Sans entité, `except` vaut encore : un script nommé comme service, une scène improvisée dont on ne voit pas les membres.
  if (entityIds.length === 0 && role.except.length && (matches(role.except, service) || service === "scene.apply" || service === "scene.create")) return false;
  if (entityIds.length === 0) return role.call.some((rule) => rule.bare && matches(rule.services, service));
  if (entityIds.some((e) => matches(role.except, e))) return false;
  return role.call.some((rule) => rule.entities.length > 0 && matches(rule.services, service) && entityIds.every((e) => matches(rule.entities, e)));
}
