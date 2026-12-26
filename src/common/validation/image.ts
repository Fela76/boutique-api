import { MessageCode, type MessageCodeValue } from './rules';

const DATA_URL = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=\s]+)$/;
/** Une adresse https (Cloudinary…) ou un chemin du site : jamais « javascript: », « data: » ou une balise. */
const HTTPS_URL = /^https:\/\/[^\s<>"'`\\]{4,380}$/;
const SITE_PATH = /^\/[A-Za-z0-9/_.?=&%-]{1,300}$/;

type Mime = 'image/jpeg' | 'image/png' | 'image/webp';
const ALLOWED: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];

/** Le vrai type d'une image, lu dans ses premiers octets (jamais dans l'extension ni le texte annoncé). */
export function sniffImage(bytes: Buffer): Mime | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((byte, i) => bytes[i] === byte)) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export interface ImageRule {
  /** Longueur maximale du texte (la limite actuelle de chaque champ). */
  maxLength: number;
  /** Accepte aussi une adresse https ou un chemin du site (la photo d'un produit déjà enregistrée). */
  allowUrl?: boolean;
}

/** jpg / png / webp vérifiés par les octets ; SVG et tout autre format refusés. */
export function checkImage(
  value: unknown,
  rule: ImageRule,
): MessageCodeValue | null {
  if (typeof value !== 'string') {
    return MessageCode.imageInvalid;
  }
  if (value.length > rule.maxLength) {
    return MessageCode.imageTooLarge;
  }
  const data = DATA_URL.exec(value);
  if (data === null) {
    const url = HTTPS_URL.test(value) || SITE_PATH.test(value);
    return rule.allowUrl === true && url ? null : MessageCode.imageInvalid;
  }
  const [, announced, base64] = data;
  if (announced === undefined || base64 === undefined) {
    return MessageCode.imageInvalid;
  }
  const real = sniffImage(Buffer.from(base64, 'base64'));
  const claimed = announced === 'image/jpg' ? 'image/jpeg' : announced;
  return real !== null && ALLOWED.includes(claimed) && real === claimed
    ? null
    : MessageCode.imageInvalid;
}
