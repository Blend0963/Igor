/** Les essais ne sortent jamais sur le vrai réseau : un site qui répond ici et pas là changerait leur résultat. */
import dns from "node:dns";
import { syncBuiltinESMExports } from "node:module";

const local = (hote: unknown): boolean => typeof hote !== "string" || !hote || hote === "localhost" || /^[\d.]+$|:/.test(hote);
const refus = (hote: unknown): Error => Object.assign(new Error(`essais hors ligne : ${String(hote)}`), { code: "ENOTFOUND" });
type Suite = (e: Error) => void;

const vrai = dns.lookup, vraiAttendu = dns.promises.lookup;
dns.lookup = ((hote: string, ...reste: unknown[]) => {
  if (local(hote)) return (vrai as (...a: unknown[]) => void)(hote, ...reste);
  process.nextTick(reste[reste.length - 1] as Suite, refus(hote));
}) as typeof dns.lookup;
dns.promises.lookup = ((hote: string, ...reste: unknown[]) =>
  local(hote) ? (vraiAttendu as (...a: unknown[]) => Promise<unknown>)(hote, ...reste) : Promise.reject(refus(hote))) as typeof dns.promises.lookup;
syncBuiltinESMExports();
