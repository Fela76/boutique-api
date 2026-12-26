/**
 * Injection de formule : une cellule de tableur dont le texte commence par = + - @ (ou une
 * tabulation, un retour chariot) peut être exécutée à l'ouverture du fichier. On la neutralise avec
 * une apostrophe, qui ne s'affiche pas dans Excel.
 */
const DANGEROUS_START = /^[=+\-@\t\r]/;

export function safeCell(text: string): string {
  return DANGEROUS_START.test(text) ? `'${text}` : text;
}
