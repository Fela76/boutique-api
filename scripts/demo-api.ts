/** Petits outils d'appel de l'API pour les scripts de démonstration. */

export const API = (
  process.env.DEMO_API_URL ?? 'http://localhost:3010/api/v1'
).replace(/\/$/, '');

export type Json = Record<string, unknown>;

export function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function fail(message: string): never {
  throw new Error(message);
}

export function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (value === undefined || value === '') fail(`${name} est obligatoire.`);
  return value;
}

let token = '';

export function setToken(value: string): void {
  token = value;
}

/** Appel d'API : renvoie le contenu `data` de l'enveloppe, ou arrête avec le message du serveur. */
export async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token === '' ? {} : { authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const parsed: unknown = text === '' ? null : JSON.parse(text);
  if (!response.ok) {
    const detail =
      isRecord(parsed) && isRecord(parsed.error)
        ? JSON.stringify(parsed.error.message)
        : text;
    fail(`${method} ${path} a échoué (${response.status}) : ${detail}`);
  }
  return isRecord(parsed) && 'data' in parsed ? parsed.data : parsed;
}

export function asArray(value: unknown, what: string): Json[] {
  if (!Array.isArray(value)) fail(`Réponse inattendue : ${what}.`);
  return value.filter(isRecord);
}

export function asRecord(value: unknown, what: string): Json {
  if (!isRecord(value)) fail(`Réponse inattendue : ${what}.`);
  return value;
}

export function str(record: Json, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') fail(`Champ « ${key} » absent de la réponse.`);
  return value;
}

/** Une date `JJ` jours avant aujourd'hui, au format `AAAA-MM-JJ`. */
export function daysAgo(days: number): string {
  const date = new Date(Date.now() - days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

const PAGE_SIZE = 100;

/** Toutes les fiches d'une liste, page après page. */
export async function listAll(path: string, what: string): Promise<Json[]> {
  const all: Json[] = [];
  for (let page = 1; ; page += 1) {
    const rows = asArray(
      await call('GET', `${path}?limit=${PAGE_SIZE}&page=${page}`),
      what,
    );
    all.push(...rows);
    if (rows.length < PAGE_SIZE) return all;
  }
}

export async function hasAny(path: string): Promise<boolean> {
  return asArray(await call('GET', `${path}?limit=1`), path).length > 0;
}

export function byName(rows: Json[]): Map<string, string> {
  return new Map(rows.map((row) => [str(row, 'nom'), str(row, 'id')]));
}
