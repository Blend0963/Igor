/** Music Assistant prépare une longue liste titre par titre : au-delà de quelques secondes, l'écran reçoit `encours` et n'attend plus. */
export const PATIENCE_MS = 6_000;
export const ENCOURS = Symbol("encours");

export async function patienter<T>(fait: Promise<T>, ms = PATIENCE_MS): Promise<T | typeof ENCOURS> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const tard = new Promise<typeof ENCOURS>((r) => { minuteur = setTimeout(() => r(ENCOURS), ms); minuteur.unref?.(); });
  try { return await Promise.race([fait, tard]); } finally { clearTimeout(minuteur); }
}
