/**
 * Nettoyage commun de tout texte reçu, AVANT toute validation :
 * Unicode NFC, caractères de contrôle et invisibles retirés, espaces de début et de fin
 * retirés, espaces multiples réduits à un. La longueur et les règles s'appliquent après.
 */

/** Contrôles C0 (sauf \n, \t traités à part) et C1 : U+0000–U+001F, U+007F–U+009F. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;
/** Invisibles : espaces de largeur nulle, marques de direction, séparateurs de ligne, BOM… */
const INVISIBLE =
  /[\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF\u00AD\u180E]/g;

/**
 * Nettoie un texte. Une valeur qui n'est pas un texte est rendue telle quelle : c'est la règle
 * du champ qui la refusera.
 *
 * - `multiline: false` (défaut) : une ligne, les retours à la ligne deviennent des espaces.
 * - `multiline: true` : les retours à la ligne sont gardés (au plus une ligne vide de suite).
 */
export function cleanText(value: unknown, multiline = false): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  let text = value.normalize('NFC');
  text = text.replace(/\r\n?/g, '\n');
  // Tabulation et retours verticaux : ce sont des séparateurs, pas des caractères à avaler.
  text = text.replace(/[\t\v\f]/g, ' ');
  if (!multiline) {
    text = text.replace(/\n/g, ' ');
  }
  text = text.replace(INVISIBLE, '').replace(CONTROL, '');
  if (multiline) {
    return text
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** `cleanText` pour un champ qui doit être un texte ; sinon `undefined` (le validateur refusera). */
export function cleanString(
  value: unknown,
  multiline = false,
): string | undefined {
  const cleaned = cleanText(value, multiline);
  return typeof cleaned === 'string' ? cleaned : undefined;
}
