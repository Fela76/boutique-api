/**
 * Forme comparable d'un nom : sans accent, sans majuscule, espaces simplifiés.
 * Sert à refuser les doublons d'unités, de catégories… (« Boîte » = « boite »).
 */
export function normalizeName(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}
