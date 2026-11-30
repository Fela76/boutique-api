/**
 * Lecture des valeurs d'un fichier d'import. Une cellule est du texte : « 2 500 »,
 * « 2,5 », « 31/03/2027 »… Chaque fonction renvoie la valeur, ou `null` si la
 * cellule n'est pas valide (le message d'erreur est écrit par l'appelant, avec
 * le nom de la colonne).
 */

/** Montant en GNF entier, espaces tolérés : « 125 000 » → 125000. */
export function parseAmount(text: string): number | null {
  const digits = text.replace(/\s/g, '');
  if (!/^\d{1,13}$/.test(digits)) return null;
  return Number(digits);
}

/** Quantité à 3 décimales au plus, virgule ou point : « 2,5 » → 2.5. */
export function parseQuantity(text: string): number | null {
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(normalized)) return null;
  return Number(normalized);
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Date de péremption : « 2027-03-31 » ou « 31/03/2027 » → `Date` à minuit UTC.
 * Un jour qui n'existe pas (31/02) est refusé.
 */
export function parseDate(text: string): Date | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const french = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const parts = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : french
      ? [Number(french[3]), Number(french[2]), Number(french[1])]
      : null;
  const [year, month, day] = parts ?? [];
  if (year === undefined || month === undefined || day === undefined) {
    return null;
  }
  return isRealDate(year, month, day)
    ? new Date(Date.UTC(year, month - 1, day))
    : null;
}
