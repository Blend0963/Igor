/**
 * La version que donnent /api/health, /api/ping et la page du site : celle de l'image
 * (`IGOR_VERSION`, posée par le Dockerfile ou `standalone.sh`), sinon celle du paquet
 * (`package.json`, figée). Une valeur mal formée est ignorée (elle part telle quelle vers
 * l'intégration et dans l'adresse des scripts du site).
 */
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,39}$/;

export function igorVersion(env: NodeJS.ProcessEnv | Record<string, string | undefined>, packageVersion: string): string {
  const v = (env.IGOR_VERSION ?? "").trim();
  return VERSION.test(v) ? v : packageVersion;
}
