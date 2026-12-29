/** « À voir » de la page Homelab : ce que le modèle dit déjà, avec son genre, plus les conteneurs, les mises à jour, ce qui est neuf et le routeur. Pur. */
import type { AVoir, ElementModele, Modele, Sources } from "../mur/machines-modele.js";
import { lisible, liste, objet, type Droits } from "./commandes.js";
import type { Conteneurs } from "./conteneurs.js";

const AVOIR_MAX = 30, IDS_MAX = 60;
const NEUF: Record<string, [string, string, AVoir["genre"]]> = {
  machine: ["Machine ajoutée", "machines ajoutées", "machine"], conteneur: ["Conteneur ajouté", "conteneurs ajoutés", "conteneur"], appareil: ["Appareil inconnu", "appareils inconnus", "appareil"],
};
const genreDe = (e: ElementModele | undefined): AVoir["genre"] => (e?.type === "ct" ? "conteneur" : "machine");
const noms = (l: string[]): string => (l.length > 4 ? `${l.slice(0, 4).join(", ")} et ${l.length - 4} autre${l.length > 5 ? "s" : ""}` : l.join(", ")).slice(0, 160);

export function aVoirDe(m: Modele, d: Droits & { s: Sources }, docker: Conteneurs, nouveaux: readonly string[]): AVoir[] {
  const par = new Map(m.elements.map((e) => [e.id, e])), r: AVoir[] = [];
  for (const [id, raison] of docker.raisons) if (par.has(id)) r.push({ id, titre: `${par.get(id)!.nom} ${raison}`, detail: "dit par Docker", genre: "conteneur" });
  for (const x of m.aVoir) if (!(x.id && x.detail === "dit par Docker" && docker.raisons.has(x.id))) r.push({ ...x, genre: genreDe(x.id ? par.get(x.id) : undefined) });
  if (m.sources.reseau === "ok" && objet(d.s.carte)) for (const g of liste(d.s.carte.gateways)) {
    if (g.etat !== "coupee" && g.etat !== "lente") continue;
    const [nom, coupe] = g.genre === "tunnel" ? ["Le tunnel VPN", "coupé"] : g.genre === "mobile" ? ["La 4G", "coupée"] : ["La sortie vers Internet", "coupée"];
    r.push({ titre: `${nom} est ${g.etat === "lente" ? "lent" + (coupe === "coupé" ? "" : "e") : coupe}`, detail: "dit par OPNsense", genre: "routeur" });
  }
  if ((d.s.registres?.entites ?? []).some((e) => e.plateforme === "opnsense" && e.id.startsWith("update.") && lisible(d, e.id)?.state === "on")) r.push({ titre: "Mise à jour du routeur disponible", detail: "OPNsense", genre: "routeur" });
  // Ce qui est neuf : un par un, ou groupé quand il y en a beaucoup d'un coup.
  const neufs: Record<string, ElementModele[]> = { machine: [], conteneur: [], appareil: [] };
  for (const id of nouveaux) { const e = par.get(id); if (e) neufs[e.type === "ct" ? "conteneur" : e.id.startsWith("r_") ? "appareil" : "machine"].push(e); }
  for (const [genre, l] of Object.entries(neufs)) {
    const [un, plusieurs, g] = NEUF[genre];
    if (l.length <= 3) for (const e of l) r.push({ id: e.id, ids: [e.id], titre: un, detail: [e.nom, e.fabricant].filter(Boolean).join(" · ").slice(0, 160), genre: g });
    else r.push({ ids: l.slice(0, IDS_MAX).map((e) => e.id), titre: `${l.length} ${plusieurs}`, detail: noms(l.map((e) => e.nom)), genre: g });
  }
  const majs = docker.conteneurs.filter((c) => c.majDispo);
  if (majs.length) r.push({ ids: majs.slice(0, IDS_MAX).map((c) => c.id), titre: majs.length > 1 ? `${majs.length} conteneurs à mettre à jour` : "1 conteneur à mettre à jour", detail: noms(majs.map((c) => c.nom)), genre: "maj" });
  return r.slice(0, AVOIR_MAX);
}
