/**
 * Chercher des blocs « <x …> … </x> » dans un texte venu d'ailleurs (page du web, flux, document joint) sans
 * que le temps explose (relecture de sécurité, janvier 2027).
 *
 * Une expression comme /<script\b[\s\S]*?<\/script\s*>/g repart de CHAQUE « <script » et lit jusqu'au bout du
 * texte quand aucune fermeture ne suit : une page faite de 300 000 « <script » sans fermeture coûte des minutes.
 * Ici l'expression n'est appliquée qu'à la partie du texte qui finit par la dernière fermeture : chaque
 * ouverture y trouve sa fermeture et le texte n'est lu qu'une fois. La fin (sans fermeture) reste telle quelle,
 * comme avec l'expression seule.
 *
 * `ferme` doit être l'expression de la fermeture du bloc, avec l'indicateur g.
 */

/** L'indice qui suit la dernière fermeture, ou -1 s'il n'y en a pas. */
export function finDernier(texte: string, ferme: RegExp): number {
  ferme.lastIndex = 0;
  let fin = -1;
  for (let m = ferme.exec(texte); m; m = ferme.exec(texte)) {
    fin = m.index + m[0].length;
    if (m[0].length === 0) ferme.lastIndex++;
  }
  return fin;
}

/** `texte.replace(bloc, par)`, en temps linéaire. */
export function remplacerBlocs(texte: string, bloc: RegExp, ferme: RegExp, par: string | ((m: string) => string)): string {
  const fin = finDernier(texte, ferme);
  if (fin < 0) return texte;
  const tete = texte.slice(0, fin);
  return (typeof par === "string" ? tete.replace(bloc, par) : tete.replace(bloc, (m: string) => par(m))) + texte.slice(fin);
}

/** `[...texte.matchAll(bloc)]`, en temps linéaire (`bloc` avec l'indicateur g). */
export function trouverBlocs(texte: string, bloc: RegExp, ferme: RegExp): RegExpMatchArray[] {
  const fin = finDernier(texte, ferme);
  return fin < 0 ? [] : [...texte.slice(0, fin).matchAll(bloc)];
}

/** `bloc.exec(texte)`, en temps linéaire (`bloc` sans l'indicateur g). */
export function premierBloc(texte: string, bloc: RegExp, ferme: RegExp): RegExpExecArray | null {
  const fin = finDernier(texte, ferme);
  return fin < 0 ? null : bloc.exec(texte.slice(0, fin));
}
