/**
 * Écrans rallumés la nuit (maison éteinte, jobs/maison-eteinte.ts).
 *
 * - L'oreille entend une demande pour Igor, maison éteinte : le(s) mur(s) se rallume(nt) (la tablette, non).
 * - « Allume la tablette » : la tablette se rallume.
 * - Un écran ainsi rallumé se rééteint après 2 minutes sans activité, tant que la maison reste éteinte ;
 *   le compte à rebours repart à chaque nouvelle activité de son rôle, un par rôle. Une maison réveillée
 *   entre-temps annule tout : on ne rééteint pas.
 * L'horloge (minuteurs) est injectable pour les essais.
 */
export const INACTIVITE_MS = 120_000;

export interface Minuteurs {
  set(f: () => void, ms: number): unknown;
  clear(t: unknown): void;
}

const reels: Minuteurs = {
  set: (f, ms) => {
    const t = setTimeout(f, ms);
    (t as { unref?: () => void }).unref?.();
    return t;
  },
  clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
};

export class EcranNuit {
  private readonly comptes = new Map<string, unknown>();

  constructor(
    private readonly o: {
      /** Vrai tant que la maison est éteinte (écrans éteints par la règle, pas réveillée depuis). */
      eteinte: () => boolean;
      /** Envoie l'ordre `ecran` au rôle ; faux si rien n'est parti. */
      ordre: (role: string, valeur: "on" | "off") => boolean | void;
      minuteurs?: Minuteurs;
      roleMur?: string;
      roleTablette?: string;
      log?: (m: string) => void;
    },
  ) {}

  private get m(): Minuteurs {
    return this.o.minuteurs ?? reels;
  }

  private armer(role: string): void {
    this.annulerRole(role);
    this.comptes.set(
      role,
      this.m.set(() => {
        this.comptes.delete(role);
        if (!this.o.eteinte()) return; // maison réveillée entre-temps : on laisse l'écran
        this.o.log?.(`[ecran-nuit] ${role} : 2 minutes sans activité, écran éteint`);
        this.o.ordre(role, "off");
      }, INACTIVITE_MS),
    );
  }

  private annulerRole(role: string): void {
    const t = this.comptes.get(role);
    if (t !== undefined) this.m.clear(t);
    this.comptes.delete(role);
  }

  /** L'oreille a entendu une demande : maison éteinte, le mur se rallume (ou reste allumé) puis se rééteint. */
  ecoute(): void {
    if (!this.o.eteinte()) return;
    const role = this.o.roleMur ?? "mur";
    if (!this.comptes.has(role)) this.o.ordre(role, "on");
    this.armer(role);
  }

  /** « Allume / éteins la tablette » (ou un toucher connu) : maison éteinte, un « on » se rééteint seul. */
  tablette(valeur: "on" | "off"): boolean {
    const role = this.o.roleTablette ?? "tablette";
    const parti = this.o.ordre(role, valeur);
    if (valeur === "off") this.annulerRole(role);
    else if (this.o.eteinte()) this.armer(role);
    return parti !== false;
  }

  /** Activité sur la tablette (toucher) : le compte à rebours repart, s'il y en a un. */
  toucher(): void {
    const role = this.o.roleTablette ?? "tablette";
    if (this.comptes.has(role) && this.o.eteinte()) this.armer(role);
  }

  /** La maison s'est réveillée : plus rien à rééteindre. */
  reveil(): void {
    for (const r of [...this.comptes.keys()]) this.annulerRole(r);
  }
}
