import type { Prisma } from '@prisma/client';
import type { BoutiqueChanges } from './repositories/boutique-repository.interface';

export interface BoutiqueDiff {
  avant: Prisma.InputJsonObject;
  apres: Prisma.InputJsonObject;
}

/** Une image envoyée à la base n'est pas écrite dans le journal : « (image) » suffit. */
function readable(key: string, value: unknown): Prisma.InputJsonValue | null {
  if (value === undefined || value === null) return null;
  if (key === 'logoUrl' && typeof value === 'string') {
    return value.startsWith('data:') ? '(image)' : value;
  }
  if (Array.isArray(value)) {
    const items: unknown[] = value;
    return items.map(String);
  }
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return value;
  return null;
}

function same(before: unknown, after: unknown): boolean {
  if (Array.isArray(before) && Array.isArray(after)) {
    const left: unknown[] = before;
    const right: unknown[] = after;
    return (
      left.length === right.length &&
      left.map(String).sort().join() === right.map(String).sort().join()
    );
  }
  return before === after;
}

/**
 * Ce qui change vraiment entre la boutique actuelle et les changements demandés : seuls les
 * champs dont la valeur diffère sont gardés (pour l'audit « ancienne → nouvelle valeur »).
 */
export function diffBoutique(
  current: Readonly<Record<string, unknown>>,
  changes: BoutiqueChanges,
): BoutiqueDiff | null {
  const avant: Record<string, Prisma.InputJsonValue | null> = {};
  const apres: Record<string, Prisma.InputJsonValue | null> = {};
  for (const [key, next] of Object.entries(changes)) {
    if (next === undefined || same(current[key], next)) continue;
    avant[key] = readable(key, current[key]);
    apres[key] = readable(key, next);
  }
  return Object.keys(apres).length === 0 ? null : { avant, apres };
}
