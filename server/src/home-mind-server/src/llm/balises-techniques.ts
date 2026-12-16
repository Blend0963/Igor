/**
 * Le texte technique d'un modèle n'est jamais dit ni affiché (0.94.2). Un modèle local servi par un llama.cpp qui
 * ne reconnaît pas son format d'appel d'outils écrit ses appels et sa réflexion en texte : « <tool_call>{…}</tool_call> »,
 * « <think>…</think> ». Ce filtre de flux retire ces blocs, même coupés entre plusieurs morceaux, et les balises
 * orphelines ; il retient seulement ce qui pourrait être le début d'une balise, le temps de le savoir.
 */
const BLOCS = ["tool_call", "think"] as const;
const OUVRANTES = BLOCS.map((b) => `<${b}>`);
const TOUTES = [...OUVRANTES, ...BLOCS.map((b) => `</${b}>`)];

export class FiltreBalises {
  private reste = "";
  private dans: string | null = null;

  /** Ajoute un morceau ; rend ce qui peut sortir tout de suite. */
  push(morceau: string): string {
    this.reste += morceau;
    let sortie = "";
    for (;;) {
      if (this.dans) {
        const fin = this.reste.indexOf(`</${this.dans}>`);
        if (fin < 0) return sortie;
        this.reste = this.reste.slice(fin + this.dans.length + 3);
        this.dans = null;
        continue;
      }
      const i = this.reste.indexOf("<");
      if (i < 0) { sortie += this.reste; this.reste = ""; return sortie; }
      sortie += this.reste.slice(0, i);
      this.reste = this.reste.slice(i);
      const ouvrante = OUVRANTES.find((o) => this.reste.startsWith(o));
      if (ouvrante) { this.dans = ouvrante.slice(1, -1); this.reste = this.reste.slice(ouvrante.length); continue; }
      const fermante = TOUTES.find((o) => this.reste.startsWith(o));
      if (fermante) { this.reste = this.reste.slice(fermante.length); continue; }
      // Peut-être le début d'une balise : on attend la suite.
      if (TOUTES.some((t) => t.startsWith(this.reste))) return sortie;
      sortie += "<";
      this.reste = this.reste.slice(1);
    }
  }

  /** La fin du flux : un bloc resté ouvert est oublié, un début de balise inachevé sort tel quel. */
  fin(): string {
    const r = this.dans ? "" : this.reste;
    this.reste = "";
    this.dans = null;
    return r;
  }
}
