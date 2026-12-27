import { createHash, randomBytes } from 'node:crypto';

/** 32 octets tirés au hasard par le générateur du système, écrits en base64url (43 caractères). */
export function generateResetToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Empreinte SHA-256 : seule elle est gardée en base, jamais le jeton envoyé dans le lien. */
export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
