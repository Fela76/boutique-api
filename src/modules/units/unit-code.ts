/**
 * Noms et codes d'unités. Le code (`PIECE`, `KG`…) identifie l'unité dans la
 * base ; il est déduit du nom à la création et ne change plus ensuite, même si
 * l'unité est renommée.
 */

/** Forme comparable d'un nom : sans accent, sans majuscule, espaces simplifiés. */
export function normalizeName(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** « boîte » → `BOITE`, « fût de 20 l » → `FUT_DE_20_L`. Vide si le nom n'a ni lettre ni chiffre. */
export function toBaseCode(nom: string): string {
  return normalizeName(nom)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Premier code libre : `PIECE`, puis `PIECE_2`, `PIECE_3`… */
export function uniqueCode(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) {
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}
