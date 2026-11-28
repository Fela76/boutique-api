const CODE_PATTERN = /^A(\d+)$/;

/**
 * Code du prochain appareil : A1, A2… Il préfixe les numéros de reçu (RG-18),
 * donc un code n'est jamais réutilisé, même après désactivation.
 */
export function nextDeviceCode(existingCodes: readonly string[]): string {
  const highest = existingCodes.reduce((max, code) => {
    const match = CODE_PATTERN.exec(code);
    const value = match?.[1] === undefined ? 0 : Number(match[1]);
    return Math.max(max, value);
  }, 0);
  return `A${highest + 1}`;
}
