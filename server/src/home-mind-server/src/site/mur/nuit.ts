/**
 * Le noir de la maison éteinte du mur. Plus d'écran Nuit ni d'horaire : seule la règle de jobs/maison-eteinte.ts
 * (lumières, vidéoprojecteur éteints, volets fermés, délai `delai_s`) met l'écran au noir. La page lève le noir au
 * toucher et le remet après 2 min sans toucher.
 * `heureLocale` et `NUIT_*` ne servent plus qu'aux propositions (jamais de proposition parlée la nuit).
 */
export const NUIT_DEBUT_H = 22;
export const NUIT_FIN_H = 6;

/** L'heure de la maison (0..23). */
export function heureLocale(now: number, fuseau: string): number {
  try {
    const h = new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hourCycle: "h23", timeZone: fuseau }).format(new Date(now));
    const n = Number.parseInt(h, 10);
    return Number.isFinite(n) ? n % 24 : new Date(now).getHours();
  } catch {
    return new Date(now).getHours();
  }
}

/** La maison est éteinte depuis au moins le délai de la règle : l'écran passe au noir (sans autre condition). */
export function maisonNoire(o: { eteinteDepuis?: number; delaiS?: number; now: number }): boolean {
  return o.eteinteDepuis !== undefined && o.now - o.eteinteDepuis >= (o.delaiS ?? 120) * 1000;
}
